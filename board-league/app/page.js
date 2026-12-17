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

const TABLE_SPLIT_THRESHOLD = 5;

const MASTER_SHEET_COPY_URL =
  'https://docs.google.com/spreadsheets/d/1HRxKr3OnKUOSPnjott4jej0xLo1C3Tlp_VFi1ecHel4/copy';

const AI_SHELF_PROMPT = `Identify every board game visible in these shelf photos. Read the column headers and formatting from the "Shelf" tab in my linked Google Sheet, and add all identified games with their official title, minimum player count, maximum player count, and typical playtime in minutes. If you cannot edit the Google Sheet directly, output the rows as a clean table I can copy and paste straight into the "Shelf" tab.`;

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

function getLockDeadlineMs(isoDate) {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 17, 0, 0, 0).getTime();
}

function formatCountdown(msRemaining) {
  if (msRemaining === null || msRemaining <= 0) return null;
  const totalSec = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  return days > 0 ? `${days}d ${hh}h ${mm}m ${ss}s` : `${hh}h ${mm}m ${ss}s`;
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

function findMatchingPlayerForAuthUser(playerList, authUser) {
  if (!authUser || !Array.isArray(playerList) || playerList.length === 0) {
    return null;
  }

  const byAuthId = playerList.find((p) => p.auth_user_id === authUser.id);
  if (byAuthId) return byAuthId;

  const fullName = (
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name ||
    ''
  )
    .toLowerCase()
    .trim();
  const emailPrefix = (authUser.email || '').split('@')[0].toLowerCase();

  const exactNameMatch = playerList.find(
    (p) => p.name && p.name.toLowerCase().trim() === fullName
  );
  if (exactNameMatch) return exactNameMatch;

  const emailTokens = emailPrefix.split(/[._-]+/).filter(Boolean);
  const nameTokens = fullName.split(/\s+/).filter(Boolean);

  const tokenMatch = playerList.find((p) => {
    const pLower = (p.name || '').toLowerCase().trim();
    if (!pLower) return false;
    return (
      emailTokens.includes(pLower) ||
      nameTokens.includes(pLower) ||
      (pLower.length >= 4 && emailPrefix.includes(pLower))
    );
  });

  return tokenMatch || null;
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState('choose');
  const [user, setUser] = useState(null);
  const [players, setPlayers] = useState(DEFAULT_PLAYERS);
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [sheetInput, setSheetInput] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [rsvpErrorMessage, setRsvpErrorMessage] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [games, setGames] = useState([]);

  const [nights, setNights] = useState([]);
  const [selectedNightId, setSelectedNightId] = useState('');
  const [customDateInput, setCustomDateInput] = useState('');
  const [showAddDate, setShowAddDate] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [nowMs, setNowMs] = useState(null);

  const [sessionsByTable, setSessionsByTable] = useState({ 1: null, 2: null });
  const [votes, setVotes] = useState([]);
  // Stores ALL RSVP rows for the night (both 'in' and 'out')
  const [allRsvps, setAllRsvps] = useState([]);
  const [isTogglingRsvp, setIsTogglingRsvp] = useState(false);
  const [forceTwoTables, setForceTwoTables] = useState(false);
  const [activeVoteTable, setActiveVoteTable] = useState(1);

  // Modal state: { mode: 'choose' | 'remove-in' | 'remove-out', player: { id, name } }
  const [rsvpConfirmDialog, setRsvpConfirmDialog] = useState(null);

  const [results, setResults] = useState([]);
  const [tableLabel, setTableLabel] = useState('Table 1');
  const [scoredGameName, setScoredGameName] = useState('');
  const [firstPlaceId, setFirstPlaceId] = useState('');
  const [secondPlaceId, setSecondPlaceId] = useState('');
  const [thirdPlaceId, setThirdPlaceId] = useState('');
  const [scoreMessage, setScoreMessage] = useState('');
  const [isSavingScores, setIsSavingScores] = useState(false);
  const [historyFilterPlayerId, setHistoryFilterPlayerId] = useState('all');
  const gameInputRef = useRef(null);

  useEffect(() => {
    setNowMs(Date.now());
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  async function ensureUpcomingThursdayAndLoad(
    preferredNightId,
    preferredPlayerId,
    authUserOverride
  ) {
    if (!supabase) return;

    const currentAuthUser =
      authUserOverride !== undefined ? authUserOverride : user;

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

    let { data: playerRows, error: playerErr } = await supabase
      .from('players')
      .select('*')
      .order('name', { ascending: true });

    if (!playerErr && (!playerRows || playerRows.length === 0)) {
      const { data: seededPlayers } = await supabase
        .from('players')
        .insert(DEFAULT_PLAYERS.map((p) => ({ name: p.name })))
        .select('*')
        .order('name', { ascending: true });
      if (seededPlayers && seededPlayers.length > 0) {
        playerRows = seededPlayers;
      }
    }

    let activePlayers = DEFAULT_PLAYERS;
    if (!playerErr && playerRows && playerRows.length > 0) {
      activePlayers = playerRows;
      setPlayers(playerRows);
    } else {
      setPlayers(DEFAULT_PLAYERS);
    }

    const authMatchedPlayer = findMatchingPlayerForAuthUser(
      activePlayers,
      currentAuthUser
    );

    const chosenPlayerId =
      preferredPlayerId && activePlayers.some((p) => p.id === preferredPlayerId)
        ? preferredPlayerId
        : selectedPlayerId && activePlayers.some((p) => p.id === selectedPlayerId)
          ? selectedPlayerId
          : authMatchedPlayer
            ? authMatchedPlayer.id
            : activePlayers[0]
              ? activePlayers[0].id
              : '';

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
      await loadSessionAndRsvpsForNight(activeNightId, nightRows);
    }
  }

  async function ensureTableSession(nightId, tableNum, existingSessions, closesAtIso) {
    const match = existingSessions.find(
      (s) => (s.table_number || 1) === tableNum
    );
    if (match) return match;

    const { data: created } = await supabase
      .from('game_sessions')
      .insert({
        night_id: nightId,
        table_number: tableNum,
        status: 'open',
        closes_at: closesAtIso,
      })
      .select('*')
      .single();

    return created || null;
  }

  async function loadSessionAndRsvpsForNight(nightId, knownNights = nights) {
    if (!supabase || !nightId) return;

    const targetNight = knownNights.find((n) => n.id === nightId);
    const deadlineMs = getLockDeadlineMs(targetNight?.night_date);
    const closesAtIso = deadlineMs
      ? new Date(deadlineMs).toISOString()
      : new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const { data: rsvpRows, error: rsvpErr } = await supabase
      .from('night_rsvps')
      .select('*')
      .or(`game_night_id.eq.${nightId},night_id.eq.${nightId}`);

    if (rsvpErr) {
      setRsvpErrorMessage(`Could not load RSVPs: ${rsvpErr.message}`);
    }

    const rows = rsvpRows || [];
    setAllRsvps(rows);

    const inRows = rows.filter(
      (r) => r.is_attending !== false && r.status !== 'out'
    );

    const { data: sessionRows } = await supabase
      .from('game_sessions')
      .select('*')
      .eq('night_id', nightId)
      .order('created_at', { ascending: false });

    const existingSessions = sessionRows || [];
    const s1 = await ensureTableSession(nightId, 1, existingSessions, closesAtIso);
    const hasTable2Rsvp = inRows.some((r) => (r.table_number || 1) === 2);
    const hasTable2Session = existingSessions.some(
      (s) => (s.table_number || 1) === 2
    );
    const s2 =
      inRows.length >= TABLE_SPLIT_THRESHOLD ||
      hasTable2Rsvp ||
      hasTable2Session
        ? await ensureTableSession(nightId, 2, existingSessions, closesAtIso)
        : null;

    setSessionsByTable({ 1: s1, 2: s2 });

    const sessionIds = [s1?.id, s2?.id].filter(Boolean);
    if (sessionIds.length > 0) {
      const { data: voteRows } = await supabase
        .from('session_votes')
        .select('*')
        .in('session_id', sessionIds);
      setVotes(voteRows || []);
    } else {
      setVotes([]);
    }
  }

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getUser().then(({ data }) => {
      const authUser = data?.user || null;
      setUser(authUser);
      ensureUpcomingThursdayAndLoad(undefined, undefined, authUser);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, authSession) => {
        const authUser = authSession?.user || null;
        setUser(authUser);
        if (authUser) {
          setPlayers((currentPlayers) => {
            const matched = findMatchingPlayerForAuthUser(
              currentPlayers,
              authUser
            );
            if (matched) {
              setSelectedPlayerId(matched.id);
              setSheetInput(matched.sheet_url || '');
            }
            return currentPlayers;
          });
        }
      }
    );

    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  async function handleCopyAiPrompt() {
    try {
      await navigator.clipboard.writeText(AI_SHELF_PROMPT);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      setCopiedPrompt(false);
    }
  }

  async function handleNightChange(nextNightId) {
    setSelectedNightId(nextNightId);
    setScoreMessage('');
    setRsvpErrorMessage('');
    setForceTwoTables(false);
    setActiveVoteTable(1);
    setRsvpConfirmDialog(null);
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

  // Set RSVP status to 'in', 'out', or 'clear' (back to undecided)
  async function handleSetRsvpStatus(playerId, nextStatus) {
    if (!playerId) return;
    setRsvpErrorMessage('');

    const currentInCount = allRsvps.filter(
      (r) => r.is_attending !== false && r.status !== 'out'
    ).length;
    const suggestedTable = currentInCount % 2 === 1 ? 2 : 1;

    // Optimistic local state update
    if (nextStatus === 'clear') {
      setAllRsvps((prev) => prev.filter((r) => r.player_id !== playerId));
      setVotes((prev) => prev.filter((v) => v.player_id !== playerId));
    } else {
      const isAttending = nextStatus === 'in';
      setAllRsvps((prev) => {
        const without = prev.filter((r) => r.player_id !== playerId);
        return [
          ...without,
          {
            game_night_id: selectedNightId,
            night_id: selectedNightId,
            player_id: playerId,
            status: nextStatus,
            is_attending: isAttending,
            table_number: isAttending ? suggestedTable : 1,
          },
        ];
      });
      if (!isAttending) {
        setVotes((prev) => prev.filter((v) => v.player_id !== playerId));
      }
    }

    if (!supabase || !selectedNightId || String(playerId).startsWith('local-')) {
      return;
    }

    setIsTogglingRsvp(true);
    try {
      if (nextStatus === 'clear') {
        const { error: delErr } = await supabase
          .from('night_rsvps')
          .delete()
          .eq('player_id', playerId)
          .or(`game_night_id.eq.${selectedNightId},night_id.eq.${selectedNightId}`);

        if (delErr) {
          setRsvpErrorMessage(`Remove failed: ${delErr.message}`);
        }

        const sessionIds = [sessionsByTable[1]?.id, sessionsByTable[2]?.id].filter(
          Boolean
        );
        if (sessionIds.length > 0) {
          await supabase
            .from('session_votes')
            .delete()
            .in('session_id', sessionIds)
            .eq('player_id', playerId);
        }
      } else {
        const isAttending = nextStatus === 'in';
        const { data: existingRows } = await supabase
          .from('night_rsvps')
          .select('player_id')
          .eq('player_id', playerId)
          .or(`game_night_id.eq.${selectedNightId},night_id.eq.${selectedNightId}`);

        if (existingRows && existingRows.length > 0) {
          const { error: updErr } = await supabase
            .from('night_rsvps')
            .update({
              game_night_id: selectedNightId,
              night_id: selectedNightId,
              status: nextStatus,
              is_attending: isAttending,
              table_number: isAttending ? suggestedTable : 1,
            })
            .eq('player_id', playerId)
            .or(`game_night_id.eq.${selectedNightId},night_id.eq.${selectedNightId}`);
          if (updErr) {
            setRsvpErrorMessage(`Update failed: ${updErr.message}`);
          }
        } else {
          const { error: insErr } = await supabase
            .from('night_rsvps')
            .insert({
              game_night_id: selectedNightId,
              night_id: selectedNightId,
              player_id: playerId,
              status: nextStatus,
              is_attending: isAttending,
              table_number: isAttending ? suggestedTable : 1,
            });
          if (insErr) {
            setRsvpErrorMessage(`Add failed: ${insErr.message}`);
          }
        }

        if (!isAttending) {
          const sessionIds = [sessionsByTable[1]?.id, sessionsByTable[2]?.id].filter(
            Boolean
          );
          if (sessionIds.length > 0) {
            await supabase
              .from('session_votes')
              .delete()
              .in('session_id', sessionIds)
              .eq('player_id', playerId);
          }
        }
      }

      await loadSessionAndRsvpsForNight(selectedNightId);
    } finally {
      setIsTogglingRsvp(false);
    }
  }

  async function handleDialogAction(nextStatus) {
    if (!rsvpConfirmDialog?.player) return;
    const targetPlayerId = rsvpConfirmDialog.player.id;
    setRsvpConfirmDialog(null);
    await handleSetRsvpStatus(targetPlayerId, nextStatus);
  }

  async function handleAssignPlayerTable(playerId, nextTableNum) {
    if (!playerId) return;
    setRsvpErrorMessage('');

    setAllRsvps((prev) =>
      prev.map((r) =>
        r.player_id === playerId ? { ...r, table_number: nextTableNum } : r
      )
    );

    if (!supabase || !selectedNightId || String(playerId).startsWith('local-')) {
      return;
    }

    setIsTogglingRsvp(true);
    try {
      const { error } = await supabase
        .from('night_rsvps')
        .update({ table_number: nextTableNum })
        .eq('player_id', playerId)
        .or(`game_night_id.eq.${selectedNightId},night_id.eq.${selectedNightId}`);

      if (error) {
        setRsvpErrorMessage(`Table switch failed: ${error.message}`);
      }
      await loadSessionAndRsvpsForNight(selectedNightId);
    } finally {
      setIsTogglingRsvp(false);
    }
  }

  async function handleEnableTwoTables() {
    setForceTwoTables(true);
    if (supabase && selectedNightId && !sessionsByTable[2]) {
      const deadlineMs = getLockDeadlineMs(activeNight?.night_date);
      const closesAtIso = deadlineMs
        ? new Date(deadlineMs).toISOString()
        : new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const { data: created } = await supabase
        .from('game_sessions')
        .insert({
          night_id: selectedNightId,
          table_number: 2,
          status: 'open',
          closes_at: closesAtIso,
        })
        .select('*')
        .single();
      if (created) {
        setSessionsByTable((prev) => ({ ...prev, 2: created }));
      }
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

  const lockDeadlineMs = getLockDeadlineMs(activeNight?.night_date);
  const msUntilLock =
    nowMs !== null && lockDeadlineMs !== null ? lockDeadlineMs - nowMs : null;
  const isNightLocked = msUntilLock !== null && msUntilLock <= 0;
  const countdownText = formatCountdown(msUntilLock);

  const selectedNightResults = results.filter(
    (r) => r.night_id === selectedNightId
  );

  // Split RSVPs into In, Out, and No response yet
  const inRsvps = allRsvps.filter(
    (r) => r.is_attending !== false && r.status !== 'out'
  );
  const outRsvps = allRsvps.filter(
    (r) => r.is_attending === false || r.status === 'out'
  );

  const rsvpTableByPlayer = new Map(
    inRsvps.map((r) => [r.player_id, r.table_number || 1])
  );
  const optedInPlayerIds = new Set(inRsvps.map((r) => r.player_id));
  const optedOutPlayerIds = new Set(outRsvps.map((r) => r.player_id));

  const optedInPlayers = players.filter((p) => optedInPlayerIds.has(p.id));
  const optedOutPlayers = players.filter((p) => optedOutPlayerIds.has(p.id));
  const undecidedPlayers = players.filter(
    (p) => !optedInPlayerIds.has(p.id) && !optedOutPlayerIds.has(p.id)
  );

  const votedPlayerIds = new Set(votes.map((v) => v.player_id));
  const optedInAndVotedCount = optedInPlayers.filter((p) =>
    votedPlayerIds.has(p.id)
  ).length;
  const activePlayerIsOptedIn = activePlayer
    ? optedInPlayerIds.has(activePlayer.id)
    : false;
  const activePlayerIsOptedOut = activePlayer
    ? optedOutPlayerIds.has(activePlayer.id)
    : false;
  const activePlayerTable = activePlayer
    ? rsvpTableByPlayer.get(activePlayer.id) || 1
    : 1;

  const isTwoTableMode =
    optedInPlayers.length >= TABLE_SPLIT_THRESHOLD || forceTwoTables;

  const table1PlayerIds = new Set(
    optedInPlayers
      .filter((p) => (rsvpTableByPlayer.get(p.id) || 1) === 1)
      .map((p) => p.id)
  );
  const table2PlayerIds = new Set(
    optedInPlayers
      .filter((p) => (rsvpTableByPlayer.get(p.id) || 1) === 2)
      .map((p) => p.id)
  );

  const eligibleGames = games.filter((g) => optedInPlayerIds.has(g.player_id));
  const table1Games = games.filter((g) => table1PlayerIds.has(g.player_id));
  const table2Games = games.filter((g) => table2PlayerIds.has(g.player_id));

  const currentVoteTable = isTwoTableMode ? activeVoteTable : 1;
  const currentVoteGames = isTwoTableMode
    ? currentVoteTable === 2
      ? table2Games
      : table1Games
    : eligibleGames;
  const currentVoteSession = isTwoTableMode
    ? sessionsByTable[currentVoteTable] || sessionsByTable[1]
    : sessionsByTable[1];
  const currentVotePlayerIds = isTwoTableMode
    ? currentVoteTable === 2
      ? table2PlayerIds
      : table1PlayerIds
    : optedInPlayerIds;

  const gameCountByPlayer = new Map();
  for (const g of games) {
    gameCountByPlayer.set(
      g.player_id,
      (gameCountByPlayer.get(g.player_id) || 0) + 1
    );
  }

  const filteredResults = results.filter((r) => {
    if (historyFilterPlayerId === 'all') return true;
    return (
      r.first_player_id === historyFilterPlayerId ||
      r.second_player_id === historyFilterPlayerId ||
      r.third_player_id === historyFilterPlayerId
    );
  });

  const sortedNightsDesc = [...nights].sort((a, b) =>
    b.night_date.localeCompare(a.night_date)
  );

  const historyNights = sortedNightsDesc
    .map((night) => ({
      night,
      entries: filteredResults.filter((r) => r.night_id === night.id),
    }))
    .filter((group) => group.entries.length > 0);

  const activeNightFormatted = activeNight
    ? formatNightDate(activeNight.night_date)
    : 'this';

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      {/* RSVP Modal */}
      {rsvpConfirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rsvp-confirm-title"
          onClick={() => setRsvpConfirmDialog(null)}
        >
          <div
            className="ma-card w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ma-card-inner space-y-4 text-center">
              <h3
                id="rsvp-confirm-title"
                className="ma-title text-lg font-bold tracking-wide text-zinc-950"
                style={{ textShadow: 'none' }}
              >
                {rsvpConfirmDialog.mode === 'choose'
                  ? `Mark ${rsvpConfirmDialog.player.name} as In or Out for ${activeNightFormatted}?`
                  : rsvpConfirmDialog.mode === 'remove-in'
                    ? `Remove ${rsvpConfirmDialog.player.name} from ${activeNightFormatted} game?`
                    : `Clear Out status for ${rsvpConfirmDialog.player.name}?`}
              </h3>
              <p className="text-xs font-semibold text-zinc-700">
                {rsvpConfirmDialog.mode === 'choose'
                  ? `Marking In adds their ${
                      gameCountByPlayer.get(rsvpConfirmDialog.player.id) || 0
                    } synced game(s) to the ballot. Marking Out lets the group know not to wait.`
                  : rsvpConfirmDialog.mode === 'remove-in'
                    ? 'Their games and any unrevealed ballot for this date will be removed.'
                    : 'They will move back to the No response yet list.'}
              </p>

              {rsvpConfirmDialog.mode === 'choose' ? (
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDialogAction('in')}
                    style={{ backgroundColor: '#15803d', color: '#ffffff' }}
                    className="ma-pill rounded-xl px-5 py-2 text-sm font-extrabold uppercase tracking-wide hover:opacity-90"
                  >
                    In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDialogAction('out')}
                    style={{ backgroundColor: '#52525b', color: '#ffffff' }}
                    className="ma-pill rounded-xl px-5 py-2 text-sm font-extrabold uppercase tracking-wide hover:opacity-90"
                  >
                    Out
                  </button>
                  <button
                    type="button"
                    onClick={() => setRsvpConfirmDialog(null)}
                    style={{ backgroundColor: '#ffffff', color: '#111111' }}
                    className="ma-pill rounded-xl px-5 py-2 text-sm font-extrabold uppercase tracking-wide hover:opacity-90"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDialogAction('clear')}
                    style={{ backgroundColor: '#dc2626', color: '#ffffff' }}
                    className="ma-pill rounded-xl px-6 py-2 text-sm font-extrabold uppercase tracking-wide hover:opacity-90"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setRsvpConfirmDialog(null)}
                    style={{ backgroundColor: '#ffffff', color: '#111111' }}
                    className="ma-pill rounded-xl px-6 py-2 text-sm font-extrabold uppercase tracking-wide hover:opacity-90"
                  >
                    No
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="ma-title text-3xl font-bold uppercase tracking-wide text-zinc-950 sm:text-4xl"
            style={{ textShadow: '0 2px 0 #facc15' }}
          >
            Thursday Game Nights
          </h1>
          <p className="mt-1 text-sm font-semibold text-zinc-700">
            Weekly slate voting, table splits &amp; 7/5/3 standings
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHelp((prev) => !prev)}
            style={
              showHelp
                ? { backgroundColor: '#facc15', color: '#111111' }
                : { backgroundColor: '#faf6ec', color: '#111111' }
            }
            className="ma-pill rounded-xl px-3.5 py-2 text-xs font-extrabold uppercase tracking-wide hover:opacity-90"
          >
            {showHelp ? 'Close Help' : '? Help'}
          </button>

          {user ? (
            <div className="ma-pill flex items-center gap-3 rounded-xl bg-[#faf6ec] px-3.5 py-2 text-xs font-semibold text-zinc-900">
              <span className="max-w-[160px] truncate">{user.email}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-lg border-2 border-black bg-white px-2.5 py-1 text-xs font-bold hover:bg-zinc-100"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              style={{ backgroundColor: '#faf6ec', color: '#111111' }}
              className="ma-pill rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wide hover:opacity-90"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </header>

      {showHelp && (
        <section className="ma-pill space-y-4 rounded-2xl bg-[#faf6ec] p-5 text-sm text-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black/15 pb-3">
            <h2
              className="ma-title text-lg font-bold uppercase tracking-wide text-zinc-950"
              style={{ textShadow: 'none' }}
            >
              Rulebook &amp; Shelf Setup
            </h2>
            <a
              href={MASTER_SHEET_COPY_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ backgroundColor: '#15803d', color: '#ffffff' }}
              className="ma-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold hover:opacity-90"
            >
              Make a Copy of the Master Sheet &#8599;
            </a>
          </div>

          <div
            style={{ backgroundColor: '#ffffff', color: '#111111' }}
            className="space-y-2 rounded-xl border-2 border-black p-3.5 shadow-[0_2px_0_#111]"
          >
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-zinc-950">
              First (Required for Both Options): Copy &amp; Share Your Sheet
            </h3>
            <ol className="list-decimal space-y-1 pl-4 text-xs font-semibold text-zinc-900">
              <li>
                Click{' '}
                <a
                  href={MASTER_SHEET_COPY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-extrabold text-[#15803d] underline"
                >
                  Make a Copy of the Master Sheet
                </a>{' '}
                to save your own copy to Google Drive.
              </li>
              <li>
                In your new sheet, click{' '}
                <strong className="font-extrabold text-black">
                  Share &rarr; General access &rarr; Anyone with the link
                </strong>{' '}
                and set the role to{' '}
                <strong className="font-extrabold text-black">Viewer</strong>.
              </li>
              <li>
                Fill in your games using{' '}
                <strong className="font-extrabold text-black">Option 1</strong>{' '}
                or{' '}
                <strong className="font-extrabold text-black">Option 2</strong>{' '}
                below, then paste your sheet URL into Step 1 and hit{' '}
                <strong className="font-extrabold text-black">
                  Save &amp; Sync
                </strong>
                .
              </li>
            </ol>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border-2 border-black bg-white p-3.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-zinc-950">
                Option 1: Fill In Manually
              </h3>
              <p className="text-xs font-semibold leading-relaxed text-zinc-800">
                Open the{' '}
                <code className="rounded bg-black/10 px-1 py-0.5 font-mono text-[11px]">
                  Shelf
                </code>{' '}
                tab in your copied spreadsheet and type in each game&apos;s
                official title, minimum players, maximum players, and typical
                playtime in minutes.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border-2 border-black bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-zinc-950">
                  Option 2: Import with Gemini + Photos
                </h3>
                <button
                  type="button"
                  onClick={handleCopyAiPrompt}
                  style={{ backgroundColor: '#facc15', color: '#111111' }}
                  className="rounded-lg border-2 border-black px-2.5 py-1 text-[11px] font-extrabold hover:opacity-90"
                >
                  {copiedPrompt ? 'Copied ✓' : 'Copy Prompt'}
                </button>
              </div>
              <p className="text-xs font-semibold text-zinc-800">
                Open Gemini, attach photos of your board game shelves, paste
                your copied Google Sheets URL, and paste this prompt:
              </p>
              <blockquote className="rounded-lg border border-black/20 bg-[#faf6ec] p-2.5 text-[11px] font-medium leading-relaxed text-zinc-900">
                &ldquo;{AI_SHELF_PROMPT}&rdquo;
              </blockquote>
            </div>
          </div>

          <div className="rounded-xl border-2 border-black/20 bg-white/70 px-3.5 py-2.5 text-xs font-semibold text-zinc-800">
            <strong className="font-extrabold text-black">
              5:00 PM Thursday Lock &amp; Scoring:
            </strong>{' '}
            Player opt-ins and blind ballots lock at{' '}
            <strong>5:00 PM Thursday</strong>. When <strong>5+ players</strong>{' '}
            opt in, the night splits into <strong>Table 1</strong> and{' '}
            <strong>Table 2</strong>. Log 1st (7 pts), 2nd (5 pts), and 3rd (3
            pts) per table on the <strong>Scores</strong> tab.
          </div>
        </section>
      )}

      {/* Navigation Tabs & Game Night Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-2.5" aria-label="Main views">
          <button
            type="button"
            onClick={() => setActiveTab('choose')}
            style={
              activeTab === 'choose'
                ? { backgroundColor: '#facc15', color: '#111111' }
                : { backgroundColor: '#faf6ec', color: '#111111' }
            }
            className="ma-pill rounded-xl px-4 py-2 text-sm font-extrabold uppercase tracking-wide hover:opacity-90"
          >
            Choose Game
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scores')}
            style={
              activeTab === 'scores'
                ? { backgroundColor: '#facc15', color: '#111111' }
                : { backgroundColor: '#faf6ec', color: '#111111' }
            }
            className="ma-pill rounded-xl px-4 py-2 text-sm font-extrabold uppercase tracking-wide hover:opacity-90"
          >
            Scores
          </button>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="night-date-select"
            className="text-xs font-extrabold uppercase tracking-wide text-zinc-800"
          >
            Game Night:
          </label>
          <select
            id="night-date-select"
            name="nightId"
            value={selectedNightId}
            onChange={(e) => handleNightChange(e.target.value)}
            className="ma-pill rounded-xl bg-[#faf6ec] px-3 py-1.5 text-sm font-bold text-zinc-900"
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
            style={{ backgroundColor: '#faf6ec', color: '#111111' }}
            className="ma-pill rounded-xl px-3 py-1.5 text-xs font-extrabold hover:opacity-90"
          >
            {showAddDate ? 'Cancel' : '+ Date'}
          </button>
        </div>
      </div>

      {/* Live Countdown Clock to 5:00 PM Thursday */}
      {activeNight && (
        <div
          style={
            isNightLocked
              ? { backgroundColor: '#18181b', color: '#ffffff' }
              : { backgroundColor: '#faf6ec', color: '#111111' }
          }
          className="ma-pill flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3"
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full border border-black ${
                isNightLocked ? 'bg-red-500' : 'animate-pulse bg-[#22c55e]'
              }`}
            />
            <span className="text-xs font-extrabold uppercase tracking-wide sm:text-sm">
              {isNightLocked
                ? `Roster & Voting Locked (5:00 PM · ${formatNightDate(activeNight.night_date)})`
                : `Locks at 5:00 PM · ${formatNightDate(activeNight.night_date)}`}
            </span>
          </div>

          <div className="font-mono text-sm font-extrabold tracking-tight sm:text-base">
            {nowMs === null ? (
              <span className="opacity-60">--h --m --s</span>
            ) : isNightLocked ? (
              <span
                style={{ backgroundColor: '#dc2626', color: '#ffffff' }}
                className="rounded-lg border border-white/25 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wider"
              >
                LOCKED
              </span>
            ) : (
              <span
                style={{ backgroundColor: '#facc15', color: '#111111' }}
                className="rounded-lg border-2 border-black px-3 py-0.5"
              >
                {countdownText}
              </span>
            )}
          </div>
        </div>
      )}

      {showAddDate && (
        <form
          onSubmit={handleAddCustomNight}
          className="ma-pill flex flex-wrap items-center gap-3 rounded-xl bg-[#faf6ec] p-3.5"
        >
          <label
            htmlFor="custom-night-date"
            className="text-xs font-bold uppercase tracking-wide text-zinc-800"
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
            className="ma-input px-3 py-1.5 text-sm font-semibold"
          />
          <button
            type="submit"
            style={{ backgroundColor: '#22c55e', color: '#111111' }}
            className="ma-pill rounded-xl px-3.5 py-1.5 text-xs font-extrabold uppercase hover:opacity-90"
          >
            Save Date
          </button>
        </form>
      )}

      {activeTab === 'choose' ? (
        <>
          <section className="ma-card">
            <div className="ma-card-inner space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="ma-title text-xl font-bold uppercase tracking-wide text-zinc-900"
                  style={{ textShadow: 'none' }}
                >
                  1. Claim Your Name &amp; Shelf
                </h2>
                {activePlayer && (
                  <span
                    style={{ backgroundColor: '#facc15', color: '#111111' }}
                    className="rounded-full border-2 border-black px-3 py-0.5 text-xs font-extrabold"
                  >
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
                      style={
                        isSelected
                          ? { backgroundColor: '#15803d', color: '#ffffff' }
                          : { backgroundColor: '#ffffff', color: '#111111' }
                      }
                      className="ma-pill rounded-full px-3.5 py-1.5 text-sm font-bold hover:opacity-90"
                    >
                      {isSelected ? `✓ ${player.name}` : player.name}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSaveAndSyncSheet} className="flex flex-wrap gap-2">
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
                  className="ma-input min-w-[220px] flex-1 px-3.5 py-2 text-sm font-medium"
                />
                <button
                  type="submit"
                  disabled={isSyncing}
                  style={{ backgroundColor: '#18181b', color: '#ffffff' }}
                  className="ma-pill rounded-xl px-4 py-2 text-sm font-extrabold hover:opacity-90 disabled:opacity-50"
                >
                  {isSyncing ? 'Syncing...' : 'Save & Sync'}
                </button>
              </form>

              {statusMessage && (
                <p className="text-sm font-semibold text-zinc-800">{statusMessage}</p>
              )}
            </div>
          </section>

          <section className="ma-card">
            <div className="ma-card-inner space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      className="ma-title text-xl font-bold uppercase tracking-wide text-zinc-900"
                      style={{ textShadow: 'none' }}
                    >
                      2. Opt In for{' '}
                      {activeNight
                        ? formatNightDate(activeNight.night_date)
                        : 'Thursday'}
                    </h2>
                    <span className="rounded-full border-2 border-black bg-white px-2.5 py-0.5 text-xs font-extrabold text-black">
                      {isTwoTableMode
                        ? `2 Tables (${table1PlayerIds.size} vs ${table2PlayerIds.size})`
                        : `1 Table (${TABLE_SPLIT_THRESHOLD}+ In splits into 2)`}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-zinc-700">
                    {optedInPlayers.length} In · {optedOutPlayers.length} Out ·{' '}
                    {undecidedPlayers.length} No response ·{' '}
                    {eligibleGames.length} game
                    {eligibleGames.length === 1 ? '' : 's'} on the slate ·{' '}
                    {optedInAndVotedCount} of {optedInPlayers.length} vote
                    {optedInPlayers.length === 1 ? '' : 's'} locked
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isTwoTableMode && optedInPlayers.length >= 2 && !isNightLocked && (
                    <button
                      type="button"
                      onClick={handleEnableTwoTables}
                      style={{ backgroundColor: '#ffffff', color: '#111111' }}
                      className="ma-pill rounded-xl px-3 py-2 text-xs font-extrabold hover:opacity-90"
                    >
                      Split 2 Tables
                    </button>
                  )}

                  {activePlayer && !isNightLocked && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          activePlayerIsOptedIn
                            ? setRsvpConfirmDialog({
                                mode: 'remove-in',
                                player: activePlayer,
                              })
                            : handleSetRsvpStatus(activePlayer.id, 'in')
                        }
                        disabled={isTogglingRsvp}
                        style={
                          activePlayerIsOptedIn
                            ? { backgroundColor: '#15803d', color: '#ffffff' }
                            : { backgroundColor: '#facc15', color: '#111111' }
                        }
                        className="ma-pill rounded-xl px-4 py-2 text-sm font-extrabold hover:opacity-90 disabled:opacity-50"
                      >
                        {activePlayerIsOptedIn
                          ? `✓ ${activePlayer.name} is In`
                          : `Opt In as ${activePlayer.name}`}
                      </button>

                      {!activePlayerIsOptedOut ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleSetRsvpStatus(activePlayer.id, 'out')
                          }
                          disabled={isTogglingRsvp}
                          style={{ backgroundColor: '#ffffff', color: '#3f3f46' }}
                          className="ma-pill rounded-xl px-3.5 py-2 text-xs font-extrabold hover:opacity-90 disabled:opacity-50"
                        >
                          Can&apos;t Make It
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setRsvpConfirmDialog({
                              mode: 'remove-out',
                              player: activePlayer,
                            })
                          }
                          disabled={isTogglingRsvp}
                          style={{ backgroundColor: '#52525b', color: '#ffffff' }}
                          className="ma-pill rounded-xl px-3.5 py-2 text-xs font-extrabold hover:opacity-90 disabled:opacity-50"
                        >
                          Marked Out
                        </button>
                      )}
                    </>
                  )}

                  {activePlayer && isNightLocked && (
                    <span
                      style={{ backgroundColor: '#18181b', color: '#ffffff' }}
                      className="ma-pill rounded-xl px-4 py-2 text-sm font-extrabold opacity-75"
                    >
                      {activePlayerIsOptedIn
                        ? `✓ ${activePlayer.name} Locked In`
                        : activePlayerIsOptedOut
                          ? `${activePlayer.name} is Out`
                          : 'Roster Locked (5:00 PM)'}
                    </span>
                  )}
                </div>
              </div>

              {rsvpErrorMessage && (
                <p className="rounded-xl border-2 border-red-600 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                  {rsvpErrorMessage}
                </p>
              )}

              {/* 1. In */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-zinc-800">
                  In ({optedInPlayers.length})
                </h3>

                {optedInPlayers.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-black/40 bg-white/70 px-4 py-3 text-sm font-semibold text-zinc-700">
                    Nobody is in yet. Click a name below before 5:00 PM Thursday
                    to add them and pull their games into the slate.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {optedInPlayers.map((player) => {
                      const hasVoted = votedPlayerIds.has(player.id);
                      const shelfCount = gameCountByPlayer.get(player.id) || 0;
                      const assignedTable = rsvpTableByPlayer.get(player.id) || 1;
                      return (
                        <div
                          key={player.id}
                          style={{ backgroundColor: '#15803d', color: '#ffffff' }}
                          className="ma-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold"
                        >
                          <span>{player.name}</span>
                          <span className="text-xs font-semibold text-emerald-100">
                            ({shelfCount}g{hasVoted ? ' · ✓' : ''})
                          </span>

                          {isTwoTableMode && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAssignPlayerTable(
                                  player.id,
                                  assignedTable === 1 ? 2 : 1
                                )
                              }
                              disabled={isTogglingRsvp || isNightLocked}
                              style={
                                assignedTable === 2
                                  ? { backgroundColor: '#e0f2fe', color: '#0c4a6e' }
                                  : { backgroundColor: '#facc15', color: '#111111' }
                              }
                              className="rounded-full border border-black px-2 py-0.5 text-[10px] font-extrabold"
                              title="Switch between Table 1 and Table 2"
                            >
                              T{assignedTable}
                            </button>
                          )}

                          {!isNightLocked && (
                            <button
                              type="button"
                              onClick={() =>
                                setRsvpConfirmDialog({
                                  mode: 'remove-in',
                                  player,
                                })
                              }
                              aria-label={`Remove ${player.name} from ${activeNightFormatted} game`}
                              title={`Remove ${player.name}`}
                              className="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/25 text-xs font-extrabold text-white hover:bg-red-600"
                            >
                              &times;
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 2. Out */}
              <div className="space-y-2 border-t-2 border-black/10 pt-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-zinc-600">
                  Out ({optedOutPlayers.length})
                </h3>
                {optedOutPlayers.length === 0 ? (
                  <p className="text-xs font-semibold text-zinc-500">
                    Nobody marked out yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {optedOutPlayers.map((player) => (
                      <div
                        key={player.id}
                        style={{ backgroundColor: '#e4e4e7', color: '#3f3f46' }}
                        className="inline-flex items-center gap-1.5 rounded-full border-2 border-black/40 px-3 py-1 text-xs font-bold"
                      >
                        <span className="line-through decoration-zinc-500">
                          {player.name}
                        </span>
                        {!isNightLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              setRsvpConfirmDialog({
                                mode: 'remove-out',
                                player,
                              })
                            }
                            aria-label={`Clear out status for ${player.name}`}
                            title={`Clear out status for ${player.name}`}
                            className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-black/15 text-[11px] font-extrabold text-zinc-800 hover:bg-zinc-700 hover:text-white"
                          >
                            &times;
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. No response yet */}
              {undecidedPlayers.length > 0 && !isNightLocked && (
                <div className="space-y-2 border-t-2 border-black/10 pt-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-zinc-600">
                    No response yet ({undecidedPlayers.length}) — click to mark
                    In or Out:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {undecidedPlayers.map((player) => (
                      <button
                        key={player.id}
                        type="button"
                        onClick={() =>
                          setRsvpConfirmDialog({
                            mode: 'choose',
                            player,
                          })
                        }
                        className="rounded-full border-2 border-dashed border-black/50 bg-white px-3 py-1 text-xs font-bold text-zinc-700 hover:border-black hover:bg-amber-50 hover:text-black"
                      >
                        {player.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          <BlindGameVoter
            players={players}
            games={currentVoteGames}
            session={currentVoteSession}
            votes={votes}
            selectedPlayerId={selectedPlayerId}
            isOptedIn={activePlayerIsOptedIn}
            onOptIn={() =>
              activePlayer && handleSetRsvpStatus(activePlayer.id, 'in')
            }
            isLocked={isNightLocked}
            countdownText={countdownText}
            isTwoTableMode={isTwoTableMode}
            activeTable={currentVoteTable}
            onSelectTable={(tNum) => {
              setActiveVoteTable(tNum);
              setTableLabel(`Table ${tNum}`);
            }}
            playerTableNumber={activePlayerTable}
            tablePlayerIds={currentVotePlayerIds}
            table1GameCount={table1Games.length}
            table2GameCount={table2Games.length}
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
          <section className="ma-card">
            <div className="ma-card-inner space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    className="ma-title text-xl font-bold uppercase tracking-wide text-zinc-900"
                    style={{ textShadow: 'none' }}
                  >
                    Log Table Results —{' '}
                    {activeNight
                      ? formatNightDate(activeNight.night_date)
                      : 'Select Date'}
                  </h2>
                  <p className="text-sm font-semibold text-zinc-700">
                    Log 2+ tables or games for the same night (1st: 7 pts · 2nd: 5
                    pts · 3rd: 3 pts).
                  </p>
                </div>
                <span
                  style={{ backgroundColor: '#facc15', color: '#111111' }}
                  className="rounded-full border-2 border-black px-3 py-1 text-xs font-extrabold"
                >
                  {selectedNightResults.length} game
                  {selectedNightResults.length === 1 ? '' : 's'} logged this night
                </span>
              </div>

              <form onSubmit={handleLogPodium} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="table-label-input"
                      className="mb-1 block text-xs font-extrabold uppercase tracking-wide text-zinc-800"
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
                      className="ma-input w-full px-3 py-2 text-sm font-semibold"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="scored-game-name"
                      className="mb-1 block text-xs font-extrabold uppercase tracking-wide text-zinc-800"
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
                      className="ma-input w-full px-3 py-2 text-sm font-semibold"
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
                      className="mb-1 block text-xs font-extrabold uppercase tracking-wide text-zinc-800"
                    >
                      1st Place (+7 pts)
                    </label>
                    <select
                      id="first-place-select"
                      name="firstPlaceId"
                      value={firstPlaceId}
                      onChange={(e) => setFirstPlaceId(e.target.value)}
                      className="ma-input w-full px-3 py-2 text-sm font-semibold"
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
                      className="mb-1 block text-xs font-extrabold uppercase tracking-wide text-zinc-800"
                    >
                      2nd Place (+5 pts)
                    </label>
                    <select
                      id="second-place-select"
                      name="secondPlaceId"
                      value={secondPlaceId}
                      onChange={(e) => setSecondPlaceId(e.target.value)}
                      className="ma-input w-full px-3 py-2 text-sm font-semibold"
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
                      className="mb-1 block text-xs font-extrabold uppercase tracking-wide text-zinc-800"
                    >
                      3rd Place (+3 pts)
                    </label>
                    <select
                      id="third-place-select"
                      name="thirdPlaceId"
                      value={thirdPlaceId}
                      onChange={(e) => setThirdPlaceId(e.target.value)}
                      className="ma-input w-full px-3 py-2 text-sm font-semibold"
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

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={isSavingScores}
                    style={{ backgroundColor: '#facc15', color: '#111111' }}
                    className="ma-pill rounded-xl px-4 py-2 text-sm font-extrabold hover:opacity-90 disabled:opacity-50"
                  >
                    {isSavingScores ? 'Saving...' : 'Save Table Scores'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAndAddAnother}
                    disabled={isSavingScores}
                    style={{ backgroundColor: '#ffffff', color: '#111111' }}
                    className="ma-pill rounded-xl px-4 py-2 text-sm font-extrabold hover:opacity-90 disabled:opacity-50"
                  >
                    + Add Another Game on This Date
                  </button>
                </div>
              </form>

              {scoreMessage && (
                <p className="text-sm font-semibold text-zinc-800">{scoreMessage}</p>
              )}

              {selectedNightResults.length > 0 && (
                <div className="space-y-2 border-t-2 border-black/15 pt-4">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-zinc-600">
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
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-black bg-white px-3.5 py-2 text-sm"
                        >
                          <div>
                            <span className="font-extrabold">
                              {res.table_label ? `${res.table_label}: ` : ''}
                              {res.game_name}
                            </span>
                            <span className="ml-2 text-xs font-semibold text-zinc-600">
                              {p1 ? `1st ${p1} (7)` : ''}
                              {p2 ? ` · 2nd ${p2} (5)` : ''}
                              {p3 ? ` · 3rd ${p3} (3)` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteResult(res.id)}
                            className="text-xs font-bold text-red-600 hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="ma-card">
            <div className="ma-card-inner space-y-3">
              <h2
                className="ma-title text-xl font-bold uppercase tracking-wide text-zinc-900"
                style={{ textShadow: 'none' }}
              >
                Season Standings (7 / 5 / 3)
              </h2>
              <div className="divide-y-2 divide-black/10 overflow-hidden rounded-xl border-2 border-black bg-white">
                {standings.map((player, index) => {
                  const badgeStyle =
                    index === 0
                      ? { backgroundColor: '#facc15', color: '#111111' }
                      : index === 1
                        ? { backgroundColor: '#e4e4e7', color: '#111111' }
                        : index === 2
                          ? { backgroundColor: '#fdba74', color: '#111111' }
                          : { backgroundColor: '#f4f4f5', color: '#111111' };
                  return (
                    <div
                      key={player.id}
                      className="flex items-center justify-between px-4 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          style={badgeStyle}
                          className="inline-flex h-6 w-7 items-center justify-center rounded-md border border-black text-xs font-extrabold"
                        >
                          #{index + 1}
                        </span>
                        <span className="font-extrabold text-zinc-900">
                          {player.name}
                        </span>
                        {player.seasonWins > 0 && (
                          <span className="rounded-full border border-black bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-950">
                            {player.seasonWins}W
                          </span>
                        )}
                      </div>
                      <span className="font-extrabold text-zinc-900">
                        {player.seasonPoints} pts
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="ma-card">
            <div className="ma-card-inner space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    className="ma-title text-xl font-bold uppercase tracking-wide text-zinc-900"
                    style={{ textShadow: 'none' }}
                  >
                    Score History
                  </h2>
                  <p className="text-sm font-semibold text-zinc-700">
                    {filteredResults.length} logged game
                    {filteredResults.length === 1 ? '' : 's'} across{' '}
                    {historyNights.length} night
                    {historyNights.length === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="history-player-filter"
                    className="text-xs font-extrabold uppercase tracking-wide text-zinc-700"
                  >
                    Player:
                  </label>
                  <select
                    id="history-player-filter"
                    name="historyPlayerFilter"
                    value={historyFilterPlayerId}
                    onChange={(e) => setHistoryFilterPlayerId(e.target.value)}
                    className="ma-input px-3 py-1.5 text-xs font-bold"
                  >
                    <option value="all">All Players</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {historyNights.length === 0 ? (
                <p className="rounded-xl border-2 border-dashed border-black/30 bg-white/70 px-4 py-3 text-sm font-semibold text-zinc-700">
                  No logged match results match this filter yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {historyNights.map(({ night, entries }) => {
                    const nightPointsTotal = entries.reduce((sum, item) => {
                      return (
                        sum +
                        (item.first_player_id ? 7 : 0) +
                        (item.second_player_id ? 5 : 0) +
                        (item.third_player_id ? 3 : 0)
                      );
                    }, 0);

                    return (
                      <div
                        key={night.id}
                        className="space-y-2.5 rounded-xl border-2 border-black bg-white p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-black/10 pb-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-zinc-950">
                              {formatNightDate(night.night_date)}
                            </span>
                            <span className="rounded-full border border-black bg-zinc-100 px-2.5 py-0.5 text-xs font-bold text-zinc-800">
                              {entries.length} game
                              {entries.length === 1 ? '' : 's'} ·{' '}
                              {nightPointsTotal} pts awarded
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleNightChange(night.id)}
                            className="rounded-lg border-2 border-black bg-[#faf6ec] px-2.5 py-1 text-xs font-extrabold text-zinc-900 hover:bg-[#facc15]"
                          >
                            {night.id === selectedNightId
                              ? 'Active Date'
                              : 'Select Date'}
                          </button>
                        </div>

                        <div className="space-y-2">
                          {entries.map((res) => {
                            const p1 = playerMap.get(res.first_player_id)?.name;
                            const p2 = playerMap.get(res.second_player_id)?.name;
                            const p3 = playerMap.get(res.third_player_id)?.name;
                            return (
                              <div
                                key={res.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#faf6ec] px-3 py-2 text-xs font-semibold text-zinc-800"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-extrabold text-black">
                                    {res.table_label
                                      ? `${res.table_label} · `
                                      : ''}
                                    {res.game_name}
                                  </span>
                                  <span>
                                    {p1 ? `1st: ${p1} (7 pts)` : ''}
                                    {p2 ? ` · 2nd: ${p2} (5 pts)` : ''}
                                    {p3 ? ` · 3rd: ${p3} (3 pts)` : ''}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteResult(res.id)}
                                  className="font-bold text-red-600 hover:underline"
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
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
