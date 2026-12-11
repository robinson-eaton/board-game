-- Run this entire script in your Supabase SQL Editor

-- 1. League Members & Guests
CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  google_sheet_url TEXT,
  is_guest BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Seed core league members (new guests and sign-ins can also be added dynamically from the UI)
INSERT INTO players (display_name, is_guest) VALUES
  ('Robinson', false),
  ('Chris', false),
  ('Jeff Waters', false),
  ('Jeff G', false),
  ('Roddy', false),
  ('Dylan', false),
  ('Eric', false),
  ('Boston Luke', false),
  ('Dan', false),
  ('Helmet', false),
  ('Matt Miller', false),
  ('Guest (+1)', true)
ON CONFLICT (display_name) DO NOTHING;

-- 2. Weekly Game Night Sessions
CREATE TABLE IF NOT EXISTS game_nights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_date DATE NOT NULL UNIQUE DEFAULT CURRENT_DATE,
  kickoff_timestamp TIMESTAMPTZ NOT NULL,
  available_tables INT NOT NULL DEFAULT 2 CHECK (available_tables BETWEEN 1 AND 3),
  max_play_time_mins INT NOT NULL DEFAULT 150,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  locked_slate_key TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Weekly Attendance (drives which Google Sheets get pulled into Choosing Mode)
CREATE TABLE IF NOT EXISTS night_rsvps (
  game_night_id UUID REFERENCES game_nights(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  is_attending BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (game_night_id, player_id)
);

-- 4. Single-Tap Group Votes in Choosing Mode
CREATE TABLE IF NOT EXISTS night_votes (
  game_night_id UUID REFERENCES game_nights(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  slate_key TEXT NOT NULL,
  slate_label TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (game_night_id, player_id)
);

-- 5. Post-Game 7/5/3 Results
CREATE TABLE IF NOT EXISTS game_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_night_id UUID REFERENCES game_nights(id) ON DELETE CASCADE,
  game_title TEXT NOT NULL,
  is_filler BOOLEAN NOT NULL DEFAULT false,
  played_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS result_placements (
  result_id UUID REFERENCES game_results(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  finish_rank INT NOT NULL CHECK (finish_rank >= 1),
  points_awarded NUMERIC(4,1) NOT NULL,
  PRIMARY KEY (result_id, player_id)
);

-- 6. Enable Row Level Security with permissive league policies
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_nights ENABLE ROW LEVEL SECURITY;
ALTER TABLE night_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE night_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE result_placements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read all players" ON players FOR SELECT USING (true);
CREATE POLICY "Allow update players" ON players FOR UPDATE USING (true);
CREATE POLICY "Allow insert players" ON players FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow all game_nights" ON game_nights FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all night_rsvps" ON night_rsvps FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all night_votes" ON night_votes FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all game_results" ON game_results FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all result_placements" ON result_placements FOR ALL USING (true) WITH CHECK (true);
