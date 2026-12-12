'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@supabase/supabase-js';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
}

export async function revealSessionVotes(sessionId: string) {
  const supabase = getAdminSupabase();

  const { error } = await supabase
    .from('game_sessions')
    .update({
      status: 'revealed',
      revealed_at: new Date().toISOString(),
    })
    .eq('id', sessionId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/');
  return { ok: true };
}

export async function startNewVotingRound(title = 'Next Round', tableCount = 2) {
  const supabase = getAdminSupabase();

  const { data, error } = await supabase
    .from('game_sessions')
    .insert({
      title,
      status: 'voting',
      table_count: tableCount,
    })
    .select()
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath('/');
  return { ok: true, session: data };
}
