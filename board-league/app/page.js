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
        DEFAULT_
