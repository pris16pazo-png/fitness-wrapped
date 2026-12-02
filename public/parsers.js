// Turns exports from different fitness platforms into one normalized shape:
// { type, start: Date, durationSec, distanceM, calories, elevationM, avgHr }

const TYPE_ALIASES = {
  run: 'Running', running: 'Running', virtualrun: 'Running', trailrun: 'Trail Running', treadmillrunning: 'Running',
  ride: 'Cycling', cycling: 'Cycling', virtualride: 'Cycling', ebikeride: 'Cycling', mountainbikeride: 'Cycling',
  gravelride: 'Cycling', indoorcycling: 'Cycling', roadbiking: 'Cycling', mountainbiking: 'Cycling',
  walk: 'Walking', walking: 'Walking', hike: 'Hiking', hiking: 'Hiking',
  swim: 'Swimming', swimming: 'Swimming', lapswimming: 'Swimming', openwaterswimming: 'Swimming',
  weighttraining: 'Strength', traditionalstrengthtraining: 'Strength', functionalstrengthtraining: 'Strength',
  strengthtraining: 'Strength', crossfit: 'Strength', crosstraining: 'Cross Training',
  yoga: 'Yoga', pilates: 'Pilates', highintensityintervaltraining: 'HIIT', hiit: 'HIIT',
  rowing: 'Rowing', rowingmachine: 'Rowing', indoorrowing: 'Rowing', elliptical: 'Elliptical',
  stairstepper: 'Stairs', stairclimbing: 'Stairs', stairs: 'Stairs',
  workout: 'Workout', other: 'Workout', mixedcardio: 'Cardio', cardio: 'Cardio',
  tennis: 'Tennis', soccer: 'Soccer', basketball: 'Basketball', golf: 'Golf',
  alpineski: 'Skiing', downhillskiing: 'Skiing', crosscountryskiing: 'Skiing', nordicski: 'Skiing', snowboard: 'Snowboarding',
  dance: 'Dance', boxing: 'Boxing', kickboxing: 'Boxing', rockclimbing: 'Climbing', climbing: 'Climbing',
};

