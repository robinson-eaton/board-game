'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { revealSessionVotes, startNewVotingRound } from '../app/actions/voting';
export function BlindGameVoter({
  supabase,
  initialSession,
  currentUserId,
  activePlayerId,
  playerNameById,
  games,
}) {
  const [session, setSession] = useState(initialSession);
  const [votes, setVotes] = useState([]);
  const [busyGameId, setBusyGameId] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isPending, startTransition] = useTransition();

  const loadState = async (sessionId) => {
    const [{ data: latestSession }, { data: latestVotes, error }] = await Promise.all([
      supabase.from('game_sessions').select('*').eq('id', sessionId).single(),
      supabase.from('game_votes').select('*').eq('session_id', sessionId),
    ]);

    if (latestSession) setSession(latestSession);
    if (!error && latestVotes) setVotes(latestVotes);
  };

  useEffect(() => {
    loadState(session.id);

    const channel = supabase
      .channel(`blind-voting-${session.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_sessions', filter: `id=eq.${session.id}` },
        (payload) => {
          if (payload.new) setSession(payload.new);
          loadState(session.id);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_votes', filter: `session_id=eq.${session.id}` },
        () => {
          loadState(session.id);
        }
      )
      .subscribe();

    const interval = setInterval(() => {
      loadState(session.id);
    }, 4000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [session.id, supabase]);

  const myVotedGameIds = useMemo(() => {
    if (!currentUserId) return new Set();
    return new Set(
      votes.filter((v) => v.auth_user_id === currentUserId).map((v) => v.game_id)
    );
  }, [votes, currentUserId]);

  const votersWhoSubmitted = useMemo(() => {
    const uniquePlayers = new Set(votes.map((v) => v.player_id));
    return Array.from(uniquePlayers).map((pid) => playerNameById[pid] || 'Player');
  }, [votes, playerNameById]);

  const tallies = useMemo(() => {
    const map = new Map();

    for (const g of games) {
      map.set(g.id, { gameId: g.id, gameName: g.name, count: 0, voters: [] });
    }

    for (const v of votes) {
      const existing = map.get(v.game_id) ?? {
        gameId: v.game_id,
        gameName: v.game_name,
        count: 0,
        voters: [],
      };
      existing.count += 1;
      existing.voters.push(playerNameById[v.player_id] || 'Player');
      map.set(v.game_id, existing);
    }

    const list = Array.from(map.values());
    if (session.status === 'revealed') {
      list.sort((a, b) => b.count - a.count || a.gameName.localeCompare(b.gameName));
    }
    return list;
  }, [games, votes, playerNameById, session.status]);

  const toggleGameVote = async (game) => {
    setErrorMsg(null);
    if (session.status !== 'voting') return;
    if (!currentUserId || !activePlayerId) {
      setErrorMsg('Sign in with Google and select your player name before voting.');
      return;
    }

    setBusyGameId(game.id);
    const alreadyPicked = myVotedGameIds.has(game.id);

    try {
      if (alreadyPicked) {
        const { error } = await supabase
          .from('game_votes')
          .delete()
          .eq('session_id', session.id)
          .eq('player_id', activePlayerId)
          .eq('game_id', game.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('game_votes').insert({
          session_id: session.id,
          player_id: activePlayerId,
          auth_user_id: currentUserId,
          game_id: game.id,
          game_name: game.name,
        });
        if (error) throw error;
      }
      await loadState(session.id);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not update vote.');
    } finally {
      setBusyGameId(null);
    }
  };

  const handleReveal = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await revealSessionVotes(session.id);
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to reveal votes.');
      } else {
        await loadState(session.id);
      }
    });
  };

  const handleNewRound = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await startNewVotingRound(session.title, session.table_count);
      if (res.ok && res.session) {
        setSession(res.session);
        setVotes([]);
      } else {
        setErrorMsg(res.error || 'Failed to start new round.');
      }
    });
  };

  return (
    <section className="space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">
            {session.status === 'voting' ? 'Blind Game Selection' : 'Vote Counts Revealed'}
          </h2>
          <p className="text-sm text-neutral-500">
            {session.status === 'voting'
              ? 'Select every game you want to play. Counts stay hidden until reveal.'
              : 'Final tallies across everyone who voted in this round.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {session.status === 'voting' ? (
            <button
              type="button"
              onClick={handleReveal}
              disabled={isPending}
              className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {isPending ? 'Revealing...' : 'Reveal Counts'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNewRound}
              disabled={isPending}
              className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              {isPending ? 'Starting...' : 'New Voting Round'}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="text-xs text-neutral-500">
        Votes submitted by ({votersWhoSubmitted.length}):{' '}
        {votersWhoSubmitted.length > 0 ? votersWhoSubmitted.join(', ') : 'Nobody yet'}
      </div>

      <div className="divide-y rounded-lg border">
        {tallies.map((item) => {
          const pickedByMe = myVotedGameIds.has(item.gameId);
          return (
            <div
              key={item.gameId}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="font-medium">{item.gameName}</div>
                {session.status === 'revealed' && item.voters.length > 0 && (
                  <div className="text-xs text-neutral-500">
                    Picked by: {item.voters.join(', ')}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                {session.status === 'revealed' ? (
                  <span className="rounded-full bg-neutral-100 px-3 py-1 text-sm font-semibold tabular-nums">
                    {item.count} {item.count === 1 ? 'vote' : 'votes'}
                  </span>
                ) : (
                  <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs text-neutral-500">
                    Hidden
                  </span>
                )}

                {session.status === 'voting' && (
                  <button
                    type="button"
                    disabled={busyGameId === item.gameId}
                    onClick={() =>
                      toggleGameVote({ id: item.gameId, name: item.gameName })
                    }
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium border ${
                      pickedByMe
                        ? 'border-black bg-black text-white'
                        : 'border-neutral-300 bg-white text-neutral-800'
                    }`}
                  >
                    {pickedByMe ? 'Selected ✓' : 'Select'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
