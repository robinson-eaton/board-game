'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import {
  Clock, Check, Lock, Unlock, RefreshCw,
  Trophy, Plus, Trash2, BookOpen, X, LogIn, LogOut, Link2, AlertCircle, UserPlus
} from 'lucide-react';

// Fallback catalog used before any Google Sheets are linked
const FALLBACK_GAMES = [
  { id: 'fb-1', title: 'Container', owner: 'Robinson', minPlayers: 3, maxPlayers: 5, bestMin: 4, bestMax: 5, playTime: 120 },
  { id: 'fb-2', title: 'Magical Athlete', owner: 'Roddy', minPlayers: 2, maxPlayers: 6, bestMin: 4, bestMax: 6, playTime: 30 },
  { id: 'fb-3', title: 'Bohnanza', owner: 'Chris', minPlayers: 3, maxPlayers: 7, bestMin: 4, bestMax: 5, playTime: 45 },
  { id: 'fb-4', title: 'Mission Red Planet', owner: 'Jeff Waters', minPlayers: 2, maxPlayers: 6, bestMin: 4, bestMax: 5, playTime: 60 },
  { id: 'fb-5', title: '7 Wonders', owner: 'Dylan', minPlayers: 3, maxPlayers: 7, bestMin: 4, bestMax: 6, playTime: 30 },
  { id: 'fb-6', title: 'Cosmic Encounter', owner: 'Eric', minPlayers: 3, maxPlayers: 5, bestMin: 4, bestMax: 5, playTime: 90 },
  { id: 'fb-7', title: 'Medici', owner: 'Boston Luke', minPlayers: 3, maxPlayers: 6, bestMin: 4, bestMax: 5, playTime: 60 },
  { id: 'fb-8', title: 'Ra', owner: 'Dan', minPlayers: 2, maxPlayers: 5, bestMin: 3, bestMax: 5, playTime: 45 },
  { id: 'fb-9', title: 'Zoo Vadis', owner: 'Robinson', minPlayers: 3, maxPlayers: 7, bestMin: 5, bestMax: 7, playTime: 75 },
  { id: 'fb-10', title: 'Long Shot: The Dice Game', owner: 'Helmet', minPlayers: 1, maxPlayers: 8, bestMin: 4, bestMax: 6, playTime: 30 },
  { id: 'fb-11', title: 'Heat: Pedal to the Metal', owner: 'Matt Miller', minPlayers: 1, maxPlayers: 6, bestMin: 4, bestMax: 6, playTime: 60 },
  { id: 'fb-12', title: 'Mascarade', owner: 'Jeff G', minPlayers: 2, maxPlayers: 13, bestMin: 6, bestMax: 10, playTime: 30 },
  { id: 'fb-13', title: 'Flip 7', owner: 'Roddy', minPlayers: 3, maxPlayers: 18, bestMin: 5, bestMax: 10, playTime: 20 },
  { id: 'fb-14', title: 'Sagrada', owner: 'Chris', minPlayers: 1, maxPlayers: 4, bestMin: 2, bestMax: 4, playTime: 45 },
  { id: 'fb-15', title: 'Skull King', owner: 'Dan', minPlayers: 2, maxPlayers: 8, bestMin: 4, bestMax: 6, playTime: 45 },
  { id: 'fb-16', title: 'Thieves Market', owner: 'Eric', minPlayers: 3, maxPlayers: 5, bestMin: 3, bestMax: 5, playTime: 45 },
];

function getSeatPartitions(totalPlayers, maxTables) {
  if (totalPlayers < 4 || totalPlayers > 12) return [];
  const results = [];
  function backtrack(remaining, k, minSeat, current) {
    if (remaining === 0) {
      results.push([...current]);
      return;
    }
    if (k === 0) return;
    for (let s = minSeat; s <= remaining; s++) {
      current.push(s);
      backtrack(remaining - s, k - 1, s, current);
      current.pop();
    }
  }
  const minAllowed = totalPlayers === 4 && maxTables >= 2 ? 2 : 3;
  backtrack(totalPlayers, maxTables, minAllowed, []);
  return results.map((p) => p.sort((a, b) => b - a));
}

