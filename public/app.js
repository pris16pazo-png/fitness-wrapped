import { parseFile, normalizeWorkouts } from './parsers.js';
import { computeStats, yearsWithData, MONTHS } from './stats.js';
import { demoWorkouts } from './demo.js';

const $ = (s) => document.querySelector(s);
const state = { workouts: [], source: '', name: '', unit: 'km' };

const EMOJI = {
  Running: '🏃', 'Trail Running': '⛰️', Cycling: '🚴', Walking: '🚶', Hiking: '🥾', Swimming: '🏊',
  Strength: '🏋️', Yoga: '🧘', Pilates: '🤸', HIIT: '⚡', Rowing: '🚣', Elliptical: '🌀', Stairs: '🪜',
  Tennis: '🎾', Soccer: '⚽', Basketball: '🏀', Golf: '⛳', Skiing: '⛷️', Snowboarding: '🏂',
  Dance: '💃', Boxing: '🥊', Climbing: '🧗', Workout: '💪', Cardio: '❤️‍🔥', 'Cross Training': '🔁',
};
const emoji = (t) => EMOJI[t] || '💪';

// ---------- formatting ----------
const fmt = (n, d = 0) => Number(n).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
const dist = (m) => (state.unit === 'mi' ? m / 1609.344 : m / 1000);
const elev = (m) => (state.unit === 'mi' ? m * 3.28084 : m);
const elevUnit = () => (state.unit === 'mi' ? 'ft' : 'm');
const duration = (sec) => {
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m} min`;
};
const dateStr = (d) => d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const utcDateStr = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const hourStr = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- loading data ----------
function setStatus(msg, { error = false, progress = null } = {}) {
  const el = $('#status');
  el.hidden = !msg;
  el.className = 'status' + (error ? ' error' : '');
  el.innerHTML = escapeHtml(msg || '') + (progress !== null ? `<div class="progress"><i style="width:${Math.round(progress * 100)}%"></i></div>` : '');
}

function loaded(workouts, source, name = '') {
  if (!workouts.length) {
    setStatus("We couldn't find any workouts in that data. Check the export and try again.", { error: true });
    return;
  }
  Object.assign(state, { workouts, source, name });
  setStatus('');
  const years = yearsWithData(workouts);
  $('#year-select').innerHTML = years.map((y) => `<option value="${y}">${y} · ${workouts.filter((w) => w.start.getFullYear() === y).length} workouts</option>`).join('');
  const span = years.length > 1 ? `${years[years.length - 1]}–${years[0]}` : years[0];
  $('#ready-summary').innerHTML = `Loaded <strong>${fmt(workouts.length)} workouts</strong> from ${escapeHtml(source)} (${span}). Pick a year and press play.`;
  $('#ready').hidden = false;
  $('#ready').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function loadStrava() {
  setStatus('Fetching your Strava activities… (this can take a moment for big histories)', { progress: 0.3 });
  try {
    const r = await fetch('/api/strava/activities');
    const body = await r.json();
    if (!r.ok) throw new Error(body.error || 'Strava request failed');
    loaded(normalizeWorkouts(body.activities), 'Strava', body.athlete?.firstname || '');
  } catch (e) {
    setStatus(e.message, { error: true });
  }
}

async function init() {
  state.unit = (navigator.language || '').toLowerCase() === 'en-us' ? 'mi' : 'km';
  $('#unit-select').value = state.unit;
  $('#unit-select').onchange = (e) => (state.unit = e.target.value);

  let stravaEnabled = false;
  try { stravaEnabled = (await (await fetch('/api/config')).json()).strava; } catch {}
  if (!stravaEnabled) {
    $('#connect-strava').disabled = true;
    $('#strava-hint').textContent = 'Not configured on this server — upload your Strava export instead';
  }
  $('#connect-strava').onclick = () => (location.href = '/auth/strava');

  $('#try-demo').onclick = () => loaded(normalizeWorkouts(demoWorkouts()), 'a demo account', 'Alex');

  $('#file-input').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setStatus(`Reading ${file.name}…`, { progress: 0 });
    try {
      const workouts = await parseFile(file, (p) => setStatus(`Reading ${file.name}… ${Math.round(p * 100)}%`, { progress: p }));
      loaded(workouts, file.name);
    } catch (err) {
      console.error(err);
      setStatus(err.message || 'Could not read that file.', { error: true });
    }
  };

  $('#play').onclick = () => {
    const stats = computeStats(state.workouts, Number($('#year-select').value));
    if (stats) playStory(buildSlides(stats));
  };

  const params = new URLSearchParams(location.search);
  if (params.get('source') === 'strava') loadStrava();
  const err = params.get('error');
  if (err) setStatus(err === 'strava_denied' ? 'Strava access was cancelled.' : 'Something went wrong connecting to Strava. Please try again.', { error: true });
  if (params.size) history.replaceState(null, '', '/');
}

// ---------- slides ----------
const count = (n, d = 0) => `<span data-count="${n}" data-decimals="${d}">0</span>`;

function buildSlides(s) {
  const slides = [];
  const add = (theme, html, extra = {}) => slides.push({ theme, html, ...extra });
  const hours = s.totalSec / 3600;
  const d = dist(s.totalDistanceM);
  const u = state.unit;

  add('t1', `
    <p class="kicker">${state.name ? escapeHtml(state.name) + ', this' : 'This'} is your</p>
    <h1 class="big">${s.year}<br>in motion</h1>
    <p class="sub">Every rep, every mile, every early alarm. Let's look back.</p>`);

  add('t2', `
    <p class="kicker">You showed up</p>
    <h1 class="big">${count(s.count)}</h1>
    <p class="mid">times.</p>
    <p class="sub">That's ${fmt(s.activeDays)} active days — about ${fmt(s.count / s.weeksElapsed, 1)} workouts a week.</p>`);

  const movies = Math.round(hours / 2);
  add('t3', `
    <p class="kicker">Total time moving</p>
    <h1 class="big">${count(hours, hours < 100 ? 1 : 0)}<span class="unit">hrs</span></h1>
    <p class="sub">That's ${hours >= 48 ? `${fmt(hours / 24, 1)} full days` : `${fmt(hours * 60)} minutes`}, or about <strong>${fmt(movies)} movies</strong> you didn't watch. Worth it.</p>
    <p class="sub">Average session: ${duration(s.avgSessionSec)}.</p>`);

  if (s.totalDistanceM > 1000) {
    const marathons = s.totalDistanceM / 42195;
    const elevLine = s.totalElevationM > 300
      ? `<p class="sub">Plus ${fmt(elev(s.totalElevationM))} ${elevUnit()} of climbing — ${s.totalElevationM > 8849 ? `that's Everest ×${fmt(s.totalElevationM / 8849, 1)}` : `${fmt((s.totalElevationM / 8849) * 100)}% of an Everest`}.</p>`
      : '';
    add('t4', `
      <p class="kicker">You covered</p>
      <h1 class="big">${count(d)}<span class="unit">${u}</span></h1>
      <p class="sub">The same as <strong>${fmt(marathons, marathons < 10 ? 1 : 0)} marathons</strong> back to back.</p>
      ${elevLine}`);
  }

  const top5 = s.types.slice(0, 5);
  add('t6', `
    <p class="kicker">Your #1 activity</p>
    <p class="emoji">${emoji(s.topType.type)}</p>
    <h1 class="mid">${escapeHtml(s.topType.type)}</h1>
    <p class="sub">${fmt(s.topType.count)} sessions · ${duration(s.topType.sec)}${s.topType.distanceM > 1000 ? ` · ${fmt(dist(s.topType.distanceM))} ${u}` : ''}</p>
    <ol class="list">${top5.map((t, i) => `
      <li><span class="rank">${i + 1}</span><span>${emoji(t.type)} ${escapeHtml(t.type)}</span><span>${fmt(t.count)}</span>
      <span class="meter"><i style="--w:${(t.count / top5[0].count) * 100}%"></i></span></li>`).join('')}
    </ol>`);

  const maxMonth = Math.max(...s.months.map((m) => m.count));
  add('t5', `
    <p class="kicker">Your biggest month</p>
    <h1 class="mid">${s.topMonth.name}</h1>
    <p class="sub">${fmt(s.topMonth.count)} workouts and ${duration(s.topMonth.sec)} of effort. You were unstoppable.</p>
    <div class="months">${s.months.map((m) => `
      <div><b class="${m === s.topMonth ? 'top' : ''}" style="--h:${maxMonth ? Math.max(3, (m.count / maxMonth) * 100) : 0}%"></b><span>${m.name[0]}</span></div>`).join('')}
    </div>`);

  const todLabel = { morning: 'morning', afternoon: 'afternoon', evening: 'evening', night: 'late-night' }[s.topTod];
  add('t8', `
    <p class="kicker">Your rhythm</p>
    <h1 class="mid">You're a ${s.topWeekday.name} ${todLabel} person.</h1>
    <p class="sub">${s.topWeekday.name} was your go-to day (${fmt(s.topWeekday.count)} workouts), and ${hourStr(s.topHour)} was your most common start time.</p>
    <div class="chips">
      <span class="chip">🌅 ${s.tod.morning} mornings</span>
      <span class="chip">☀️ ${s.tod.afternoon} afternoons</span>
      <span class="chip">🌆 ${s.tod.evening} evenings</span>
      <span class="chip">🌙 ${s.tod.night} nights</span>
    </div>`);

  add('t7', `
    <p class="kicker">Longest streak</p>
    <h1 class="big">${count(s.dayStreak.length)}<span class="unit">day${s.dayStreak.length === 1 ? '' : 's'}</span></h1>
    <p class="sub" style="color:#fff">${s.dayStreak.length > 1 ? `In a row, from ${utcDateStr(s.dayStreak.start)} to ${utcDateStr(s.dayStreak.end)}.` : 'Rest days count too. 😌'}</p>
    <p class="sub" style="color:#fff">And you trained <strong>${s.weekStreak} weeks</strong> straight without a week off. You were active in ${s.activeWeeks} of ${s.weeksElapsed} weeks overall.</p>`);

  const L = s.longest;
  const F = s.farthest;
  add('t3', `
    <p class="kicker">Your biggest effort</p>
    <p class="emoji">${emoji(L.type)}</p>
    <h1 class="mid">${duration(L.durationSec)} of ${escapeHtml(L.type.toLowerCase())}</h1>
    <p class="sub">On ${dateStr(L.start)}${L.name ? ` — “${escapeHtml(L.name)}”` : ''}${L.distanceM > 1000 ? `, covering ${fmt(dist(L.distanceM), 1)} ${u}` : ''}.</p>
    ${F && F !== L ? `<p class="sub">Your farthest: ${fmt(dist(F.distanceM), 1)} ${u} of ${escapeHtml(F.type.toLowerCase())} on ${dateStr(F.start)}.</p>` : ''}`);

  if (s.totalCalories > 1000) {
    add('t5', `
      <p class="kicker">Fuel burned</p>
      <h1 class="big">${count(s.totalCalories)}</h1>
      <p class="mid">calories</p>
      <p class="sub">That's roughly <strong>${fmt(s.totalCalories / 285)} slices of pizza</strong> 🍕 or ${fmt(s.totalCalories / 140)} donuts 🍩. Treat yourself.</p>`);
  }

  add('t6', `
    <p class="kicker">Your fitness personality</p>
    <p class="emoji">${s.personality.emoji}</p>
    <h1 class="mid">${escapeHtml(s.personality.title)}</h1>
    <p class="sub">${escapeHtml(s.personality.blurb)}</p>`);

  add('t9', `
    <div class="summary-card">
      <p class="kicker">My ${s.year} Fitness Wrapped</p>
      <h2 class="mid" style="font-size:34px;margin:6px 0 14px">${s.personality.emoji} ${escapeHtml(s.personality.title)}</h2>
      <div class="summary-grid">
        <div><small>Workouts</small><strong>${fmt(s.count)}</strong></div>
        <div><small>Hours</small><strong>${fmt(hours)}</strong></div>
        ${s.totalDistanceM > 1000 ? `<div><small>Distance</small><strong>${fmt(d)} ${u}</strong></div>` : `<div><small>Active days</small><strong>${fmt(s.activeDays)}</strong></div>`}
        <div><small>Top activity</small><strong>${emoji(s.topType.type)} ${escapeHtml(s.topType.type)}</strong></div>
        <div><small>Best month</small><strong>${s.topMonth.name}</strong></div>
        <div><small>Longest streak</small><strong>${s.dayStreak.length} days</strong></div>
      </div>
      <div class="actions">
        <button class="primary" data-action="share">Share image</button>
        <button data-action="replay">Replay</button>
        <button data-action="close">Done</button>
      </div>
    </div>`, { final: true, stats: s });

  return slides;
}