export function normalizeType(raw) {
  if (!raw) return 'Workout';
  const stripped = String(raw).replace(/^HKWorkoutActivityType/, '').trim();
  const key = stripped.toLowerCase().replace(/[^a-z]/g, '');
  if (TYPE_ALIASES[key]) return TYPE_ALIASES[key];
  // "TableTennis" -> "Table Tennis", "open_water" -> "Open Water"
  return stripped
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ---------- CSV ----------

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const num = (v) => {
  if (v == null) return 0;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// "1:02:03" | "45:10" | "45:10.5" -> seconds
function hmsToSec(v) {
  if (!v) return 0;
  const parts = String(v).split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return num(v);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function parseDate(v, assumeUtc = false) {
  if (!v) return null;
  const s = String(v).trim();
  let d = new Date(s);
  if (isNaN(d)) d = new Date(s.replace(/(\d{4}),/, '$1')); // "Jan 2, 2024, 7:00 AM" -> "Jan 2, 2024 7:00 AM"
  if (isNaN(d)) return null;
  if (assumeUtc && !/Z|[+-]\d{2}:?\d{2}$|UTC|GMT/.test(s)) {
    d = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  }
  return d;
}

export function parseCsvWorkouts(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('That CSV looks empty.');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => {
    for (const n of names) {
      const i = header.indexOf(n.toLowerCase());
      if (i >= 0) return i; // first occurrence wins (Strava repeats some column names)
    }
    return -1;
  };
  const body = rows.slice(1);
  let mapRow;

  if (col('activity date') >= 0 && col('activity type') >= 0) {
    // Strava bulk export: activities.csv. Dates are UTC; first "Distance" is km.
    const [cDate, cType, cTime, cDist, cCal, cElev, cHr, cName] = [
      col('activity date'), col('activity type'), col('elapsed time'), col('distance'),
      col('calories'), col('elevation gain'), col('average heart rate'), col('activity name'),
    ];
    const cMoving = col('moving time');
    mapRow = (r) => ({
      start: parseDate(r[cDate], true),
      type: r[cType],
      durationSec: num(r[cMoving]) || num(r[cTime]),
      distanceM: num(r[cDist]) * 1000,
      calories: num(r[cCal]),
      elevationM: num(r[cElev]),
      avgHr: num(r[cHr]) || null,
      name: r[cName],
    });
  } else if (col('activity type') >= 0 && col('date') >= 0) {
    // Garmin Connect "Activities" CSV export
    const [cDate, cType, cTime, cDist, cCal, cElev, cHr, cTitle] = [
      col('date'), col('activity type'), col('time', 'total time', 'elapsed time'), col('distance'),
      col('calories'), col('total ascent'), col('avg hr'), col('title'),
    ];
    mapRow = (r) => ({
      start: parseDate(r[cDate]),
      type: r[cType],
      durationSec: hmsToSec(r[cTime]),
      distanceM: num(r[cDist]) * 1000,
      calories: num(r[cCal]),
      elevationM: num(r[cElev]),
      avgHr: num(r[cHr]) || null,
      name: r[cTitle],
    });
  } else {
    // Generic: date,type,duration_min,distance_km,calories
    const cDate = col('date', 'start', 'start_time', 'start time', 'datetime', 'timestamp');
    const cType = col('type', 'activity', 'activity_type', 'workout', 'sport');
    if (cDate < 0) throw new Error("Couldn't find a date column. Expected Strava, Garmin, or a CSV with date,type,duration_min,distance_km,calories.");
    const cMin = col('duration_min', 'minutes', 'duration (min)');
    const cDur = col('duration', 'duration_sec', 'time');
    const cKm = col('distance_km', 'km', 'distance (km)');
    const cMi = col('distance_mi', 'miles', 'distance (mi)');
    const cDist = col('distance', 'distance_m');
    const cCal = col('calories', 'kcal', 'energy');
    const cElev = col('elevation', 'elevation_m', 'ascent');
    const cHr = col('avg_hr', 'heart_rate', 'avg heart rate');
    mapRow = (r) => ({
      start: parseDate(r[cDate]),
      type: cType >= 0 ? r[cType] : 'Workout',
      durationSec: cMin >= 0 ? num(r[cMin]) * 60 : cDur >= 0 ? hmsToSec(r[cDur]) : 0,
      distanceM: cKm >= 0 ? num(r[cKm]) * 1000 : cMi >= 0 ? num(r[cMi]) * 1609.344 : cDist >= 0 ? num(r[cDist]) : 0,
      calories: cCal >= 0 ? num(r[cCal]) : 0,
      elevationM: cElev >= 0 ? num(r[cElev]) : 0,
      avgHr: cHr >= 0 ? num(r[cHr]) || null : null,
    });
  }

  return body.map(mapRow).filter((w) => w.start).map(finalize);
}

// ---------- Apple Health export.xml (streamed; these files can be gigabytes) ----------

const attrs = (tag) => {
  const out = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = m[2];
  return out;
};

const toMeters = (v, unit) => {
  const n = num(v);
  switch ((unit || '').toLowerCase()) {
    case 'km': return n * 1000;
    case 'mi': return n * 1609.344;
    case 'yd': return n * 0.9144;
    case 'ft': return n * 0.3048;
    case 'cm': return n / 100;
    default: return n; // m
  }
};

const toKcal = (v, unit) => ((unit || '').toLowerCase() === 'kj' ? num(v) / 4.184 : num(v));

// "2024-01-02 07:00:00 -0500" -> Date
function appleDate(s) {
  if (!s) return null;
  const m = s.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-])(\d{2})(\d{2})$/);
  const d = m ? new Date(`${m[1]}T${m[2]}${m[3]}${m[4]}:${m[5]}`) : new Date(s);
  return isNaN(d) ? null : d;
}