function generateSlates(games, playerCount, tablesCount, maxTime) {
  const timeFiltered = games.filter((g) => g.playTime <= maxTime);
  const partitions = getSeatPartitions(playerCount, tablesCount);
  const slates = [];

  partitions.forEach((seats) => {
    if (seats.length === 1) {
      const s = seats[0];
      const matches = timeFiltered
        .filter((g) => g.minPlayers <= s && g.maxPlayers >= s)
        .sort((a, b) => {
          const aSweet = s >= a.bestMin && s <= a.bestMax ? 1 : 0;
          const bSweet = s >= b.bestMin && s <= b.bestMax ? 1 : 0;
          return bSweet - aSweet;
        });

      matches.slice(0, 2).forEach((g) => {
        slates.push({
          key: `1t-${g.title}-${s}`,
          label: `${g.title} (${s}p)`,
          tables: [{ tableNum: 1, seats: s, game: g }],
        });
      });
    } else if (seats.length === 2) {
      const [s1, s2] = seats;
      const t1Games = timeFiltered.filter((g) => g.minPlayers <= s1 && g.maxPlayers >= s1);
      const t2Games = timeFiltered.filter((g) => g.minPlayers <= s2 && g.maxPlayers >= s2);

      let added = 0;
      for (const g1 of t1Games) {
        for (const g2 of t2Games) {
          if (g1.title === g2.title) continue;
          if (Math.abs(g1.playTime - g2.playTime) > 45) continue;
          slates.push({
            key: `2t-${g1.title}-${s1}+${g2.title}-${s2}`,
            label: `${g1.title} (${s1}p) + ${g2.title} (${s2}p)`,
            tables: [
              { tableNum: 1, seats: s1, game: g1 },
              { tableNum: 2, seats: s2, game: g2 },
            ],
          });
          added++;
          if (added >= 2) break;
        }
        if (added >= 2) break;
      }
    } else if (seats.length === 3) {
      const [s1, s2, s3] = seats;
      const g1 = timeFiltered.find((g) => g.minPlayers <= s1 && g.maxPlayers >= s1);
      const g2 = timeFiltered.find((g) => g.minPlayers <= s2 && g.maxPlayers >= s2 && g.title !== g1?.title);
      const g3 = timeFiltered.find((g) => g.minPlayers <= s3 && g.maxPlayers >= s3 && g.title !== g1?.title && g.title !== g2?.title);
      if (g1 && g2 && g3) {
        slates.push({
          key: `3t-${g1.title}+${g2.title}+${g3.title}`,
          label: `${g1.title} (${s1}p) + ${g2.title} (${s2}p) + ${g3.title} (${s3}p)`,
          tables: [
            { tableNum: 1, seats: s1, game: g1 },
            { tableNum: 2, seats: s2, game: g2 },
            { tableNum: 3, seats: s3, game: g3 },
          ],
        });
      }
    }
  });

  const unique = [];
  const seen = new Set();
  for (const s of slates) {
    if (!seen.has(s.key)) {
      seen.add(s.key);
      unique.push(s);
    }
  }
  return unique.slice(0, 5);
}

