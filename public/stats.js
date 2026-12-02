// Crunches a year of workouts into the numbers the Wrapped story shows.

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Local calendar day as an integer (DST-safe) for streak math.
const dayNumber = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
// 1970-01-01 was a Thursday; +3 makes weeks start on Monday.
const weekNumber = (dayNum) => Math.floor((dayNum + 3) / 7);

function longestRun(sortedNums) {
  let best = 0, cur = 0, prev = null, bestEnd = null;
  for (const n of sortedNums) {
    cur = prev !== null && n === prev + 1 ? cur + 1 : 1;
    if (cur > best) { best = cur; bestEnd = n; }
    prev = n;
  }
  return { length: best, end: bestEnd };
}

function timeOfDay(hour) {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

export function yearsWithData(workouts) {
  return [...new Set(workouts.map((w) => w.start.getFullYear()))].sort((a, b) => b - a);
}

export function computeStats(workouts, year) {
  const ws = workouts.filter((w) => w.start.getFullYear() === year).sort((a, b) => a.start - b.start);
  if (!ws.length) return null;

  const sum = (f) => ws.reduce((s, w) => s + (f(w) || 0), 0);
  const totalSec = sum((w) => w.durationSec);
  const totalDistanceM = sum((w) => w.distanceM);
  const totalCalories = sum((w) => w.calories);
  const totalElevationM = sum((w) => w.elevationM);

  // By activity type
  const typeMap = new Map();
  for (const w of ws) {
    const t = typeMap.get(w.type) || { type: w.type, count: 0, sec: 0, distanceM: 0 };
    t.count++; t.sec += w.durationSec; t.distanceM += w.distanceM;
    typeMap.set(w.type, t);
  }
  const types = [...typeMap.values()].sort((a, b) => b.count - a.count || b.sec - a.sec);

  // By month / weekday / time of day
  const months = MONTHS.map((name) => ({ name, count: 0, sec: 0 }));
  const weekdays = WEEKDAYS.map((name) => ({ name, count: 0 }));
  const tod = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  const hours = new Array(24).fill(0);
  for (const w of ws) {
    const m = months[w.start.getMonth()]; m.count++; m.sec += w.durationSec;
    weekdays[w.start.getDay()].count++;
    tod[timeOfDay(w.start.getHours())]++;
    hours[w.start.getHours()]++;
  }
  const topMonthIdx = months.reduce((bi, m, i) => (m.count > months[bi].count || (m.count === months[bi].count && m.sec > months[bi].sec) ? i : bi), 0);
  const topWeekdayIdx = weekdays.reduce((bi, d, i) => (d.count > weekdays[bi].count ? i : bi), 0);
  const topTod = Object.entries(tod).sort((a, b) => b[1] - a[1])[0][0];
  const topHour = hours.reduce((bi, c, i) => (c > hours[bi] ? i : bi), 0);

  // Streaks
  const days = [...new Set(ws.map((w) => dayNumber(w.start)))].sort((a, b) => a - b);
  const dayStreak = longestRun(days);
  const weeks = [...new Set(days.map(weekNumber))].sort((a, b) => a - b);
  const weekStreak = longestRun(weeks);
  const streakEndDate = dayStreak.end !== null ? new Date(dayStreak.end * 86400000) : null; // UTC midnight
  const streakStartDate = streakEndDate ? new Date((dayStreak.end - dayStreak.length + 1) * 86400000) : null;

  // How many weeks of the year have elapsed (so a December 2nd Wrapped isn't penalized)
  const now = new Date();
  const yearEnd = year === now.getFullYear() ? now : new Date(year, 11, 31);
  const weeksElapsed = Math.max(1, weekNumber(dayNumber(yearEnd)) - weekNumber(dayNumber(new Date(year, 0, 1))) + 1);
  const consistency = Math.min(1, weeks.length / weeksElapsed);

  // Biggest efforts
  const longest = ws.reduce((b, w) => (w.durationSec > b.durationSec ? w : b), ws[0]);
  const farthest = ws.reduce((b, w) => (w.distanceM > b.distanceM ? w : b), ws[0]);

  const weekendCount = weekdays[0].count + weekdays[6].count;

  const stats = {
    year,
    count: ws.length,
    activeDays: days.length,
    totalSec,
    totalDistanceM,
    totalCalories,
    totalElevationM,
    types,
    topType: types[0],
    months,
    topMonth: months[topMonthIdx],
    weekdays,
    topWeekday: weekdays[topWeekdayIdx],
    tod,
    topTod,
    topHour,
    dayStreak: { length: dayStreak.length, start: streakStartDate, end: streakEndDate },
    weekStreak: weekStreak.length,
    activeWeeks: weeks.length,
    weeksElapsed,
    consistency,
    weekendShare: weekendCount / ws.length,
    longest,
    farthest: farthest.distanceM > 0 ? farthest : null,
    first: ws[0],
    avgSessionSec: totalSec / ws.length,
  };
  stats.personality = personality(stats);
  return stats;
}

function personality(s) {
  const share = (k) => s.tod[k] / s.count;
  const topShare = s.topType.count / s.count;
  const t = s.topType.type;

  if (s.consistency >= 0.85 && s.count >= 40)
    return { title: 'The Metronome', emoji: '⏱️', blurb: `You moved in ${s.activeWeeks} of ${s.weeksElapsed} weeks. Rain, shine, holidays — you just kept showing up.` };
  if (share('morning') >= 0.5)
    return { title: 'The Dawn Patrol', emoji: '🌅', blurb: `${Math.round(share('morning') * 100)}% of your workouts were done before 11am. Most people were still hitting snooze.` };
  if (share('night') >= 0.25)
    return { title: 'The Night Owl', emoji: '🦉', blurb: `${Math.round(share('night') * 100)}% of your sessions happened after 10pm. The gym after dark is your kingdom.` };
  if (s.weekendShare >= 0.5)
    return { title: 'The Weekend Warrior', emoji: '⚔️', blurb: `${Math.round(s.weekendShare * 100)}% of your workouts landed on Saturdays and Sundays. Weekdays are for recovery.` };
  if (s.types.length >= 5 && topShare < 0.5)
    return { title: 'The Explorer', emoji: '🧭', blurb: `${s.types.length} different kinds of workouts this year. You don't do routines — you do adventures.` };
  if (topShare >= 0.7)
    return { title: `The ${t} Devotee`, emoji: '🔥', blurb: `${Math.round(topShare * 100)}% of your workouts were ${t.toLowerCase()}. You found your thing and you committed.` };
  if (share('evening') >= 0.5)
    return { title: 'The After-Hours Athlete', emoji: '🌆', blurb: `Work ends, training begins. ${Math.round(share('evening') * 100)}% of your sessions happened in the evening.` };
  return { title: 'The All-Rounder', emoji: '⭐', blurb: `A bit of everything, any time of day. Balanced, adaptable, hard to pin down.` };
}
