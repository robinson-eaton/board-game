import { NextResponse } from 'next/server';
import { google } from 'googleapis';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const sheetCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

export function extractSheetId(url) {
  if (!url) return null;
  const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : null;
}

function getSheetsClient() {
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  return google.sheets({ version: 'v4', auth });
}

async function fetchPlayerShelf(sheetsClient, sheetId, ownerName, forceRefresh = false) {
  const cached = sheetCache.get(sheetId);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.games;
  }

  const res = await sheetsClient.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: 'Shelf!A2:G200',
  });

  const rows = res.data.values || [];
  const games = rows
    .filter((row) => row[0] && row[1] && row[2] && row[5])
    .map((row, idx) => {
      const minPlayers = Number(row[1]);
      const maxPlayers = Number(row[2]);
      return {
        id: `${sheetId}-${idx}`,
        title: String(row[0]).trim(),
        owner: ownerName,
        minPlayers,
        maxPlayers,
        bestMin: row[3] ? Number(row[3]) : minPlayers,
        bestMax: row[4] ? Number(row[4]) : maxPlayers,
        playTime: Number(row[5]),
        notes: row[6] ? String(row[6]).trim() : '',
      };
    });

  sheetCache.set(sheetId, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    games,
  });

  return games;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const gameNightId = searchParams.get('gameNightId');
  const forceRefresh = searchParams.get('refresh') === 'true';

  if (!gameNightId) {
    return NextResponse.json({ error: 'Missing gameNightId' }, { status: 400 });
  }

  const { data: rsvps, error } = await supabaseAdmin
    .from('night_rsvps')
    .select(`
      player_id,
      players (
        id,
        display_name,
        google_sheet_url
      )
    `)
    .eq('game_night_id', gameNightId)
    .eq('is_attending', true);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const sheetsClient = getSheetsClient();
  const eligibleGames = [];
  const syncErrors = [];

  await Promise.all(
    (rsvps || []).map(async (row) => {
      const player = row.players;
      const sheetId = extractSheetId(player?.google_sheet_url);
      if (!sheetId) return;

      try {
        const playerGames = await fetchPlayerShelf(
          sheetsClient,
          sheetId,
          player.display_name,
          forceRefresh
        );
        eligibleGames.push(...playerGames);
      } catch (err) {
        syncErrors.push({
          player: player.display_name,
          reason: 'Could not read sheet. Check sharing permissions ("Anyone with link can view") or Shelf tab name.',
        });
      }
    })
  );

  return NextResponse.json({
    attendingCount: rsvps?.length || 0,
    eligibleGames,
    syncErrors,
  });
}
