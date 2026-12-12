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

  const [nights, setNights] = useState([]);
  const [selectedNightId, setSelectedNightId] = useState('');
  const [customDateInput, setCustomDateInput] = useState('');
  const [showAddDate, setShowAddDate] = useState(false);

  const [session, setSession] = useState(null);
  const [votes, setVotes] = useState([]);
  const [rsvps, setRsvps] = useState([]);
  const [isTogglingRsvp, setIsTogglingRsvp] = useState(false);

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

  async function loadSessionAndRsvpsForNight(nightId) {
    if (!supabase || !nightId) return;

    const { data: rsvpRows } = await supabase
      .from('night_rsvps')
      .select('*')
      .eq('night_id', nightId);
    setRsvps(rsvpRows || []);

    const { data: sessionRows } = await supabase
      .from('game_sessions')
      .select('*')
      .eq('night_id', nightId)
      .order('created_at', { ascending: false })
      .limit(1);

    let currentSession = sessionRows && sessionRows[0] ? sessionRows[0] : null;

    if (!currentSession) {
      const closesAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const { data: createdSession } = await supabase
        .from('game_sessions')
        .insert({
          night_id: nightId,
          status: 'open',
          closes_at: closesAt,
        })
        .select('*')
        .single();
      currentSession = createdSession || null;
    }

    setSession(currentSession);

    if (currentSession) {
      const { data: voteRows } = await supabase
        .from('session_votes')
        .select('*')
        .eq('session_id', currentSession.id);
      setVotes(voteRows || []);
    } else {
      setVotes([]);
    }
  }

  useEffect(() => {
    ensureUpcomingThursdayAndLoad();

    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      setUser(data?.user || null);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, authSession) => {
        setUser(authSession?.user || null);
      }
    );

    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  async function handleNightChange(nextNightId) {
    setSelectedNightId(nextNightId);
    setScoreMessage('');
    const nightGamesCount = results.filter((r) => r.night_id === nextNightId).length;
    setTableLabel(`Table ${nightGamesCount + 1}`);
    await loadSessionAndRsvpsForNight(nextNightId);
  }

  async function handleAddCustomNight(e) {
    e.preventDefault();
    if (!supabase || !customDateInput) return;

    const existing = nights.find((n) => n.night_date === customDateInput);
    if (existing) {
      setShowAddDate(false);
      setCustomDateInput('');
      await handleNightChange(existing.id);
      return;
    }

    const { data: created, error } = await supabase
      .from('game_nights')
      .insert({
        night_date: customDateInput,
        session_date: customDateInput,
        label: 'Game Night',
      })
      .select('*')
      .single();

    if (!error && created) {
      const updated = [created, ...nights].sort((a, b) =>
        b.night_date.localeCompare(a.night_date)
      );
      setNights(updated);
      setShowAddDate(false);
      setCustomDateInput('');
      await handleNightChange(created.id);
    }
  }

  async function handleToggleRsvp(playerId) {
    if (!supabase || !selectedNightId || !playerId) return;
    if (String(playerId).startsWith('local-')) return;

    setIsTogglingRsvp(true);
    try {
      const existing = rsvps.find((r) => r.player_id === playerId);
      if (existing) {
        await supabase.from('night_rsvps').delete().eq('id', existing.id);
        if (session?.id) {
          await supabase
            .from('session_votes')
            .delete()
            .eq('session_id', session.id)
            .eq('player_id', playerId);
        }
      } else {
        await supabase.from('night_rsvps').upsert(
          {
            night_id: selectedNightId,
            player_id: playerId,
            status: 'in',
          },
          { onConflict: 'night_id,player_id' }
        );
      }
      await loadSessionAndRsvpsForNight(selectedNightId);
    } finally {
      setIsTogglingRsvp(false);
    }
  }

  async function handleSignIn() {
    if (!supabase) return;
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo:
          typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
  }

  function handleSelectPlayer(player) {
    setSelectedPlayerId(player.id);
    setSheetInput(player.sheet_url || '');
    setStatusMessage('');
  }

  async function handleSaveAndSyncSheet(e) {
    e.preventDefault();
    if (!selectedPlayerId) {
      setStatusMessage('Pick a player name first.');
      return;
    }

    const trimmedUrl = sheetInput.trim();
    const chosenPlayer = players.find((p) => p.id === selectedPlayerId);
    setIsSyncing(true);
    setStatusMessage('');

    try {
      if (supabase && !String(selectedPlayerId).startsWith('local-')) {
        await supabase
          .from('players')
          .update({
            sheet_url: trimmedUrl || null,
            auth_user_id: user?.id || null,
          })
          .eq('id', selectedPlayerId);
      }

      if (!trimmedUrl) {
        setStatusMessage('Cleared sheet URL.');
        await ensureUpcomingThursdayAndLoad(selectedNightId, selectedPlayerId);
        return;
      }

      const res = await fetch('/api/sync-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: selectedPlayerId,
          playerName: chosenPlayer?.name || '',
          sheetUrl: trimmedUrl,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMessage(
          data?.error || 'Could not sync sheet. Check sharing and try again.'
        );
        return;
      }

      setStatusMessage(
        `Synced ${data?.synced ?? 0} game${data?.synced === 1 ? '' : 's'}.`
      );
      await ensureUpcomingThursdayAndLoad(selectedNightId, selectedPlayerId);
    } catch (err) {
      setStatusMessage(err?.message || 'Error syncing sheet.');
    } finally {
      setIsSyncing(false);
    }
  }

  async function savePodiumEntry({ addAnotherAfter = false } = {}) {
    if (!supabase) {
      setScoreMessage('Supabase is not configured.');
      return false;
    }
    if (!selectedNightId) {
      setScoreMessage('Select a game night date first.');
      return false;
    }
    if (!scoredGameName.trim()) {
      setScoreMessage('Enter or pick the game played.');
      gameInputRef.current?.focus();
      return false;
    }

    const picks = [firstPlaceId, secondPlaceId, thirdPlaceId].filter(Boolean);
    if (picks.length === 0) {
      setScoreMessage('Select at least a 1st place finisher.');
      return false;
    }
    if (new Set(picks).size !== picks.length) {
      setScoreMessage('Each podium spot must be a different player.');
      return false;
    }

    setIsSavingScores(true);
    setScoreMessage('');

    try {
      const currentTable = tableLabel.trim() || null;
      const currentGame = scoredGameName.trim();

      const { error } = await supabase.from('match_results').insert({
        night_id: selectedNightId,
        table_label: currentTable,
        game_name: currentGame,
        first_player_id: firstPlaceId || null,
        second_player_id: secondPlaceId || null,
        third_player_id: thirdPlaceId || null,
      });

      if (error) {
        setScoreMessage(error.message);
        return false;
      }

      const nextCount =
        results.filter((r) => r.night_id === selectedNightId).length + 1;

      setScoredGameName('');
      setFirstPlaceId('');
      setSecondPlaceId('');
      setThirdPlaceId('');
      setTableLabel(`Table ${nextCount + 1}`);
      await ensureUpcomingThursdayAndLoad(selectedNightId, selectedPlayerId);

      setScoreMessage(
        addAnotherAfter
          ? `Saved ${currentTable ? `${currentTable} · ` : ''}${currentGame}. Ready for Table ${nextCount + 1} on this date.`
          : `Saved ${currentTable ? `${currentTable} · ` : ''}${currentGame}.`
      );

      if (addAnotherAfter) {
        setTimeout(() => gameInputRef.current?.focus(), 0);
      }
      return true;
    } finally {
      setIsSavingScores(false);
    }
  }

  async function handleLogPodium(e) {
    e.preventDefault();
    await savePodiumEntry({ addAnotherAfter: false });
  }

  async function handleSaveAndAddAnother() {
    await savePodiumEntry({ addAnotherAfter: true });
  }

  async function handleDeleteResult(resultId) {
    if (!supabase) return;
    const { error } = await supabase
      .from('match_results')
      .delete()
      .eq('id', resultId);
    if (!error) {
      await ensureUpcomingThursdayAndLoad(selectedNightId, selectedPlayerId);
    }
  }

  const pointsByPlayer = new Map();
  const winsByPlayer = new Map();
  for (const r of results) {
    if (r.first_player_id) {
      pointsByPlayer.set(
        r.first_player_id,
        (pointsByPlayer.get(r.first_player_id) || 0) + 7
      );
      winsByPlayer.set(
        r.first_player_id,
        (winsByPlayer.get(r.first_player_id) || 0) + 1
      );
    }
    if (r.second_player_id) {
      pointsByPlayer.set(
        r.second_player_id,
        (pointsByPlayer.get(r.second_player_id) || 0) + 5
      );
    }
    if (r.third_player_id) {
      pointsByPlayer.set(
        r.third_player_id,
        (pointsByPlayer.get(r.third_player_id) || 0) + 3
      );
    }
  }

  const standings = players
    .map((p) => ({
      ...p,
      seasonPoints: pointsByPlayer.get(p.id) || 0,
      seasonWins: winsByPlayer.get(p.id) || 0,
    }))
    .sort(
      (a, b) =>
        b.seasonPoints - a.seasonPoints ||
        b.seasonWins - a.seasonWins ||
        a.name.localeCompare(b.name)
    );

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const activePlayer = players.find((p) => p.id === selectedPlayerId) || null;
  const activeNight = nights.find((n) => n.id === selectedNightId) || null;
  const upcomingThu = getUpcomingThursdayISO();
  const uniqueGameTitles = [...new Set(games.map((g) => g.name))].sort();

  const selectedNightResults = results.filter(
    (r) => r.night_id === selectedNightId
  );

  const optedInPlayerIds = new Set(rsvps.map((r) => r.player_id));
  const optedInPlayers = players.filter((p) => optedInPlayerIds.has(p.id));
  const notOptedInPlayers = players.filter((p) => !optedInPlayerIds.has(p.id));
  const votedPlayerIds = new Set(votes.map((v) => v.player_id));
  const optedInAndVotedCount = optedInPlayers.filter((p) =>
    votedPlayerIds.has(p.id)
  ).length;
  const activePlayerIsOptedIn = activePlayer
    ? optedInPlayerIds.has(activePlayer.id)
    : false;

  const eligibleGames = games.filter((g) => optedInPlayerIds.has(g.player_id));

  const gameCountByPlayer = new Map();
  for (const g of games) {
    gameCountByPlayer.set(
      g.player_id,
      (gameCountByPlayer.get(g.player_id) || 0) + 1
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Thursday Game Nights
          </h1>
          <p className="text-sm text-gray-600">
            Weekly slate voting, table splits &amp; 7/5/3 standings
          </p>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <span className="text-sm text-gray-600">{user.email}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-gray-50"
              >
                Sign out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-gray-50"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <nav className="flex gap-2" aria-label="Main views">
          <button
            type="button"
            onClick={() => setActiveTab('choose')}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              activeTab === 'choose'
                ? 'bg-black text-white'
                : 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
            }`}
          >
            Choose Game
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scores')}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              activeTab === 'scores'
                ? 'bg-black text-white'
                : 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
            }`}
          >
            Scores
          </button>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="night-date-select"
            className="text-xs font-medium text-gray-600"
          >
            Game Night:
          </label>
          <select
            id="night-date-select"
            name="nightId"
            value={selectedNightId}
            onChange={(e) => handleNightChange(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium"
          >
            {nights.map((n) => (
              <option key={n.id} value={n.id}>
                {formatNightDate(n.night_date)}
                {n.night_date === upcomingThu ? ' (Upcoming Thu)' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowAddDate((prev) => !prev)}
            className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium hover:bg-gray-50"
          >
            {showAddDate ? 'Cancel' : '+ Date'}
          </button>
        </div>
      </div>

      {showAddDate && (
        <form
          onSubmit={handleAddCustomNight}
          className="flex flex-wrap items-center gap-2 rounded-xl border bg-gray-50 p-3"
        >
          <label
            htmlFor="custom-night-date"
            className="text-xs font-medium text-gray-700"
          >
            Add another date:
          </label>
          <input
            id="custom-night-date"
            name="customNightDate"
            type="date"
            value={customDateInput}
            onChange={(e) => setCustomDateInput(e.target.value)}
            required
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-black px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
          >
            Save Date
          </button>
        </form>
      )}

      {activeTab === 'choose' ? (
        <>
          <section className="space-y-4 rounded-xl border p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                1. Claim Your Name &amp; Shelf
              </h2>
              {activePlayer && (
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800">
                  Playing as {activePlayer.name}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {players.map((player) => {
                const isSelected = player.id === selectedPlayerId;
                return (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() => handleSelectPlayer(player)}
                    className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                      isSelected
                        ? 'border-black bg-black text-white'
                        : 'border-gray-300 bg-white text-gray-900 hover:bg-gray-50'
                    }`}
                  >
                    {player.name}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSaveAndSyncSheet} className="flex gap-2">
              <label htmlFor="sheet-url" className="sr-only">
                Google Sheet URL
              </label>
              <input
                id="sheet-url"
                name="sheetUrl"
                type="url"
                value={sheetInput}
                onChange={(e) => setSheetInput(e.target.value)}
                placeholder="Paste your Google Sheet URL (Shelf tab, Anyone with link can view)"
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={isSyncing}
                className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {isSyncing ? 'Syncing...' : 'Save & Sync'}
              </button>
            </form>

            {statusMessage && (
              <p className="text-sm text-gray-700">{statusMessage}</p>
            )}
          </section>

          <section className="space-y-4 rounded-xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  2. Opt In for{' '}
                  {activeNight
                    ? formatNightDate(activeNight.night_date)
                    : 'Thursday'}
                </h2>
                <p className="text-sm text-gray-600">
                  {optedInPlayers.length} opted in · {eligibleGames.length} game
                  {eligibleGames.length === 1 ? '' : 's'} on the slate ·{' '}
                  {optedInAndVotedCount} of {optedInPlayers.length} vote
                  {optedInPlayers.length === 1 ? '' : 's'} locked
                </p>
              </div>

              {activePlayer && (
                <button
                  type="button"
                  onClick={() => handleToggleRsvp(activePlayer.id)}
                  disabled={isTogglingRsvp}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-50 ${
                    activePlayerIsOptedIn
                      ? 'border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                      : 'bg-black text-white hover:bg-gray-800'
                  }`}
                >
                  {activePlayerIsOptedIn
                    ? `✓ ${activePlayer.name} is In (Opt Out)`
                    : `Opt In as ${activePlayer.name}`}
                </button>
              )}
            </div>

            {optedInPlayers.length === 0 ? (
              <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
                Nobody has opted in yet. Opt in above to add your shelf to this
                Thursday&apos;s ballot.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {optedInPlayers.map((player) => {
                  const hasVoted = votedPlayerIds.has(player.id);
                  const shelfCount = gameCountByPlayer.get(player.id) || 0;
                  return (
                    <div
                      key={player.id}
                      className="flex items-center justify-between rounded-lg border bg-white px-3.5 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{player.name}</span>
                        <span className="text-xs text-gray-500">
                          ({shelfCount} game{shelfCount === 1 ? '' : 's'})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleRsvp(player.id)}
                          disabled={isTogglingRsvp}
                          className="text-xs text-gray-400 hover:text-red-600"
                          title={`Opt ${player.name} out`}
                        >
                          &times;
                        </button>
                      </div>

                      {hasVoted ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                          Vote Locked
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          In · Needs Vote
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {notOptedInPlayers.length > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-medium text-gray-500">
                  Not opted in yet (click to mark In &amp; add their games):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {notOptedInPlayers.map((player) => (
                    <button
                      key={player.id}
                      type="button"
                      onClick={() => handleToggleRsvp(player.id)}
                      disabled={isTogglingRsvp}
                      className="rounded-full border border-dashed border-gray-300 px-3 py-1 text-xs font-medium text-gray-600 hover:border-gray-500 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50"
                    >
                      + {player.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <BlindGameVoter
            players={players}
            games={eligibleGames}
            session={session}
            votes={votes}
            selectedPlayerId={selectedPlayerId}
            isOptedIn={activePlayerIsOptedIn}
            onOptIn={() =>
              activePlayer && handleToggleRsvp(activePlayer.id)
            }
            nightId={selectedNightId}
            nightLabel={activeNight ? formatNightDate(activeNight.night_date) : ''}
            userId={user?.id || null}
            onRefresh={() =>
              ensureUpcomingThursdayAndLoad(selectedNightId, selectedPlayerId)
            }
          />
        </>
      ) : (
        <>
          <section className="space-y-4 rounded-xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">
                  Log Table Results —{' '}
                  {activeNight
                    ? formatNightDate(activeNight.night_date)
                    : 'Select Date'}
                </h2>
                <p className="text-sm text-gray-600">
                  Log 2+ tables or games for the same night (1st: 7 pts · 2nd: 5
                  pts · 3rd: 3 pts).
                </p>
              </div>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800">
                {selectedNightResults.length} game
                {selectedNightResults.length === 1 ? '' : 's'} logged this night
              </span>
            </div>

            <form onSubmit={handleLogPodium} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="table-label-input"
                    className="mb-1 block text-xs font-medium text-gray-700"
                  >
                    Table / Split
                  </label>
                  <input
                    id="table-label-input"
                    name="tableLabel"
                    type="text"
                    value={tableLabel}
                    onChange={(e) => setTableLabel(e.target.value)}
                    placeholder="Table 1"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="scored-game-name"
                    className="mb-1 block text-xs font-medium text-gray-700"
                  >
                    Game Played
                  </label>
                  <input
                    ref={gameInputRef}
                    id="scored-game-name"
                    name="scoredGameName"
                    list="synced-games-list"
                    type="text"
                    value={scoredGameName}
                    onChange={(e) => setScoredGameName(e.target.value)}
                    placeholder="Pick from synced games or type any title..."
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  />
                  <datalist id="synced-games-list">
                    {uniqueGameTitles.map((title) => (
                      <option key={title} value={title} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="first-place-select"
                    className="mb-1 block text-xs font-medium text-gray-700"
                  >
                    1st Place (+7 pts)
                  </label>
                  <select
                    id="first-place-select"
                    name="firstPlaceId"
                    value={firstPlaceId}
                    onChange={(e) => setFirstPlaceId(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select player...</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="second-place-select"
                    className="mb-1 block text-xs font-medium text-gray-700"
                  >
                    2nd Place (+5 pts)
                  </label>
                  <select
                    id="second-place-select"
                    name="secondPlaceId"
                    value={secondPlaceId}
                    onChange={(e) => setSecondPlaceId(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select player...</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="third-place-select"
                    className="mb-1 block text-xs font-medium text-gray-700"
                  >
                    3rd Place (+3 pts)
                  </label>
                  <select
                    id="third-place-select"
                    name="thirdPlaceId"
                    value={thirdPlaceId}
                    onChange={(e) => setThirdPlaceId(e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select player...</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSavingScores}
                  className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  {isSavingScores ? 'Saving...' : 'Save Table Scores'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveAndAddAnother}
                  disabled={isSavingScores}
                  className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50"
                >
                  + Add Another Game on This Date
                </button>
              </div>
            </form>

            {scoreMessage && (
              <p className="text-sm text-gray-700">{scoreMessage}</p>
            )}

            {selectedNightResults.length > 0 && (
              <div className="space-y-2 border-t pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Logged on{' '}
                  {activeNight
                    ? formatNightDate(activeNight.night_date)
                    : 'This Night'}
                </h3>
                <div className="space-y-2">
                  {selectedNightResults.map((res) => {
                    const p1 = playerMap.get(res.first_player_id)?.name;
                    const p2 = playerMap.get(res.second_player_id)?.name;
                    const p3 = playerMap.get(res.third_player_id)?.name;
                    return (
                      <div
                        key={res.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm"
                      >
                        <div>
                          <span className="font-semibold">
                            {res.table_label ? `${res.table_label}: ` : ''}
                            {res.game_name}
                          </span>
                          <span className="ml-2 text-xs text-gray-600">
                            {p1 ? `1st ${p1} (7)` : ''}
                            {p2 ? ` · 2nd ${p2} (5)` : ''}
                            {p3 ? ` · 3rd ${p3} (3)` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteResult(res.id)}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-xl border p-5">
            <h2 className="text-lg font-semibold">
              Season Standings (7 / 5 / 3)
            </h2>
            <div className="divide-y rounded-lg border">
              {standings.map((player, index) => (
                <div
                  key={player.id}
                  className="flex items-center justify-between px-4 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-gray-400">#{index + 1}</span>
                    <span className="font-medium">{player.name}</span>
                    {player.seasonWins > 0 && (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                        {player.seasonWins}W
                      </span>
                    )}
                  </div>
                  <span className="font-semibold">{player.seasonPoints} pts</span>
                </div>
              ))}
            </div>
          </section>

          {results.length > 0 && (
            <section className="space-y-3 rounded-xl border p-5">
              <h2 className="text-lg font-semibold">All Logged Nights</h2>
              <div className="space-y-3">
                {nights
                  .filter((n) => results.some((r) => r.night_id === n.id))
                  .map((night) => {
                    const nightGames = results.filter(
                      (r) => r.night_id === night.id
                    );
                    return (
                      <div key={night.id} className="rounded-lg border p-3">
                        <div className="mb-2 text-sm font-semibold">
                          {formatNightDate(night.night_date)}
                        </div>
                        <div className="space-y-1">
                          {nightGames.map((res) => {
                            const p1 = playerMap.get(res.first_player_id)?.name;
                            const p2 = playerMap.get(res.second_player_id)?.name;
                            const p3 = playerMap.get(res.third_player_id)?.name;
                            return (
                              <div
                                key={res.id}
                                className="flex flex-wrap items-center justify-between text-xs text-gray-700"
                              >
                                <span>
                                  <strong>
                                    {res.table_label
                                      ? `${res.table_label} · `
                                      : ''}
                                    {res.game_name}
                                  </strong>
                                  {' — '}
                                  {p1 ? `1st ${p1}` : ''}
                                  {p2 ? `, 2nd ${p2}` : ''}
                                  {p3 ? `, 3rd ${p3}` : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteResult(res.id)}
                                  className="text-red-600 hover:underline"
                                >
                                  Delete
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
