'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@supabase/supabase-js';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
}

export async function revealSessionVotes(sessionId) {
  const supabase = getAdminSupabase();

  const { error } = await supabase
    .from('game_sessions')
    .update({ status: 'revealed' })
    .eq('id', sessionId);

  if (error) {
    return { error: error.message };
  }

  const { data: session, error: fetchError } = await supabase
    .from('game_sessions')
    .select('*')
    .eq('id', sessionId)
    .single();

  if (fetchError) {
    return { error: fetchError.message };
  }

  revalidatePath('/');
  return { session };
}

export async function startNewVotingRound(durationMinutes = 15) {
  const supabase = getAdminSupabase();
  const closesAt = new Date(
    Date.now() + durationMinutes * 60 * 1000
  ).toISOString();

  const { data: session, error } = await supabase
    .from('game_sessions')
    .insert({
      status: 'open',
      closes_at: closesAt,
    })
    .select('*')
    .single();

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/');
  return { session };
}
