// Fitness Wrapped server: serves the frontend and handles Strava OAuth.
// Zero dependencies — needs Node 18+ (for global fetch).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Minimal .env loader so `npm start` just works.
const envPath = fileURLToPath(new URL('./.env', import.meta.url));
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const PORT = Number(process.env.PORT) || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET } = process.env;
const STRAVA_ENABLED = Boolean(STRAVA_CLIENT_ID && STRAVA_CLIENT_SECRET);
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));

// In-memory sessions: sid -> { state, accessToken, refreshToken, expiresAt }.
// Fine for a prototype; swap for a real store before deploying.
const sessions = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function getSession(req, res) {
  const cookies = Object.fromEntries(
    (req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((p) => p[0])
  );
  let sid = cookies.fw_sid;
  if (!sid || !sessions.has(sid)) {
    sid = randomBytes(24).toString('hex');
    sessions.set(sid, {});
    res.setHeader('Set-Cookie', `fw_sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`);
  }
  return sessions.get(sid);
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function redirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}

async function stravaToken(params) {
  const r = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: STRAVA_CLIENT_ID, client_secret: STRAVA_CLIENT_SECRET, ...params }),
  });
  if (!r.ok) throw new Error(`Strava token exchange failed (${r.status})`);
  return r.json();
}

async function ensureFreshToken(session) {
  if (session.expiresAt && Date.now() / 1000 < session.expiresAt - 60) return;
  const t = await stravaToken({ grant_type: 'refresh_token', refresh_token: session.refreshToken });
  Object.assign(session, { accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: t.expires_at });
}

// Fetch every activity (optionally after a timestamp). Strava pages max out at 200.
async function fetchAllActivities(session, after) {
  const all = [];
  for (let page = 1; page <= 25; page++) {
    const url = new URL('https://www.strava.com/api/v3/athlete/activities');
    url.searchParams.set('per_page', '200');
    url.searchParams.set('page', String(page));
    if (after) url.searchParams.set('after', String(after));
    const r = await fetch(url, { headers: { Authorization: `Bearer ${session.accessToken}` } });
    if (r.status === 429) throw new Error('Strava rate limit hit — try again in 15 minutes.');
    if (!r.ok) throw new Error(`Strava API error (${r.status})`);
    const batch = await r.json();
    all.push(...batch);
    if (batch.length < 200) break;
  }
  return all.map((a) => ({
    type: a.sport_type || a.type,
    // start_date_local is local wall-clock time labelled as Z; strip the Z so the
    // browser treats it as local time (keeps "morning person" stats correct).
    start: (a.start_date_local || a.start_date).replace(/Z$/, ''),
    durationSec: a.moving_time || a.elapsed_time,
    distanceM: a.distance || 0,
    elevationM: a.total_elevation_gain || 0,
    calories: a.calories || (a.kilojoules ? Math.round(a.kilojoules) : 0), // kJ of work ≈ kcal burned
    avgHr: a.average_heartrate || null,
    name: a.name,
  }));
}

async function handle(req, res) {
  const url = new URL(req.url, BASE_URL);
  const path = url.pathname;

  if (path === '/api/config') {
    return sendJson(res, 200, { strava: STRAVA_ENABLED });
  }

  if (path === '/auth/strava') {
    if (!STRAVA_ENABLED) return sendJson(res, 400, { error: 'Strava is not configured on the server.' });
    const session = getSession(req, res);
    session.state = randomBytes(16).toString('hex');
    const auth = new URL('https://www.strava.com/oauth/authorize');
    auth.searchParams.set('client_id', STRAVA_CLIENT_ID);
    auth.searchParams.set('redirect_uri', `${BASE_URL}/auth/strava/callback`);
    auth.searchParams.set('response_type', 'code');
    auth.searchParams.set('approval_prompt', 'auto');
    auth.searchParams.set('scope', 'read,activity:read_all');
    auth.searchParams.set('state', session.state);
    return redirect(res, auth.toString());
  }

  if (path === '/auth/strava/callback') {
    const session = getSession(req, res);
    const code = url.searchParams.get('code');
    if (url.searchParams.get('error') || !code) return redirect(res, '/?error=strava_denied');
    if (!session.state || url.searchParams.get('state') !== session.state) return redirect(res, '/?error=strava_state');
    try {
      const t = await stravaToken({ grant_type: 'authorization_code', code });
      Object.assign(session, {
        state: null,
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        expiresAt: t.expires_at,
        athlete: t.athlete ? { firstname: t.athlete.firstname } : null,
      });
      return redirect(res, '/?source=strava');
    } catch (e) {
      console.error(e);
      return redirect(res, '/?error=strava_token');
    }
  }

  if (path === '/api/strava/activities') {
    const session = getSession(req, res);
    if (!session.refreshToken) return sendJson(res, 401, { error: 'Not connected to Strava.' });
    try {
      await ensureFreshToken(session);
      const after = Number(url.searchParams.get('after')) || undefined;
      const activities = await fetchAllActivities(session, after);
      return sendJson(res, 200, { athlete: session.athlete, activities });
    } catch (e) {
      console.error(e);
      return sendJson(res, 502, { error: e.message });
    }
  }

  if (path === '/auth/logout') {
    const session = getSession(req, res);
    for (const k of Object.keys(session)) delete session[k];
    return redirect(res, '/');
  }

  // Static files
  const rel = normalize(path === '/' ? '/index.html' : path).replace(/^(\.\.[/\\])+/, '');
  const filePath = join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'Forbidden' });
  try {
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}

http
  .createServer((req, res) => handle(req, res).catch((e) => { console.error(e); sendJson(res, 500, { error: 'Server error' }); }))
  .listen(PORT, () => {
    console.log(`Fitness Wrapped running at ${BASE_URL}`);
    console.log(STRAVA_ENABLED ? 'Strava connect: enabled' : 'Strava connect: disabled (set STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET in .env)');
  });
