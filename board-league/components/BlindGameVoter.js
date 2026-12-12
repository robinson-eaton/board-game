'use client';

import { useEffect, useMemo, useState } from 'react';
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
  const [selectedGameId, setSelectedGameId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  useEffect(() => {
    setSession(initialSession);
  }, [initialSession]);

  const loadVotes = async (sessionId) => {
    const { data } = await supabase
      .from('session_votes')
      .select('*')
      .eq('session_id', sessionId);

    if (data) {
      setVotes(data);
    }
  };

  useEffect(() => {
    if (!session?.id) return;
    loadVotes(session.id);

    const channel = supabase
      .channel(`session-${session.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'session_votes',
          filter: `session_id=eq.${session.id}`,
        },
        () => loadVotes(session.id)
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'game_sessions',
          filter: `id=eq.${session.id}`,
        },
        (payload) => {
          setSession(payload.new);
          loadVotes(session.id);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.id]);

  useEffect(() => {
    if (!session?.closes_at || session?.status === 'revealed') {
      setSecondsLeft(null);
      return;
    }

    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(session.closes_at).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };

    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [session?.closes_at, session?.status]);

  const myVote = useMemo(
    () => votes.find((v) => v.player_id === activePlayerId) ?? null,
    [votes, activePlayerId]
  );

  useEffect(() => {
    if (myVote?.game_id) {
      setSelectedGameId(String(myVote.game_id));
    }
  }, [myVote]);

  const gameNameById = useMemo(() => {
    const map = {};
    for (const g of games) {
      map[String(g.id)] = g.name;
    }
    return map;
  }, [games]);

  const tally = useMemo(() => {
    const counts = {};
    for (const v of votes) {
      if (!v.game_id) continue;
      const key = String(v.game_id);
      if (!counts[key]) {
        counts[key] = {
          gameId: key,
          name: gameNameById[key] || `Game #${key}`,
          voters: [],
        };
      }
      counts[key].voters.push(playerNameById[v.player_id] || 'Unknown');
    }
    return Object.values(counts).sort(
      (a, b) => b.voters.length - a.voters.length
    );
  }, [votes, gameNameById, playerNameById]);

  const handleCastVote = async () => {
    if (!activePlayerId || !selectedGameId || !session?.id) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const { error } = await supabase.from('session_votes').upsert(
        {
          session_id: session.id,
          player_id: activePlayerId,
          game_id: selectedGameId,
          user_id: currentUserId,
        },
        { onConflict: 'session_id,player_id' }
      );

      if (error) {
        setErrorMsg(error.message);
      } else {
        await loadVotes(session.id);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to submit vote.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReveal = async () => {
    if (!session?.id) return;
    setRevealing(true);
    setErrorMsg(null);

    try {
      const res = await revealSessionVotes(session.id);
      if (res?.error) {
        setErrorMsg(res.error);
      } else if (res?.session) {
        setSession(res.session);
        await loadVotes(session.id);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not reveal votes.');
    } finally {
      setRevealing(false);
    }
  };

  const handleNextRound = async () => {
    setRevealing(true);
    setErrorMsg(null);

    try {
      const res = await startNewVotingRound();
      if (res?.error) {
        setErrorMsg(res.error);
      } else if (res?.session) {
        setSession(res.session);
        setVotes([]);
        setSelectedGameId('');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not start next round.');
    } finally {
      setRevealing(false);
    }
  };

  const formatCountdown = (totalSeconds) => {
    if (totalSeconds === null) return null;
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  };

  const isRevealed = session?.status === 'revealed';

  return (
    <section className="space-y-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">2. Blind Game Vote</h2>
          <p className="text-xs text-neutral-500">
            {votes.length} {votes.length === 1 ? 'ballot' : 'ballots'} locked in
          </p>
        </div>

        <div className="flex items-center gap-2">
          {secondsLeft !== null && !isRevealed && (
            <span className="rounded-full bg-amber-100 px-3 py-1 font-mono text-xs font-semibold text-amber-900">
              {secondsLeft > 0
                ? `Doomsday Clock: ${formatCountdown(secondsLeft)}`
                : 'Time Expired'}
            </span>
          )}
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              isRevealed
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-neutral-100 text-neutral-700'
            }`}
          >
            {isRevealed ? 'Revealed' : 'Secret Ballot'}
          </span>
        </div>
      </div>

      {!isRevealed && (
        <div className="space-y-3">
          {!activePlayerId && (
            <p className="text-xs text-amber-700">
              Select your name above before locking in a vote.
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={selectedGameId}
              onChange={(e) => setSelectedGameId(e.target.value)}
              disabled={!activePlayerId}
              className="flex-1 rounded-lg border bg-white px-3 py-2 text-sm disabled:opacity-50"
            >
              <option value="">Choose a game from the shelf...</option>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.minPlayers}–{g.maxPlayers}p · {g.ownerName})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleCastVote}
              disabled={!activePlayerId || !selectedGameId || submitting}
              className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : myVote
                ? 'Update Vote'
                : 'Lock In Vote'}
            </button>
          </div>

          {votes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {votes.map((v) => (
                <span
                  key={v.id || v.player_id}
                  className="rounded-md bg-neutral-100 px-2.5 py-1 text-xs text-neutral-700"
                >
                  {playerNameById[v.player_id] || 'Player'} ✓
                </span>
              ))}
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={handleReveal}
              disabled={revealing || votes.length === 0}
              className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-800 disabled:opacity-50"
            >
              {revealing ? 'Revealing...' : 'Reveal All Votes Now'}
            </button>
          </div>
        </div>
      )}

      {isRevealed && (
        <div className="space-y-3">
          {tally.length === 0 ? (
            <p className="text-sm text-neutral-500">No votes were cast.</p>
          ) : (
            <div className="divide-y rounded-lg border">
              {tally.map((item) => (
                <div key={item.gameId} className="space-y-1 px-4 py-3">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span>{item.name}</span>
                    <span>
                      {item.voters.length}{' '}
                      {item.voters.length === 1 ? 'vote' : 'votes'}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600">
                    {item.voters.join(', ')}
                  </p>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleNextRound}
            disabled={revealing}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            {revealing ? 'Starting...' : 'Start New Voting Round'}
          </button>
        </div>
      )}

      {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
    </section>
  );
}
