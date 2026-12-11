# Board — League Game Night Planner & 7/5/3 Tracker

A mobile-first web app for your board game league featuring:
- **Google Sign-In & Guest Support** via Supabase Auth (anyone not on the initial roster is automatically added when they sign in or click **Add Guest**)
- **Per-member Google Sheet Shelf Sync** (each member links their personal copy of the `Board - League Game Shelf Template`; when they toggle **In**, their games automatically enter the table-splitting pool)
- **Choosing Mode** with a live Doomsday Clock to 7:00 PM, seat partitioning across 1–3 tables, and single-tap group voting
- **Scoring Mode** with 7/5/3 podium logging, automatic tie-splitting, `0.5x` short-filler support, and a live Running Season Tally

---

## Quick Deploy Checklist (15 Minutes)

### 1. Create Your Supabase Project
1. Sign in at [supabase.com](https://supabase.com) and create a new project (`board-league`).
2. Open **SQL Editor → New Query**, paste the entire contents of `supabase/schema.sql`, and click **Run**.
3. Go to **Project Settings → API** and copy:
   - `Project URL` (`NEXT_PUBLIC_SUPABASE_URL`)
   - `anon public` key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - `service_role` secret key (`SUPABASE_SERVICE_ROLE_KEY`)

### 2. Enable Google Sign-In & Google Sheets API
1. Go to [console.cloud.google.com](https://console.cloud.google.com) and open your project.
2. **For Google Sign-In:**
   - Open **APIs & Services → Credentials → Create Credentials → OAuth client ID** (Web application).
   - Add your Supabase callback URL (`https://<YOUR_SUPABASE_REF>.supabase.co/auth/v1/callback`) under **Authorized redirect URIs**.
   - Paste the Client ID and Client Secret into **Supabase → Authentication → Providers → Google**.
3. **For Reading League Google Sheets:**
   - Enable the **Google Sheets API** in **APIs & Services → Library**.
   - Go to **Credentials → Create Credentials → Service Account**, create a key (`JSON`), and copy `client_email` (`GOOGLE_SERVICE_ACCOUNT_EMAIL`) and `private_key` (`GOOGLE_PRIVATE_KEY`).

### 3. Deploy to Vercel
1. Unzip `board-league-app.zip` on your Mac and push the `board-league` folder to a private GitHub repository.
2. Import it into [vercel.com](https://vercel.com), add all 5 environment variables from `.env.example`, and click **Deploy**.
3. Copy your live Vercel URL (e.g. `https://board-league.vercel.app`) into **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs` with `/**`).
