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
  isLocked = false,
  countdownText = null,
  isTwoTableMode = false,
  activeTable = 1,
  onSelectTable,
  playerTableNumber = 1,
  tablePlayerIds = new Set(),
  table1GameCount = 0,
  table2GameCount = 0,
  nightId = '',
  nightLabel = '',
  userId = null,
  onRefresh,
}) {
  const [selectedGameId, setSelectedGameId] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAdminAction, setIsAdminAction] = useState(false);

  const sessionVotes = session?.id
    ? votes.filter((v) => v.session_id === session.id)
    : votes;

  const existingVote = sessionVotes.find(
    (v) => v.player_id === selectedPlayerId
  );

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
  const playerOnActiveTable =
    !isTwoTableMode || tablePlayerIds.has(selectedPlayerId);

  async function handleLockVote(e) {
    e.preventDefault();
    if (!supabase) {
      setMessage('Supabase is not configured.');
      return;
    }
    if (isLocked) {
      setMessage('Voting locked at 5:00 PM Thursday.');
      return;
    }
    if (!isOptedIn) {
      setMessage('Opt in for this Thursday above before locking in a vote.');
      return;
    }
    if (isTwoTableMode && !playerOnActiveTable) {
      setMessage(
        `You're assigned to Table ${playerTableNumber}. Switch to Table ${playerTableNumber} to cast your ballot.`
      );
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
      setMessage('Choose a game from this table’s opted-in shelves first.');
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
        table_number: isTwoTableMode ? activeTable : 1,
        status: 'open',
        closes_at: closesAt,
      });

      if (error) {
        setMessage(error.message);
      } else {
        setMessage(
          `Started a new voting round${isTwoTableMode ? ` for Table ${activeTable}` : ''}.`
        );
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
  for (const v of sessionVotes) {
    tally.set(v.game_id, (tally.get(v.game_id) || 0) + 1);
  }
  const rankedResults = [...tally.entries()]
    .map(([gameId, count]) => ({
      game: gameMap.get(gameId),
      count,
    }))
    .filter((item) => item.game)
    .sort((a, b) => b.count - a.count);

  return (
    <section className="ma-card">
      <div className="ma-card-inner space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              className="ma-title text-xl font-bold uppercase tracking-wide text-zinc-900"
              style={{ textShadow: 'none' }}
            >
              3. Blind Game Vote
              {isTwoTableMode ? ` · Table ${activeTable}` : ''}
              {nightLabel ? ` — ${nightLabel}` : ''}
            </h2>
            <p className="text-sm font-semibold text-zinc-700">
              {sessionVotes.length} ballot{sessionVotes.length === 1 ? '' : 's'}{' '}
              locked in
              {isLocked
                ? ' · Locked at 5:00 PM'
                : countdownText
                  ? ` · ${countdownText} until 5:00 PM lock`
                  : ''}
              {isRevealed ? ' · Revealed' : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border-2 border-black px-3 py-1 text-xs font-extrabold ${
                isRevealed
                  ? 'bg-emerald-200 text-zinc-950'
                  : isLocked
                    ? 'bg-zinc-900 text-white'
                    : 'bg-white text-zinc-950'
              }`}
            >
              {isRevealed
                ? 'Results Open'
                : isLocked
                  ? 'Ballots Locked'
                  : 'Secret Ballot'}
            </span>
            {session?.id && !isRevealed && (
              <button
                type="button"
                onClick={handleReveal}
                disabled={isAdminAction}
                className="ma-pill rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
              >
                Reveal All Votes Now
              </button>
            )}
            <button
              type="button"
              onClick={handleNewRound}
              disabled={isAdminAction}
              className="ma-pill rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
            >
              New Round
            </button>
          </div>
        </div>

        {isTwoTableMode && onSelectTable && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectTable(1)}
              className={`ma-pill rounded-xl px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wide ${
                activeTable === 1
                  ? 'bg-amber-400 text-zinc-950'
                  : 'bg-white text-zinc-800 hover:bg-zinc-100'
              }`}
            >
              Table 1 ({table1GameCount} games)
            </button>
            <button
              type="button"
              onClick={() => onSelectTable(2)}
              className={`ma-pill rounded-xl px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wide ${
                activeTable === 2
                  ? 'bg-amber-400 text-zinc-950'
                  : 'bg-white text-zinc-800 hover:bg-zinc-100'
              }`}
            >
              Table 2 ({table2GameCount} games)
            </button>
          </div>
        )}

        {!isOptedIn && activePlayer && !isLocked && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-black bg-white px-4 py-3 text-sm font-semibold text-zinc-950 shadow-[0_2px_0_#111]">
            <span>
              Opt in as{' '}
              <strong className="font-extrabold">{activePlayer.name}</strong> in
              Step 2 above to add your games to the slate and cast a vote.
            </span>
            {onOptIn && (
              <button
                type="button"
                onClick={onOptIn}
                className="ma-pill rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wide text-white hover:bg-emerald-800"
              >
                Opt In Now
              </button>
            )}
          </div>
        )}

        {isOptedIn && isTwoTableMode && activePlayer && !playerOnActiveTable && !isLocked && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-black bg-white px-4 py-2.5 text-xs font-semibold text-zinc-800">
            <span>
              <strong>{activePlayer.name}</strong> is on{' '}
              <strong>Table {playerTableNumber}</strong>. Switch tabs above to
              vote on your table&apos;s slate.
            </span>
            {onSelectTable && (
              <button
                type="button"
                onClick={() => onSelectTable(playerTableNumber)}
                className="ma-pill rounded-lg bg-zinc-900 px-3 py-1 text-xs font-extrabold text-white hover:bg-zinc-800"
              >
                Go to Table {playerTableNumber}
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleLockVote} className="flex flex-wrap gap-2.5">
          <label htmlFor="game-vote-select" className="sr-only">
            Choose a game from opted-in shelves
          </label>
          <select
            id="game-vote-select"
            name="gameId"
            value={selectedGameId}
            onChange={(e) => setSelectedGameId(e.target.value)}
            disabled={
              isLocked ||
              !isOptedIn ||
              !playerOnActiveTable ||
              games.length === 0 ||
              isSubmitting
            }
            className="ma-input min-w-[220px] flex-1 px-3.5 py-2.5 text-sm font-bold disabled:bg-zinc-200 disabled:text-zinc-500"
          >
            {games.length === 0 ? (
              <option value="">
                No games on this table&apos;s slate yet (opt in players with
                synced shelves)...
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
            disabled={
              isLocked ||
              !isOptedIn ||
              !playerOnActiveTable ||
              games.length === 0 ||
              isSubmitting
            }
            className="ma-pill rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold uppercase tracking-wide text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {isLocked
              ? 'Voting Locked'
              : existingVote
                ? 'Update Vote'
                : 'Lock In Vote'}
          </button>
        </form>

        {message && (
          <p className="text-sm font-semibold text-zinc-800">{message}</p>
        )}

        {isRevealed && (
          <div className="space-y-3 border-t-2 border-black/15 pt-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-zinc-600">
              Vote Tally{isTwoTableMode ? ` · Table ${activeTable}` : ''}
            </h3>
            {rankedResults.length === 0 ? (
              <p className="text-sm font-semibold text-zinc-600">
                No votes cast this round.
              </p>
            ) : (
              <div className="space-y-2">
                {rankedResults.map(({ game, count }, idx) => (
                  <div
                    key={game.id}
                    className={`flex items-center justify-between rounded-xl border-2 border-black px-3.5 py-2 text-sm font-extrabold ${
                      idx === 0 ? 'bg-amber-300 text-zinc-950' : 'bg-white text-zinc-950'
                    }`}
                  >
                    <span>{game.name}</span>
                    <span>
                      {count} vote{count === 1 ? '' : 's'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1 pt-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-zinc-600">
                Ballots
              </h4>
              {sessionVotes.map((v) => {
                const p = playerMap.get(v.player_id);
                const g = gameMap.get(v.game_id);
                return (
                  <div key={v.id} className="text-xs font-bold text-zinc-800">
                    {p?.name || 'Unknown'} &rarr; {g?.name || 'Unknown'}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
