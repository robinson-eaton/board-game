'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import BlindGameVoter from '../components/BlindGameVoter';

const DEFAULT_PLAYERS = [
  { id: 'local-0', name: 'Robinson', sheet_url: '', points: 0 },
  { id: 'local-1', name: 'Chris', sheet_url: '', points: 0 },
  { id: 'local-2', name: 'Jeff Waters', sheet_url: '', points: 0 },
  { id: 'local-3', name: 'Jeff G', sheet_url: '', points: 0 },
  { id: 'local-4', name: 'Roddy', sheet_url: '', points: 0 },
  { id: 'local-5', name: 'Dylan', sheet_url: '', points: 0 },
  { id: 'local-6', name: 'Eric', sheet_url: '', points: 0 },
  { id: 'local-7', name: 'Boston Luke', sheet_url: '', points: 0 },
  { id: 'local-8', name: 'Dan', sheet_url: '', points: 0 },
  { id: 'local-9', name: 'Helmet', sheet_url: '', points: 0 },
  { id: 'local-10', name: 'Matt Miller', sheet_url: '', points: 0 },
];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

function getUpcomingThursdayISO(baseDate = new Date()) {
  const d = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate()
  );
  const day = d.getDay();
  const daysUntilThursday = (4 - day + 7) % 7;
  d.setDate(d.getDate() + daysUntilThursday);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatNightDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState('choose');
  const [user, setUser] = useState(null);
  const [players, setPlayers] = useState(DEFAULT_PLAYERS);
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [sheetInput, setSheetInput] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [games, setGames] = useState([]);

  // Date / Night state
  const [nights, setNights] = useState([]);
  const [selectedNightId, setSelectedNightId] = useState('');
  const [customDateInput, setCustomDateInput] = useState('');
  const [showAddDate, setShowAddDate] = useState(false);

  // Voting & RSVP state for the selected night
  const [session, setSession] = useState(null);
  const [votes, setVotes] = useState([]);
  const [rsvps, setRsvps] = useState([]);
  const [isTogglingRsvp, setIsTogglingRsvp] = useState(false);

  // Scores & Match Results state
  const [results, setResults] = useState([]);
  const [tableLabel, setTableLabel] = useState('Table 1');
  const [scoredGameName, setScoredGameName] = useState('');
  const [firstPlaceId, setFirstPlaceId] = useState('');
  const [secondPlaceId, setSecondPlaceId] = useState('');
  const [thirdPlaceId, setThirdPlaceId] = useState('');
  const [scoreMessage, setScoreMessage] = useState('');
  const [isSavingScores, setIsSavingScores] = useState(false);
  const gameInputRef = useRef(null);

  async function ensureUpcomingThursdayAndLoad(preferredNightId, preferredPlayerId) {
    if (!supabase) return;

    const upcomingThu = getUpcomingThursdayISO();

    let { data: existingNights } = await supabase
      .from('game_nights')
      .select('*')
      .order('night_date', { ascending: false });

    let nightRows = existingNights || [];
    if (!nightRows.some((n) => n.night_date === upcomingThu)) {
      const { data: insertedNight } = await supabase
        .from('game_nights')
        .insert({
          night_date: upcomingThu,
          session_date: upcomingThu,
          label: 'Thursday Night',
        })
        .select('*')
        .single();

      if (insertedNight) {
        nightRows = [insertedNight, ...nightRows].sort((a, b) =>
          b.night_date.localeCompare(a.night_date)
        );
      }
    }

    setNights(nightRows);

    const upcomingNightObj = nightRows.find((n) => n.night_date === upcomingThu);
    const activeNightId =
      preferredNightId ||
      selectedNightId ||
      upcomingNightObj?.id ||
      (nightRows[0] ? nightRows[0].id : '');

    if (activeNightId) {
      setSelectedNightId(activeNightId);
    }

    const { data: playerRows, error: playerErr } = await supabase
      .from('players')
      .select('*')
      .order('name', { ascending: true });

    let activePlayers = DEFAULT_PLAYERS;
    if (!playerErr && playerRows && playerRows.length > 0) {
      activePlayers = playerRows;
      setPlayers(playerRows);
    } else {
      setPlayers(DEFAULT_PLAYERS);
    }

    const chosenPlayerId =
      preferredPlayerId ||
      selectedPlayerId ||
      (activePlayers[0] ? activePlayers[0].id : '');

    if (chosenPlayerId) {
      setSelectedPlayerId(chosenPlayerId);
      const matched = activePlayers.find((p) => p.id === chosenPlayerId);
      setSheetInput(matched?.sheet_url || '');
    }

    const { data: gameRows } = await supabase
      .from('games')
      .select('*')
      .order('name', { ascending: true });
    setGames(gameRows || []);

    const { data: resultRows } = await supabase
      .from('match_results')
      .select('*')
      .order('created_at', { ascending: true });
    setResults(resultRows || []);

    if (activeNightId) {
      await loadSessionAndRsvpsForNight(activeNightId);
    }
  }

  async function loadSessionAndRsvpsForNight(nightId)