export function parseAppleWorkout(xml) {
  const open = xml.slice(0, xml.indexOf('>') + 1);
  const a = attrs(open);
  const start = appleDate(a.startDate);
  if (!start) return null;

  const unit = (a.durationUnit || 'min').toLowerCase();
  let durationSec = num(a.duration) * (unit === 'min' ? 60 : unit.startsWith('h') ? 3600 : 1);
  if (!durationSec && a.endDate) durationSec = (appleDate(a.endDate) - start) / 1000;

  let distanceM = toMeters(a.totalDistance, a.totalDistanceUnit);
  let calories = toKcal(a.totalEnergyBurned, a.totalEnergyBurnedUnit);
  let avgHr = null;

  // Newer iOS versions put totals in <WorkoutStatistics> children instead.
  for (const m of xml.matchAll(/<WorkoutStatistics\s[^>]*>/g)) {
    const s = attrs(m[0]);
    if (/Distance/.test(s.type) && !distanceM) distanceM += toMeters(s.sum, s.unit);
    else if (/ActiveEnergyBurned/.test(s.type) && !calories) calories = toKcal(s.sum, s.unit);
    else if (/HeartRate$/.test(s.type) && s.average) avgHr = num(s.average);
  }
  let elevationM = 0;
  const elev = xml.match(/key="HKElevationAscended" value="([\d.]+) ?(\w*)"/);
  if (elev) elevationM = elev[2] === 'cm' ? num(elev[1]) / 100 : num(elev[1]);

  return finalize({ type: a.workoutActivityType, start, durationSec, distanceM, calories, elevationM, avgHr });
}

export function createAppleHealthParser() {
  let buf = '';
  const out = [];
  function drain() {
    let pos = 0;
    for (;;) {
      const s = buf.indexOf('<Workout ', pos);
      if (s < 0) { pos = Math.max(pos, buf.length - 16); break; } // keep tail in case a tag was split
      const gt = buf.indexOf('>', s);
      if (gt < 0) { pos = s; break; }
      let end;
      if (buf[gt - 1] === '/') end = gt + 1;
      else {
        const e = buf.indexOf('</Workout>', gt);
        if (e < 0) { pos = s; break; }
        end = e + '</Workout>'.length;
      }
      const w = parseAppleWorkout(buf.slice(s, end));
      if (w) out.push(w);
      pos = end;
    }
    buf = buf.slice(pos);
  }
  return {
    push(chunk) { buf += chunk; drain(); },
    end() { drain(); return out; },
  };
}

// ---------- shared ----------

function finalize(w) {
  return {
    type: normalizeType(w.type),
    start: w.start instanceof Date ? w.start : new Date(w.start),
    durationSec: Math.max(0, Math.round(num(w.durationSec))),
    distanceM: Math.max(0, num(w.distanceM)),
    calories: Math.max(0, Math.round(num(w.calories))),
    elevationM: Math.max(0, num(w.elevationM)),
    avgHr: w.avgHr ? Math.round(w.avgHr) : null,
    name: w.name || '',
  };
}

export function normalizeWorkouts(list) {
  return list.map(finalize).filter((w) => !isNaN(w.start));
}

// Browser entry point: figure out the file type and parse it.
export async function parseFile(file, onProgress = () => {}) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.zip')) {
    throw new Error('Please unzip the export first, then upload export.xml (Apple Health) or activities.csv (Strava).');
  }
  if (name.endsWith('.json')) {
    const data = JSON.parse(await file.text());
    return normalizeWorkouts(Array.isArray(data) ? data : data.activities || data.workouts || []);
  }
  if (name.endsWith('.xml')) {
    const parser = createAppleHealthParser();
    const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
    let read = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(value);
      read += value.length;
      onProgress(Math.min(0.99, read / file.size));
    }
    return parser.end();
  }
  return parseCsvWorkouts(await file.text());
}
