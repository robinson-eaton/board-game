import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Vercel.');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
}

function parseCsvLine(line) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export async function POST(request) {
  try {
    const { playerId, playerName, sheetUrl } = await request.json();

    if ((!playerId && !playerName) || !sheetUrl) {
      return NextResponse.json(
        { error: 'Missing player or sheetUrl' },
        { status: 400 }
      );
    }

    const match = sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!match) {
      return NextResponse.json(
        { error: 'Invalid Google Sheet URL' },
        { status: 400 }
      );
    }

    const spreadsheetId = match[1];
    const csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=Shelf`;

    const sheetRes = await fetch(csvUrl, { cache: 'no-store' });
    if (!sheetRes.ok) {
      return NextResponse.json(
        { error: 'Could not read Google Sheet. Make sure sharing is Anyone with link.' },
        { status: 400 }
      );
    }

    const csvText = await sheetRes.text();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      return NextResponse.json(
        { error: 'No game rows found on the Shelf tab.' },
        { status: 400 }
      );
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idxTitle = headers.indexOf('title');
    const idxMin = headers.indexOf('min_players');
    const idxMax = headers.indexOf('max_players');
    const idxBestMin = headers.indexOf('best_min');
    const idxBestMax = headers.indexOf('best_max');
    const idxTime = headers.indexOf('play_time_mins');
    const idxNotes = headers.indexOf('notes');

    if (idxTitle === -1) {
      return NextResponse.json(
        { error: 'Missing "title" column in row 1.' },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();

    let player = null;
    if (playerId && !String(playerId).startsWith('local-')) {
      const { data, error } = await supabase
        .from('players')
        .select('id, name')
        .eq('id', playerId)
        .maybeSingle();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      player = data;
    }

    if (!player && playerName) {
      const { data, error } = await supabase
        .from('players')
        .select('id, name')
        .eq('name', playerName)
        .maybeSingle();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      player = data;
    }

    if (!player) {
      return NextResponse.json(
        { error: `Player not found in database (id: ${playerId || 'none'}).` },
        { status: 404 }
      );
    }

    const parsedGames = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const title = cols[idxTitle];
      if (!title) continue;

      parsedGames.push({
        player_id: player.id,
        owner_name: player.name,
        name: title,
        min_players: Number(cols[idxMin]) || 1,
        max_players: Number(cols[idxMax]) || 99,
        best_min: cols[idxBestMin] ? Number(cols[idxBestMin]) : null,
        best_max: cols[idxBestMax] ? Number(cols[idxBestMax]) : null,
        play_time_mins: cols[idxTime] ? Number(cols[idxTime]) : null,
        notes: idxNotes !== -1 ? cols[idxNotes] || null : null,
      });
    }

    await supabase.from('games').delete().eq('player_id', player.id);

    if (parsedGames.length > 0) {
      const { error: insertErr } = await supabase
        .from('games')
        .insert(parsedGames);

      if (insertErr) {
        return NextResponse.json(
          { error: insertErr.message },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ synced: parsedGames.length });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Unexpected sync error' },
      { status: 500 }
    );
  }
}