export default function BoardLeagueApp() {
  const supabase = useMemo(
    () =>
      createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ),
    []
  );

  const [sessionUser, setSessionUser] = useState(null);
  const [players, setPlayers] = useState([]);
  const [activePlayerId, setActivePlayerId] = useState('');
  const [gameNight, setGameNight] = useState(null);
  const [rsvps, setRsvps] = useState({});
  const [votes, setVotes] = useState({});
  const [results, setResults] = useState([]);

  const [sheetGames, setSheetGames] = useState([]);
  const [syncErrors, setSyncErrors] = useState([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newGuestInline, setNewGuestInline] = useState('');
  const [showAddGuestInput, setShowAddGuestInput] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showShelfModal, setShowShelfModal] = useState(false);

  const [mode, setMode] = useState('choosing');
  const [secondsLeft, setSecondsLeft] = useState(5400);

  // Scoring form state
  const [scoreGameTitle, setScoreGameTitle] = useState('Container');
  const [p1Id, setP1Id] = useState('');
  const [p2Id, setP2Id] = useState('');
  const [p3Id, setP3Id] = useState('');
  const [tie12, setTie12] = useState(false);
  const [tie23, setTie23] = useState(false);
  const [isFiller, setIsFiller] = useState(false);

  // Load auth user
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setSessionUser(data?.user || null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUser(session?.user || null);
    });
    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  // Fetch synced Google Sheets for attending members
  const fetchEligibleSheetGames = useCallback(async (nightId, refresh = false) => {
    if (!nightId) return;
    setIsSyncing(true);
    try {
      const res = await fetch(`/api/eligible-games?gameNightId=${nightId}${refresh ? '&refresh=true' : ''}`);
      const json = await res.json();
      if (res.ok) {
        setSheetGames(json.eligibleGames || []);
        setSyncErrors(json.syncErrors || []);
      }
    } catch (e) {
      console.error('Sheet sync error:', e);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Load league data from Supabase
  const loadLeagueState = useCallback(async () => {
    const { data: playerRows } = await supabase
      .from('players')
      .select('*')
      .order('created_at', { ascending: true });

    let allPlayers = playerRows || [];

    // Auto-create a player profile if a brand-new Google user signs in and doesn't match any existing row
    if (sessionUser) {
      let matched = allPlayers.find((p) => p.auth_user_id === sessionUser.id);
      if (!matched && sessionUser.email) {
        matched = allPlayers.find((p) => p.email?.toLowerCase() === sessionUser.email.toLowerCase());
        if (matched) {
          await supabase.from('players').update({ auth_user_id: sessionUser.id }).eq('id', matched.id);
        }
      }
      if (!matched) {
        const googleName =
          sessionUser.user_metadata?.full_name ||
          sessionUser.user_metadata?.name ||
          sessionUser.email?.split('@')[0] ||
          'New Guest';
        const { data: createdPlayer } = await supabase
          .from('players')
          .insert({
            auth_user_id: sessionUser.id,
            display_name: googleName,
            email: sessionUser.email,
            is_guest: true,
          })
          .select()
          .maybeSingle();
        if (createdPlayer) {
          allPlayers = [...allPlayers, createdPlayer];
          matched = createdPlayer;
        }
      }
      if (matched) {
        setActivePlayerId((prev) => prev || matched.id);
        setSheetUrlInput(matched.google_sheet_url || '');
      }
    } else if (allPlayers.length > 0) {
      setActivePlayerId((prev) => prev || allPlayers[0].id);
      setSheetUrlInput((prev) => prev || allPlayers[0].google_sheet_url || '');
    }

    setPlayers(allPlayers);

    // Get or create today's game night
    const todayStr = new Date().toISOString().slice(0, 10);
    let { data: night } = await supabase
      .from('game_nights')
      .select('*')
      .eq('session_date', todayStr)
      .maybeSingle();

    if (!night) {
      const kickoff = new Date();
      kickoff.setHours(19, 0, 0, 0);
      if (kickoff.getTime() < Date.now()) {
        kickoff.setDate(kickoff.getDate() + 1);
      }
      const { data: createdNight } = await supabase
        .from('game_nights')
        .insert({
          session_date: todayStr,
          kickoff_timestamp: kickoff.toISOString(),
          available_tables: 2,
          max_play_time_mins: 150,
          is_locked: false,
        })
        .select()
        .single();
      night = createdNight;

      // Default core members (up to 9) to "In" on a fresh night
      if (night && allPlayers.length > 0) {
        const coreMembers = allPlayers.filter((p) => !p.is_guest).slice(0, 9);
        const defaultRsvps = coreMembers.map((p) => ({
          game_night_id: night.id,
          player_id: p.id,
          is_attending: true,
        }));
        if (defaultRsvps.length > 0) {
          await supabase.from('night_rsvps').insert(defaultRsvps);
        }
      }
    }

    setGameNight(night);

    if (night) {
      const [{ data: rsvpRows }, { data: voteRows }] = await Promise.all([
        supabase.from('night_rsvps').select('*').eq('game_night_id', night.id),
        supabase.from('night_votes').select('*').eq('game_night_id', night.id),
      ]);

      const rsvpMap = {};
      (rsvpRows || []).forEach((r) => {
        rsvpMap[r.player_id] = r.is_attending;
      });
      setRsvps(rsvpMap);

      const voteMap = {};
      (voteRows || []).forEach((v) => {
        voteMap[v.player_id] = v.slate_key;
      });
      setVotes(voteMap);

      await fetchEligibleSheetGames(night.id, false);
    }

    // Load season results
    const { data: resultRows } = await supabase
      .from('game_results')
      .select(`
        id,
        game_title,
        is_filler,
        played_at,
        result_placements (
          player_id,
          finish_rank,
          points_awarded
        )
      `)
      .order('played_at', { ascending: false });

    setResults(resultRows || []);
  }, [supabase, sessionUser, fetchEligibleSheetGames]);

  useEffect(() => {
    loadLeagueState();
  }, [loadLeagueState]);

  // Live Doomsday Clock countdown to 7:00 PM
  useEffect(() => {
    if (!gameNight?.kickoff_timestamp) return;
    const updateClock = () => {
      const diff = Math.max(0, Math.floor((new Date(gameNight.kickoff_timestamp).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [gameNight?.kickoff_timestamp]);

  const formatCountdown = (totalSecs) => {
    const h = String(Math.floor(totalSecs / 3600)).padStart(2, '0');
    const m = String(Math.floor((totalSecs % 3600) / 60)).padStart(2, '0');
    const s = String(totalSecs % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  const handleGoogleSignIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
  };

  const handleClaimOrSwitchMember = async (playerId) => {
    setActivePlayerId(playerId);
    const chosen = players.find((p) => p.id === playerId);
    setSheetUrlInput(chosen?.google_sheet_url || '');
    if (sessionUser) {
      await supabase
        .from('players')
        .update({ auth_user_id: sessionUser.id, email: sessionUser.email })
        .eq('id', playerId);
      loadLeagueState();
    }
  };

  // Add a brand-new guest or player to the database (and mark them In for tonight)
  const addPlayerOrGuest = async (rawName, sheetUrl = '') => {
    const cleanName = rawName.trim();
    if (!cleanName) return null;

    const existing = players.find(
      (p) => p.display_name.toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) {
      setActivePlayerId(existing.id);
      if (gameNight?.id) {
        await supabase.from('night_rsvps').upsert({
          game_night_id: gameNight.id,
          player_id: existing.id,
          is_attending: true,
          updated_at: new Date().toISOString(),
        });
      }
      await loadLeagueState();
      return existing;
    }

    const { data: inserted, error } = await supabase
      .from('players')
      .insert({
        display_name: cleanName,
        google_sheet_url: sheetUrl.trim() || null,
        is_guest: true,
      })
      .select()
      .single();

    if (!error && inserted) {
      setActivePlayerId(inserted.id);
      setSheetUrlInput(inserted.google_sheet_url || '');
      if (gameNight?.id) {
        await supabase.from('night_rsvps').upsert({
          game_night_id: gameNight.id,
          player_id: inserted.id,
          is_attending: true,
          updated_at: new Date().toISOString(),
        });
      }
      await loadLeagueState();
      return inserted;
    }
    return null;
  };

  const handleInlineAddGuest = async (e) => {
    e.preventDefault();
    if (!newGuestInline.trim()) return;
    await addPlayerOrGuest(newGuestInline);
    setNewGuestInline('');
    setShowAddGuestInput(false);
  };

  const handleSaveSheetUrl = async (e) => {
    e.preventDefault();
    if (activePlayerId === '__new__') {
      if (!newPlayerName.trim()) return;
      await addPlayerOrGuest(newPlayerName, sheetUrlInput);
      setNewPlayerName('');
      if (gameNight?.id) {
        await fetchEligibleSheetGames(gameNight.id, true);
      }
      setShowProfileModal(false);
      return;
    }

    if (!activePlayerId) return;
    await supabase
      .from('players')
      .update({ google_sheet_url: sheetUrlInput.trim() })
      .eq('id', activePlayerId);
    await loadLeagueState();
    if (gameNight?.id) {
      await fetchEligibleSheetGames(gameNight.id, true);
    }
    setShowProfileModal(false);
  };

  const toggleRsvp = async (playerId) => {
    if (!gameNight || gameNight.is_locked) return;
    const nextVal = !rsvps[playerId];
    setRsvps((prev) => ({ ...prev, [playerId]: nextVal }));

    await supabase.from('night_rsvps').upsert({
      game_night_id: gameNight.id,
      player_id: playerId,
      is_attending: nextVal,
      updated_at: new Date().toISOString(),
    });

    await fetchEligibleSheetGames(gameNight.id, false);
  };

  const updateNightConfig = async (patch) => {
    if (!gameNight) return;
    setGameNight((prev) => ({ ...prev, ...patch }));
    await supabase.from('game_nights').update(patch).eq('id', gameNight.id);
  };

  const castVote = async (slate) => {
    if (!gameNight || gameNight.is_locked || !activePlayerId || activePlayerId === '__new__') return;
    const alreadyPicked = votes[activePlayerId] === slate.key;

    if (alreadyPicked) {
      const next = { ...votes };
      delete next[activePlayerId];
      setVotes(next);
      await supabase
        .from('night_votes')
        .delete()
        .eq('game_night_id', gameNight.id)
        .eq('player_id', activePlayerId);
    } else {
      setVotes((prev) => ({ ...prev, [activePlayerId]: slate.key }));
      await supabase.from('night_votes').upsert({
        game_night_id: gameNight.id,
        player_id: activePlayerId,
        slate_key: slate.key,
        slate_label: slate.label,
        updated_at: new Date().toISOString(),
      });
    }
  };

  // Active game pool: uses synced Google Sheets if any attending member has linked a sheet; otherwise falls back to starter catalog
  const activePool = useMemo(() => {
    if (sheetGames.length > 0) return sheetGames;
    const attendingNames = new Set(
      players.filter((p) => rsvps[p.id]).map((p) => p.display_name)
    );
    return FALLBACK_GAMES.filter((g) => attendingNames.has(g.owner));
  }, [sheetGames, players, rsvps]);

  const attendingPlayers = useMemo(
    () => players.filter((p) => rsvps[p.id]),
    [players, rsvps]
  );

  const candidateSlates = useMemo(() => {
    if (!gameNight) return [];
    return generateSlates(
      activePool,
      attendingPlayers.length,
      gameNight.available_tables,
      gameNight.max_play_time_mins
    );
  }, [activePool, attendingPlayers.length, gameNight]);

  const voteCountsBySlate = useMemo(() => {
    const counts = {};
    attendingPlayers.forEach((p) => {
      const key = votes[p.id];
      if (!key) return;
      if (!counts[key]) counts[key] = [];
      counts[key].push(p.display_name);
    });
    return counts;
  }, [attendingPlayers, votes]);

  const leadingSlate = useMemo(() => {
    if (candidateSlates.length === 0) return null;
    if (gameNight?.locked_slate_key) {
      return candidateSlates.find((s) => s.key === gameNight.locked_slate_key) || candidateSlates[0];
    }
    return [...candidateSlates].sort(
      (a, b) => (voteCountsBySlate[b.key]?.length || 0) - (voteCountsBySlate[a.key]?.length || 0)
    )[0];
  }, [candidateSlates, gameNight?.locked_slate_key, voteCountsBySlate]);

  const handleToggleLock = async () => {
    if (!gameNight) return;
    const nextLock = !gameNight.is_locked;
    await updateNightConfig({
      is_locked: nextLock,
      locked_slate_key: nextLock ? leadingSlate?.key || null : null,
    });
  };

  // Submit 7/5/3 game score
  const handleLogScore = async (e) => {
    e.preventDefault();
    if (!gameNight || !p1Id || !p2Id || !p3Id) return;
    const mult = isFiller ? 0.5 : 1;
    let pts1 = 7 * mult;
    let pts2 = 5 * mult;
    let pts3 = 3 * mult;

    if (tie12) {
      pts1 = ((7 + 5) / 2) * mult;
      pts2 = ((7 + 5) / 2) * mult;
    } else if (tie23) {
      pts2 = ((5 + 3) / 2) * mult;
      pts3 = ((5 + 3) / 2) * mult;
    }

    const { data: insertedGame } = await supabase
      .from('game_results')
      .insert({
        game_night_id: gameNight.id,
        game_title: scoreGameTitle,
        is_filler: isFiller,
      })
      .select()
      .single();

    if (insertedGame) {
      await supabase.from('result_placements').insert([
        { result_id: insertedGame.id, player_id: p1Id, finish_rank: 1, points_awarded: pts1 },
        { result_id: insertedGame.id, player_id: p2Id, finish_rank: tie12 ? 1 : 2, points_awarded: pts2 },
        { result_id: insertedGame.id, player_id: p3Id, finish_rank: tie23 ? 2 : 3, points_awarded: pts3 },
      ]);
      setP1Id('');
      setP2Id('');
      setP3Id('');
      setTie12(false);
      setTie23(false);
      setIsFiller(false);
      await loadLeagueState();
    }
  };

  const handleUndoResult = async (resultId) => {
    await supabase.from('game_results').delete().eq('id', resultId);
    await loadLeagueState();
  };

  // Season standings calculation
  const standings = useMemo(() => {
    const stats = {};
    players.forEach((p) => {
      stats[p.id] = {
        id: p.id,
        name: p.display_name,
        isGuest: p.is_guest,
        points: 0,
        firsts: 0,
        seconds: 0,
        thirds: 0,
        plays: 0,
        rankSum: 0,
      };
    });

    results.forEach((res) => {
      (res.result_placements || []).forEach((pl) => {
        if (!stats[pl.player_id]) return;
        stats[pl.player_id].points += Number(pl.points_awarded);
        stats[pl.player_id].plays += 1;
        stats[pl.player_id].rankSum += Number(pl.finish_rank);
        if (pl.finish_rank === 1) stats[pl.player_id].firsts += 1;
        else if (pl.finish_rank === 2) stats[pl.player_id].seconds += 1;
        else if (pl.finish_rank === 3) stats[pl.player_id].thirds += 1;
      });
    });

    return Object.values(stats)
      .filter((row) => !row.isGuest || row.plays > 0)
      .sort((a, b) => b.points - a.points || b.firsts - a.firsts);
  }, [players, results]);

  const activePlayer = players.find((p) => p.id === activePlayerId);
  const votedCount = attendingPlayers.filter((p) => votes[p.id]).length;

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#1C1B18] pb-16">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DCD7CD] bg-[#F7F5F0]/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold tracking-tight">Board</span>
              <span className="rounded-full border border-[#DCD7CD] bg-[#EFECE6] px-2.5 py-0.5 text-xs font-medium text-[#57534E]">
                {attendingPlayers.length} In · {gameNight?.available_tables || 2} Tables
              </span>
            </div>
            <p className="text-xs text-[#78716C]">Thursday 7:00 PM Kickoff</p>
          </div>

          {/* Auth & Google Sheet Link Trigger */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowProfileModal(true)}
              className="flex items-center gap-1.5 rounded-lg border border-[#DCD7CD] bg-white px-3 py-1.5 text-xs font-medium hover:bg-[#EFECE6]"
            >
              <Link2 className="h-3.5 w-3.5 text-[#57534E]" />
              <span>{activePlayer ? activePlayer.display_name : 'Join / Select Name'}</span>
              {activePlayer?.google_sheet_url && (
                <span className="h-2 w-2 rounded-full bg-emerald-600" title="Google Sheet Linked" />
              )}
            </button>

            {sessionUser ? (
              <button
                onClick={handleSignOut}
                className="flex items-center gap-1 rounded-lg border border-[#DCD7CD] bg-[#EFECE6] px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#1C1B18]"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                onClick={handleGoogleSignIn}
                className="flex items-center gap-1.5 rounded-lg bg-[#1C1B18] px-3 py-1.5 text-xs font-medium text-[#F7F5F0] hover:bg-[#33312C]"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in with Google</span>
              </button>
            )}
          </div>
        </div>

        {/* Two Major Modes */}
        <div className="mx-auto max-w-3xl px-4 pb-3">
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#DCD7CD] bg-[#EFECE6] p-1">
            <button
              onClick={() => setMode('choosing')}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'choosing'
                  ? 'bg-[#1C1B18] text-[#F7F5F0] shadow-sm'
                  : 'text-[#57534E] hover:text-[#1C1B18]'
              }`}
            >
              1. Choosing Mode
            </button>
            <button
              onClick={() => setMode('scoring')}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'scoring'
                  ? 'bg-[#1C1B18] text-[#F7F5F0] shadow-sm'
                  : 'text-[#57534E] hover:text-[#1C1B18]'
              }`}
            >
              2. Scoring Mode
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
        {mode === 'choosing' ? (
          <>
            {/* Doomsday Clock Bar */}
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCD7CD] bg-white p-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#78716C]">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Doomsday Clock to 7:00 PM</span>
                </div>
                <div className="mt-1 font-mono text-2xl font-bold tracking-tight">
                  {gameNight?.is_locked ? 'SLATE LOCKED' : formatCountdown(secondsLeft)}
                </div>
                <p className="mt-0.5 text-xs text-[#78716C]">
                  Ballot locks at 7:00 PM so hosts can pull boxes before everyone arrives.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowShelfModal(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-[#DCD7CD] bg-[#EFECE6] px-3 py-2 text-xs font-semibold hover:bg-[#E5E0D8]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Browse Shelf ({activePool.length})</span>
                </button>
                <button
                  onClick={handleToggleLock}
                  className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                    gameNight?.is_locked
                      ? 'border border-[#DCD7CD] bg-white text-[#1C1B18]'
                      : 'bg-[#1C1B18] text-[#F7F5F0]'
                  }`}
                >
                  {gameNight?.is_locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  <span>{gameNight?.is_locked ? 'Unlock' : 'Lock Slate'}</span>
                </button>
              </div>
            </section>

            {/* Locked Slate Banner */}
            {gameNight?.is_locked && leadingSlate && (
              <section className="rounded-2xl border-2 border-[#1C1B18] bg-[#EFECE6] p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                  7:00 PM Locked Slate · Pull These Boxes
                </div>
                <div className="mt-1 text-lg font-bold">{leadingSlate.label}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {leadingSlate.tables.map((t) => (
                    <span
                      key={t.tableNum}
                      className="rounded-lg border border-[#DCD7CD] bg-white px-2.5 py-1 text-xs font-medium"
                    >
                      Table {t.tableNum}: <strong>{t.game.title}</strong> ({t.seats}p · {t.game.owner}&apos;s Sheet)
                    </span>
                  ))}
                </div>
              </section>
            )}

            {/* Step 1: Attendance & Table Setup */}
            <section className="rounded-2xl border border-[#DCD7CD] bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">Step 1 · Who&apos;s In &amp; Table Count</h2>
                  <p className="text-xs text-[#78716C]">
                    Tap members or add a guest. Attending members&apos; linked Google Sheets enter the pool automatically.
                  </p>
                </div>
                <button
                  onClick={() => fetchEligibleSheetGames(gameNight?.id, true)}
                  disabled={isSyncing}
                  className="flex items-center gap-1 rounded-lg border border-[#DCD7CD] bg-[#EFECE6] px-2.5 py-1.5 text-xs font-medium hover:bg-[#E5E0D8]"
                  title="Force refresh Google Sheets"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : 'Sync Sheets'}</span>
                </button>
              </div>

              {syncErrors.length > 0 && (
                <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                  {syncErrors.map((err, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        <strong>{err.player}:</strong> {err.reason}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {players.map((p) => {
                  const isIn = !!rsvps[p.id];
                  return (
                    <button
                      key={p.id}
                      onClick={() => toggleRsvp(p.id)}
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        isIn
                          ? 'border-[#1C1B18] bg-[#1C1B18] text-[#F7F5F0]'
                          : 'border-[#DCD7CD] bg-[#F7F5F0] text-[#78716C] hover:border-[#1C1B18]'
                      }`}
                    >
                      <span>{p.display_name}</span>
                      {p.google_sheet_url && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${isIn ? 'bg-emerald-400' : 'bg-emerald-600'}`}
                          title="Google Sheet connected"
                        />
                      )}
                    </button>
                  );
                })}

                {!showAddGuestInput ? (
                  <button
                    type="button"
                    onClick={() => setShowAddGuestInput(true)}
                    className="flex items-center gap-1 rounded-full border border-dashed border-[#78716C] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#1C1B18] hover:text-[#1C1B18]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Add Guest</span>
                  </button>
                ) : (
                  <form onSubmit={handleInlineAddGuest} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      placeholder="Guest name..."
                      value={newGuestInline}
                      onChange={(e) => setNewGuestInline(e.target.value)}
                      className="w-36 rounded-full border border-[#1C1B18] bg-white px-3 py-1 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-full bg-[#1C1B18] px-3 py-1 text-xs font-semibold text-[#F7F5F0]"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddGuestInput(false);
                        setNewGuestInline('');
                      }}
                      className="rounded-full p-1 text-[#78716C] hover:text-[#1C1B18]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#DCD7CD] pt-3">
                <div>
                  <label className="block text-xs font-semibold text-[#57534E]">Tables Available</label>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {[1, 2, 3].map((num) => (
                      <button
                        key={num}
                        onClick={() => updateNightConfig({ available_tables: num })}
                        className={`rounded-lg border py-1.5 text-xs font-bold ${
                          gameNight?.available_tables === num
                            ? 'border-[#1C1B18] bg-[#1C1B18] text-[#F7F5F0]'
                            : 'border-[#DCD7CD] bg-[#F7F5F0] text-[#57534E]'
                        }`}
                      >
                        {num} {num === 1 ? 'Table' : 'Tables'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#57534E]">Max Time per Game</label>
                  <div className="mt-1 grid grid-cols-3 gap-1.5">
                    {[90, 150, 210].map((mins) => (
                      <button
                        key={mins}
                        onClick={() => updateNightConfig({ max_play_time_mins: mins })}
                        className={`rounded-lg border py-1.5 text-xs font-bold ${
                          gameNight?.max_play_time_mins === mins
                            ? 'border-[#1C1B18] bg-[#1C1B18] text-[#F7F5F0]'
                            : 'border-[#DCD7CD] bg-[#F7F5F0] text-[#57534E]'
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Step 2: Single-Tap Group Slate Vote (No Rankings) */}
            <section className="rounded-2xl border border-[#DCD7CD] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Step 2 · Cast Your Vote</h2>
                  <p className="text-xs text-[#78716C]">
                    Pick the table setup you want to play tonight ({votedCount} of {attendingPlayers.length} voted).
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[#78716C]">Voting as:</span>
                  <select
                    value={activePlayerId}
                    onChange={(e) => {
                      if (e.target.value === '__new__') {
                        setShowProfileModal(true);
                      } else {
                        handleClaimOrSwitchMember(e.target.value);
                      }
                    }}
                    className="rounded-lg border border-[#DCD7CD] bg-[#F7F5F0] px-2.5 py-1.5 font-semibold"
                  >
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.display_name}
                      </option>
                    ))}
                    <option value="__new__">+ New Guest / Member...</option>
                  </select>
                </div>
              </div>

              {attendingPlayers.length < 4 ? (
                <div className="mt-4 rounded-xl border border-[#DCD7CD] bg-[#F7F5F0] p-4 text-center text-xs text-[#78716C]">
                  Select at least 4 attending players in Step 1 to generate table splits.
                </div>
              ) : candidateSlates.length === 0 ? (
                <div className="mt-4 rounded-xl border border-[#DCD7CD] bg-[#F7F5F0] p-4 text-center text-xs text-[#78716C]">
                  No valid combinations fit {attendingPlayers.length} players across {gameNight?.available_tables} table(s) under {gameNight?.max_play_time_mins}m. Try adding a table or increasing max time.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {candidateSlates.map((slate) => {
                    const voters = voteCountsBySlate[slate.key] || [];
                    const isMyPick = votes[activePlayerId] === slate.key;
                    return (
                      <div
                        key={slate.key}
                        className={`rounded-xl border p-3.5 transition ${
                          isMyPick
                            ? 'border-2 border-[#1C1B18] bg-[#EFECE6]'
                            : 'border-[#DCD7CD] bg-[#F7F5F0]/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1.5">
                            {slate.tables.map((t) => (
                              <div key={t.tableNum} className="flex items-center gap-2 text-sm">
                                <span className="rounded bg-[#1C1B18] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#F7F5F0]">
                                  T{t.tableNum} · {t.seats}p
                                </span>
                                <span className="font-bold">{t.game.title}</span>
                                <span className="text-xs text-[#78716C]">
                                  ({t.game.playTime}m · {t.game.owner})
                                </span>
                              </div>
                            ))}
                          </div>

                          <button
                            onClick={() => castVote(slate)}
                            disabled={gameNight?.is_locked}
                            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                              isMyPick
                                ? 'bg-[#1C1B18] text-[#F7F5F0]'
                                : 'border border-[#DCD7CD] bg-white text-[#1C1B18] hover:border-[#1C1B18]'
                            }`}
                          >
                            {isMyPick && <Check className="h-3.5 w-3.5" />}
                            <span>{isMyPick ? 'Voted' : 'Vote for this slate'}</span>
                            <span className="ml-1 rounded-full bg-[#EFECE6] px-2 py-0.5 font-mono text-[11px] text-[#1C1B18]">
                              {voters.length}
                            </span>
                          </button>
                        </div>

                        {voters.length > 0 && (
                          <div className="mt-2 border-t border-[#DCD7CD]/70 pt-2 text-xs text-[#57534E]">
                            Votes: {voters.join(', ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            {/* Scoring Mode Step 1: Quick-Log 7 / 5 / 3 Podium */}
            <section className="rounded-2xl border border-[#DCD7CD] bg-white p-4">
              <h2 className="text-base font-bold">Step 1 · Log Table Finish (7 / 5 / 3)</h2>
              <p className="text-xs text-[#78716C]">
                Award 7 pts for 1st, 5 pts for 2nd, and 3 pts for 3rd. Ties split the occupied spots automatically.
              </p>

              <form onSubmit={handleLogScore} className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#57534E]">Game Played</label>
                  <select
                    value={scoreGameTitle}
                    onChange={(e) => setScoreGameTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCD7CD] bg-[#F7F5F0] px-3 py-2 text-sm font-semibold"
                  >
                    {Array.from(new Set([...activePool, ...FALLBACK_GAMES].map((g) => g.title))).map((title) => (
                      <option key={title} value={title}>
                        {title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-amber-800">1st Place (7 pts)</label>
                    <select
                      required
                      value={p1Id}
                      onChange={(e) => setP1Id(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCD7CD] bg-[#F7F5F0] px-2.5 py-2 text-sm font-medium"
                    >
                      <option value="">Select player...</option>
                      {players
                        .filter((p) => p.id !== p2Id && p.id !== p3Id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.display_name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-600">2nd Place (5 pts)</label>
                    <select
                      required
                      value={p2Id}
                      onChange={(e) => setP2Id(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCD7CD] bg-[#F7F5F0] px-2.5 py-2 text-sm font-medium"
                    >
                      <option value="">Select player...</option>
                      {players
                        .filter((p) => p.id !== p1Id && p.id !== p3Id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.display_name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-orange-800">3rd Place (3 pts)</label>
                    <select
                      required
                      value={p3Id}
                      onChange={(e) => setP3Id(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCD7CD] bg-[#F7F5F0] px-2.5 py-2 text-sm font-medium"
                    >
                      <option value="">Select player...</option>
                      {players
                        .filter((p) => p.id !== p1Id && p.id !== p2Id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.display_name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#57534E]">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={tie12}
                      onChange={(e) => {
                        setTie12(e.target.checked);
                        if (e.target.checked) setTie23(false);
                      }}
                    />
                    <span>Tie for 1st (6 / 6 / 3)</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={tie23}
                      onChange={(e) => {
                        setTie23(e.target.checked);
                        if (e.target.checked) setTie12(false);
                      }}
                    />
                    <span>Tie for 2nd (7 / 4 / 4)</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={isFiller}
                      onChange={(e) => setIsFiller(e.target.checked)}
                    />
                    <span>Short filler game (0.5x: 3.5 / 2.5 / 1.5)</span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C1B18] py-2.5 text-sm font-bold text-[#F7F5F0] hover:bg-[#33312C]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Post 7 / 5 / 3 Result</span>
                </button>
              </form>
            </section>

            {/* Scoring Mode Step 2: Running Season Tally */}
            <section className="rounded-2xl border border-[#DCD7CD] bg-white p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">Step 2 · Running Season Tally</h2>
                  <p className="text-xs text-[#78716C]">
                    Cumulative season points, podium finishes, and average rank (1.00 = 1st place).
                  </p>
                </div>
                <Trophy className="h-5 w-5 text-amber-600" />
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#DCD7CD] text-xs uppercase text-[#78716C]">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2">Player</th>
                      <th className="py-2 text-right">Pts</th>
                      <th className="py-2 text-center">1st / 2nd / 3rd</th>
                      <th className="py-2 text-right">Plays</th>
                      <th className="py-2 text-right">Avg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCD7CD]/60">
                    {standings.map((row, idx) => (
                      <tr key={row.id} className={idx === 0 && row.points > 0 ? 'bg-amber-50/60 font-semibold' : ''}>
                        <td className="py-2.5 pr-2 font-mono text-xs text-[#78716C]">{idx + 1}</td>
                        <td className="py-2.5 font-medium">{row.name}</td>
                        <td className="py-2.5 text-right font-mono font-bold">{row.points}</td>
                        <td className="py-2.5 text-center font-mono text-xs text-[#57534E]">
                          {row.firsts} / {row.seconds} / {row.thirds}
                        </td>
                        <td className="py-2.5 text-right font-mono text-xs">{row.plays}</td>
                        <td className="py-2.5 text-right font-mono text-xs text-[#57534E]">
                          {row.plays > 0 ? (row.rankSum / row.plays).toFixed(2) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Scoring Mode Step 3: Logged Games History */}
            <section className="rounded-2xl border border-[#DCD7CD] bg-white p-4">
              <h2 className="text-base font-bold">Step 3 · Session Log ({results.length})</h2>
              <p className="text-xs text-[#78716C]">
                Each completed table awards its own points. Undo removes an entry and updates the tally immediately.
              </p>

              {results.length === 0 ? (
                <p className="mt-3 text-xs text-[#78716C]">No games logged yet this season.</p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {results.map((res) => (
                    <div
                      key={res.id}
                      className="flex items-center justify-between rounded-xl border border-[#DCD7CD] bg-[#F7F5F0] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-sm font-bold">
                          <span>{res.game_title}</span>
                          {res.is_filler && (
                            <span className="rounded bg-[#DCD7CD] px-1.5 py-0.5 text-[10px] font-semibold">
                              0.5x Filler
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-[#57534E]">
                          {(res.result_placements || [])
                            .sort((a, b) => a.finish_rank - b.finish_rank)
                            .map((pl) => {
                              const pName = players.find((p) => p.id === pl.player_id)?.display_name || 'Player';
                              return `${pl.finish_rank}. ${pName} (+${pl.points_awarded})`;
                            })
                            .join(' · ')}
                        </div>
                      </div>
                      <button
                        onClick={() => handleUndoResult(res.id)}
                        className="rounded-lg border border-[#DCD7CD] bg-white p-1.5 text-[#78716C] hover:text-red-700"
                        title="Undo game result"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Member / Guest Profile & Google Sheet Link Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCD7CD] bg-[#F7F5F0] p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Your Name &amp; Game Shelf Sheet</h3>
              <button onClick={() => setShowProfileModal(false)} className="rounded-lg p-1 hover:bg-[#EFECE6]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSheetUrl} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#57534E]">Select Your Name or Join as a Guest</label>
                <select
                  value={activePlayerId}
                  onChange={(e) => {
                    if (e.target.value === '__new__') {
                      setActivePlayerId('__new__');
                      setSheetUrlInput('');
                    } else {
                      handleClaimOrSwitchMember(e.target.value);
                    }
                  }}
                  className="mt-1 w-full rounded-xl border border-[#DCD7CD] bg-white px-3 py-2 text-sm font-semibold"
                >
                  {players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                  <option value="__new__">+ Add New Guest / Player Name...</option>
                </select>
              </div>

              {activePlayerId === '__new__' && (
                <div>
                  <label className="block text-xs font-semibold text-[#57534E]">Guest / Player Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sarah"
                    value={newPlayerName}
                    onChange={(e) => setNewPlayerName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCD7CD] bg-white px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#57534E]">
                  Personal Google Sheet URL (optional, with &ldquo;Shelf&rdquo; tab)
                </label>
                <input
                  type="url"
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCD7CD] bg-white px-3 py-2 text-sm"
                />
                <p className="mt-1.5 text-xs text-[#78716C]">
                  Guests don&apos;t need a Google Sheet to vote or score—just pick or add your name. If you do link a sheet, set it to <strong>Anyone with the link can view</strong> with a tab named <strong>Shelf</strong>.
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="rounded-xl border border-[#DCD7CD] bg-white px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#1C1B18] px-4 py-2 text-xs font-semibold text-[#F7F5F0]"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Active Shelf Drawer Modal */}
      {showShelfModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-[#DCD7CD] bg-[#F7F5F0] p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#DCD7CD] pb-3">
              <div>
                <h3 className="text-base font-bold">Tonight&apos;s Eligible Shelf ({activePool.length} games)</h3>
                <p className="text-xs text-[#78716C]">
                  Pulled from attending members&apos; linked Google Sheets.
                </p>
              </div>
              <button onClick={() => setShowShelfModal(false)} className="rounded-lg p-1 hover:bg-[#EFECE6]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
              {activePool.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between rounded-xl border border-[#DCD7CD] bg-white px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-sm">{g.title}</div>
                    <div className="text-[#78716C]">Owner: {g.owner}</div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-semibold">
                      {g.minPlayers}–{g.maxPlayers}p
                    </div>
                    <div className="text-[#78716C]">{g.playTime}m</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