function animateCounts(root) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count), dec = Number(el.dataset.decimals);
    const t0 = performance.now(), dur = 1400;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      el.textContent = fmt(target * (1 - Math.pow(1 - p, 3)), dec);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ---------- story player ----------
function playStory(slides) {
  const DURATION = 6500;
  const root = $('#story');
  root.hidden = false;
  document.body.style.overflow = 'hidden';
  root.innerHTML = `
    <div class="frame">
      <div class="bars">${slides.map(() => '<div class="bar"><i></i></div>').join('')}</div>
      <button class="close" aria-label="Close">✕</button>
      <div class="stage"></div>
    </div>`;
  const frame = root.querySelector('.frame');
  const stage = root.querySelector('.stage');
  const bars = [...root.querySelectorAll('.bar i')];
  let i = 0, elapsed = 0, last = performance.now(), paused = false, raf, holdTimer, held = false;

  function show(n) {
    i = Math.max(0, Math.min(slides.length - 1, n));
    elapsed = 0;
    const sl = slides[i];
    stage.innerHTML = `<section class="slide ${sl.theme}">${sl.html}</section>`;
    bars.forEach((b, k) => (b.style.width = k < i ? '100%' : '0%'));
    animateCounts(stage);
  }

  function tick(now) {
    if (!paused) elapsed += now - last;
    last = now;
    const final = slides[i].final;
    bars[i].style.width = final ? '100%' : `${Math.min(100, (elapsed / DURATION) * 100)}%`;
    if (!final && elapsed >= DURATION) show(i + 1);
    raf = requestAnimationFrame(tick);
  }

  function close() {
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    root.hidden = true;
    root.innerHTML = '';
    document.body.style.overflow = '';
  }

  function onKey(e) {
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); show(i + 1); }
    else if (e.key === 'ArrowLeft') show(i - 1);
    else if (e.key === 'Escape') close();
  }

  // Tap left/right to navigate, press-and-hold to pause (like Instagram stories).
  frame.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    held = false;
    holdTimer = setTimeout(() => { held = true; paused = true; }, 220);
  });
  frame.addEventListener('pointerup', (e) => {
    clearTimeout(holdTimer);
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'share') return shareCard(slides[i].stats);
    if (action === 'replay') return show(0);
    if (action === 'close' || e.target.closest('.close')) return close();
    if (e.target.closest('button')) return;
    if (held) { paused = false; return; }
    const rect = frame.getBoundingClientRect();
    show(e.clientX - rect.left < rect.width * 0.3 ? i - 1 : i + 1);
  });
  frame.addEventListener('pointercancel', () => { clearTimeout(holdTimer); paused = false; });

  document.addEventListener('keydown', onKey);
  show(0);
  raf = requestAnimationFrame(tick);
}

