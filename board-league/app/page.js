'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { BlindGameVoter } from '../components/BlindGameVoter';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

const DEFAULT_ROSTER = [
  'Robinson',
  'Chris',
  'Jeff Waters',
  'Jeff G',
  'Roddy',
  'Dylan',
  'Eric',
  'Boston Luke',
  'Dan',
  'Helmet',
  'Matt Miller',
];

export default function BoardLeaguePage() {
  const [userId, setUserId] = useState(null);
  const [userEmail, setUserEmail] = useState(null);
  const [players, setPlayers] = useState([]);
  const [activePlayerId, setActivePlayerId] = useState(null);
  const [session, setSession] = useState(null);
  const [games, setGames] = useState([]);
  const [sheetInput, setSheetInput] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [statusNote, setStatusNote] = useState(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null);
      setUserEmail(data.user?.email ?? null);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, authSession) => {
        setUserId(authSession?.user?.id ?? null);
        setUserEmail(authSession?.user?.email ?? null);
      }
    );

    loadInitialData();

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  const loadInitialData = async () => {
    const { data: sessionRows } = await supabase
      .from('game_sessions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1);

    if (sessionRows && sessionRows.length > 0) {
      setSession(sessionRows[0]);
    }

    const { data: playerRows } = await supabase
      .from('players')
      .select('*')
      .order('name', { ascending: true });

    if (playerRows && playerRows.length > 0) {
      setPlayers(playerRows);
    } else {
      setPlayers(
        DEFAULT_ROSTER.map((name, idx) => ({
          id: `local-${idx}`,
          name,
          sheet_url: null,
          auth_user_id: null,
          points: 0,
        }))
      );
    }

    const { data: gameRows } = await supabase
      .from('games')
      .select('*')
      .order('name', { ascending: true });

    if (gameRows) {
      setGames(
        gameRows.map((g) => ({
          id: String(g.id),
          name: g.name,
          minPlayers: g.min_players,
          maxPlayers: g.max_players,
          ownerName: g.owner_name,
        }))
      );
    }
  };

  useEffect(() => {
    if (!userId || players.length === 0) return;
    const claimed = players.find((p) => p.auth_user_id === userId);
    if (claimed) {
      setActivePlayerId(claimed.id);
      setSheetInput(claimed.sheet_url ?? '');
    }
  }, [userId, players]);

  const playerNameById = useMemo(() => {
    const map = {};
    for (const p of players) {
      map[p.id] = p.name;
    }
    return map;
  }, [players]);

  const handleSignIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/`,
      },
    });
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setActivePlayerId(null);
  };

  const handleClaimPlayer = async (playerId) => {
    setActivePlayerId(playerId);
    const chosen = players.find((p) => p.id === playerId);
    setSheetInput(chosen?.sheet_url ?? '');

    if (userId && !playerId.startsWith('local-')) {
      await supabase
        .from('players')
        .update({ auth_user_id: userId })
        .eq('id', playerId);
      await loadInitialData();
    }
  };

  const handleSaveAndSyncSheet = async () => {
    if (!activePlayerId) return;
    setSyncing(true);
    setStatusNote(null);

    try {
      if (!activePlayerId.startsWith('local-')) {
        await supabase
          .from('players')
          .update({ sheet_url: sheetInput.trim() })
          .eq('id', activePlayerId);
      }

      const res = await fetch('/api/sync-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId: activePlayerId,
          sheetUrl: sheetInput.trim(),
        }),
      });

      if (res.ok) {
        setStatusNote('Sheet saved and synced.');
        await loadInitialData();
      } else {
        setStatusNote('Saved link. Refresh to check synced games.');
      }
    } catch {
      setStatusNote('Could not reach sync endpoint.');
    } finally {
      setSyncing(false);
    }
  };

  const activePlayer = players.find((p) => p.id === activePlayerId) ?? null;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Board</h1>
          <p className="text-sm text-neutral-500">
            Weekly slate voting, table splits &amp; 7/5/3 standings
          </p>
        </div>

        {userId ? (
          <div className="flex items-center gap-3">
            <span className="text-xs text-neutral-600">{userEmail}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium"
            >
              Sign out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleSignIn}
            className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white"
          >
            Sign in with Google
          </button>
        )}
      </header>

      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">1. Claim Your Name &amp; Shelf</h2>
          {activePlayer && (
            <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium">
              Playing as {activePlayer.name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {players.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleClaimPlayer(p.id)}
              className={`rounded-lg border px-3 py-1.5 text-sm ${
                activePlayerId === p.id
                  ? 'border-black bg-black text-white'
                  : 'border-neutral-300 bg-white text-neutral-800'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        {activePlayer && (
          <div className="flex flex-col gap-2 pt-2 sm:flex-row">
            <input
              type="url"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              placeholder="Paste your Google Sheet URL (Shelf tab, Anyone with link can view)"
              className="flex-1 rounded-lg border px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={handleSaveAndSyncSheet}
              disabled={syncing}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {syncing ? 'Syncing...' : 'Save & Sync'}
            </button>
          </div>
        )}

        {statusNote && <p className="text-xs text-neutral-600">{statusNote}</p>}
      </section>

      {session ? (
        <BlindGameVoter
          supabase={supabase}
          initialSession={session}
          currentUserId={userId}
          activePlayerId={activePlayerId}
          playerNameById={playerNameById}
          games={games}
        />
      ) : (
        <section className="rounded-xl border p-4 text-sm text-neutral-500">
          Loading active voting session...
        </section>
      )}

      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="text-base font-semibold">Season Standings (7 / 5 / 3)</h2>
        <div className="divide-y rounded-lg border">
          {[...players]
            .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
            .map((p, idx) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-4 py-2 text-sm"
              >
                <span>
                  <strong className="mr-2 text-neutral-400">#{idx + 1}</strong>
                  {p.name}
                </span>
                <span className="font-semibold tabular-nums">{p.points} pts</span>
              </div>
            ))}
        </div>
      </section>
    </main>
  );
}
