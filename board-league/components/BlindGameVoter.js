'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { revealSessionVotes } from '../app/actions/voting';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

export default function BlindGameVoter({
  players = [],
  games = [],
  session = null,
  votes = [],
  selectedPlayerId = '',
  isOptedIn = false,
  onOptIn,
  nightId = '',
  nightLabel = '',
  userId = null,
  onRefresh,
}) {
  const [selectedGameId, setSelectedGameId] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAdminAction, setIsAdminAction] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const existingVote = votes.find((v) => v.player_id === selectedPlayerId);

  useEffect(() => {
    if (
      existingVote?.game_id &&
      games.some((g) => g.id === existingVote.game_id)
    ) {
      setSelectedGameId(existingVote.game_id);
    } else if (games.length > 0 && !games.some((g) => g.id === selectedGameId)) {
      setSelectedGameId(games[0].id);
    } else if (games.length === 0) {
      setSelectedGameId('');
    }
  }, [existingVote, games, selectedGameId]);

  const isRevealed = session?.status === 'revealed';
  const closesAtMs = session?.closes_at
    ? new Date(session.closes_at).getTime()
    : null;
  const remainingSec = closesAtMs
    ? Math.max(0, Math.floor((closesAtMs - now) / 1000))
    : null;

  async function handleLockVote(e) {
    e.preventDefault();
    if (!supabase) {
      setMessage('Supabase is not configured.');
      return;
    }
    if (!isOptedIn) {
      setMessage('Opt in for this Thursday above before locking in a vote.');
      return;
    }
    if (!session?.id) {
      setMessage('No active voting round for this date yet.');
      return;
    }
    if (!selectedPlayerId) {
      setMessage('Select your name first.');
      return;
    }
    if (!selectedGameId) {
      setMessage('Choose a game from an opted-in shelf first.');
      return;
    }

    setIsSubmitting(true);
    setMessage('');

    try {
      const { error } = await supabase.from('session_votes').upsert(
        {
          session_id: session.id,
          player_id: selectedPlayerId,
          game_id: selectedGameId,
          user_id: userId,
        },
        { onConflict: 'session_id,player_id' }
      );

      if (error) {
        setMessage(error.message);
        return;
      }

      setMessage('Vote locked in.');
      if (onRefresh) await onRefresh();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleReveal() {
    if (!session?.id) return;
    setIsAdminAction(true);
    setMessage('');
    try {
      const res = await revealSessionVotes(session.id);
      if (res?.error) {
        setMessage(res.error);
      } else {
        setMessage('Votes revealed.');
        if (onRefresh) await onRefresh();
      }
    } finally {
      setIsAdminAction(false);
    }
  }

  async function handleNewRound() {
    if (!supabase || !nightId) return;
    setIsAdminAction(true);
    setMessage('');
    try {
      const closesAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const { error } = await supabase.from('game_sessions').insert({
        night_id: nightId,
        status: 'open',
        closes_at: closesAt,
      });

      if (error) {
        setMessage(error.message);
      } else {
        setMessage('Started a new 15-minute voting round for this date.');
        if (onRefresh) await onRefresh();
      }
    } finally {
      setIsAdminAction(false);
    }
  }

  const gameMap = new Map(games.map((g) => [g.id, g]));
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const activePlayer = playerMap.get(selectedPlayerId);

  const tally = new Map();
  for (const v of votes) {
    tally.set(v.game_id, (tally.get(v.game_id) || 0) + 1);
  }
  const rankedResults = [...tally.entries()]
    .map(([gameId, count]) => ({
      game: gameMap.get(gameId),
      count,
    }))
    .filter((item) => item.game)
    .sort((a, b) => b.count - a.count);

  const minutes = remainingSec !== null ? Math.floor(remainingSec / 60) : null;
  const seconds = remainingSec !== null ? remainingSec % 60 : null;

  return (
    <section className="space-y-4 rounded-xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">
            3. Blind Game Vote{nightLabel ? ` — ${nightLabel}` : ''}
          </h2>
          <p className="text-sm text-gray-600">
            {votes.length} ballot{votes.length === 1 ? '' : 's'} locked in
            {minutes !== null && seconds !== null && !isRevealed
              ? ` · ${minutes}:${String(seconds).padStart(2, '0')} left`
              : ''}
            {isRevealed ? ' · Revealed' : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800">
            {isRevealed ? 'Results Open' : 'Secret Ballot'}
          </span>
          {session?.id && !isRevealed && (
            <button
              type="button"
              onClick={handleReveal}
              disabled={isAdminAction}
              className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
            >
              Reveal All Votes Now
            </button>
          )}
          <button
            type="button"
            onClick={handleNewRound}
            disabled={isAdminAction}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
          >
            New Round
          </button>
        </div>
      </div>

      {!isOptedIn && activePlayer && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            Opt in as <strong>{activePlayer.name}</strong> in Step 2 above to
            add your games to the slate and cast a vote.
          </span>
          {onOptIn && (
            <button
              type="button"
              onClick={onOptIn}
              className="rounded-lg bg-black px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
            >
              Opt In Now
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleLockVote} className="flex flex-wrap gap-2">
        <label htmlFor="game-vote-select" className="sr-only">
          Choose a game from opted-in shelves
        </label>
        <select
          id="game-vote-select"
          name="gameId"
          value={selectedGameId}
          onChange={(e) => setSelectedGameId(e.target.value)}
          disabled={!isOptedIn || games.length === 0 || isSubmitting}
          className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:bg-gray-100"
        >
          {games.length === 0 ? (
            <option value="">
              No games available yet (opt in players with synced shelves)...
            </option>
          ) : (
            games.map((game) => (
              <option key={game.id} value={game.id}>
                {game.name} ({game.min_players}–{game.max_players}p ·{' '}
                {game.owner_name})
              </option>
            ))
          )}
        </select>

        <button
          type="submit"
          disabled={!isOptedIn || games.length === 0 || isSubmitting}
          className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
        >
          {existingVote ? 'Update Vote' : 'Lock In Vote'}
        </button>
      </form>

      {message && <p className="text-sm text-gray-700">{message}</p>}

      {isRevealed && (
        <div className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-semibold">Vote Tally</h3>
          {rankedResults.length === 0 ? (
            <p className="text-sm text-gray-500">No votes cast this round.</p>
          ) : (
            <div className="space-y-1.5">
              {rankedResults.map(({ game, count }) => (
                <div
                  key={game.id}
                  className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm"
                >
                  <span className="font-medium">{game.name}</span>
                  <span>
                    {count} vote{count === 1 ? '' : 's'}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1 pt-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Ballots
            </h4>
            {votes.map((v) => {
              const p = playerMap.get(v.player_id);
              const g = gameMap.get(v.game_id);
              return (
                <div key={v.id} className="text-xs text-gray-700">
                  {p?.name || 'Unknown'} &rarr; {g?.name || 'Unknown'}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