// ---------- shareable image ----------
function drawCard(s) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#7a5cff'); bg.addColorStop(0.45, '#ff4dd8'); bg.addColorStop(1, '#ffb23d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  const font = (w, px) => `${w} ${px}px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.beginPath(); g.roundRect(70, 170, W - 140, H - 340, 56); g.fill();

  g.fillStyle = '#0b0b12';
  g.font = font(800, 40); g.fillText(`MY ${s.year} FITNESS WRAPPED`, 140, 290);
  g.font = font(900, 84); g.fillText(`${s.personality.emoji} ${s.personality.title}`.slice(0, 26), 140, 410);

  const d = dist(s.totalDistanceM);
  const items = [
    ['Workouts', fmt(s.count)],
    ['Hours', fmt(s.totalSec / 3600)],
    s.totalDistanceM > 1000 ? ['Distance', `${fmt(d)} ${state.unit}`] : ['Active days', fmt(s.activeDays)],
    ['Longest streak', `${s.dayStreak.length} days`],
    ['Best month', s.topMonth.name],
    ['Favorite day', s.topWeekday.name],
  ];
  items.forEach(([label, value], k) => {
    const x = 140 + (k % 2) * 420, y = 560 + Math.floor(k / 2) * 230;
    g.font = font(800, 30); g.globalAlpha = 0.6; g.fillText(label.toUpperCase(), x, y); g.globalAlpha = 1;
    g.font = font(900, 72); g.fillText(value, x, y + 85);
  });

  g.font = font(800, 30); g.globalAlpha = 0.6; g.fillText('TOP ACTIVITIES', 140, 1300); g.globalAlpha = 1;
  s.types.slice(0, 3).forEach((t, k) => {
    g.font = font(900, 58);
    g.fillText(`${k + 1}. ${emoji(t.type)} ${t.type}`, 140, 1390 + k * 90);
    g.font = font(700, 40); g.textAlign = 'right';
    g.fillText(`${fmt(t.count)}×`, W - 140, 1390 + k * 90);
    g.textAlign = 'left';
  });

  g.font = font(700, 32); g.fillStyle = 'rgba(255,255,255,0.95)'; g.textAlign = 'center';
  g.fillText('fitness wrapped', W / 2, H - 90);
  return c;
}

async function shareCard(s) {
  const canvas = drawCard(s);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], `fitness-wrapped-${s.year}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: `My ${s.year} Fitness Wrapped` }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

init();
