'use client';

import { useEffect, useState } from 'react';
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

export default function HomePage() {
  const [user, setUser] = useState(null);
  const [players, setPlayers] = useState(DEFAULT_PLAYERS);
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [sheetInput, setSheetInput] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [games, setGames] = useState([]);
  const [session, setSession] = useState(null);
  const [votes, setVotes] = useState([]);

  async function loadBoardData(preferredPlayerId) {
    if (!supabase) return;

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

    const chosenId =
      preferredPlayerId ||
      selectedPlayerId ||
      (activePlayers[0] ? activePlayers[0].id : '');

    if (chosenId) {
      setSelectedPlayerId(chosenId);
      const matched = activePlayers.find((p) => p.id === chosenId);
      setSheetInput(matched?.sheet_url || '');
    }

    const { data: gameRows } = await supabase
      .from('games')
      .select('*')
      .order('name', { ascending: true });

    setGames(gameRows || []);

    const { data: sessionRows } = await supabase
      .from('game_sessions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1);

    const currentSession = sessionRows && sessionRows[0] ? sessionRows[0] : null;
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
    loadBoardData();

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
        await loadBoardData(selectedPlayerId);
        return;
      }

      const res = await fetch('/api/sync-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: selectedPlayerId,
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
      await loadBoardData(selectedPlayerId);
    } catch (err) {
      setStatusMessage(err?.message || 'Error syncing sheet.');
    } finally {
      setIsSyncing(false);
    }
  }

  const activePlayer = players.find((p) => p.id === selectedPlayerId) || null;
  const standings = [...players].sort(
    (a, b) => (b.points || 0) - (a.points || 0) || a.name.localeCompare(b.name)
  );

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Board</h1>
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

      <section className="space-y-4 rounded-xl border p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">1. Claim Your Name &amp; Shelf</h2>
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

      <BlindGameVoter
        players={players}
        games={games}
        session={session}
        votes={votes}
        selectedPlayerId={selectedPlayerId}
        userId={user?.id || null}
        onRefresh={() => loadBoardData(selectedPlayerId)}
      />

      <section className="space-y-3 rounded-xl border p-5">
        <h2 className="text-lg font-semibold">Season Standings (7 / 5 / 3)</h2>
        <div className="divide-y rounded-lg border">
          {standings.map((player, index) => (
            <div
              key={player.id}
              className="flex items-center justify-between px-4 py-2.5 text-sm"
            >
              <div className="flex items-center gap-3">
                <span className="text-gray-400">#{index + 1}</span>
                <span className="font-medium">{player.name}</span>
              </div>
              <span className="font-semibold">{player.points || 0} pts</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
