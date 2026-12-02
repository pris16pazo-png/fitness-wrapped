// Generates a believable two-year workout history so the app can be tried without an account.

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoWorkouts() {
  const rand = rng(42);
  const between = (a, b) => a + rand() * (b - a);
  const out = [];
  const now = new Date();
  const start = new Date(now.getFullYear() - 1, 0, 1);

  for (let d = new Date(start); d <= now; d.setDate(d.getDate() + 1)) {
    const dow = d.getDay();
    const month = d.getMonth();
    const summer = month >= 4 && month <= 8;
    const vacation = month === 7 && d.getDate() > 10 && d.getDate() < 20; // a quiet stretch in August
    const resolution = month === 0 ? 0.15 : 0; // January enthusiasm
    if (vacation && rand() < 0.8) continue;

    const at = (h, m = 0) => { const x = new Date(d); x.setHours(h, m + Math.floor(rand() * 30)); return x; };
    const push = (w) => out.push(w);

    // Morning runs Tue/Thu, long run Saturday
    if ((dow === 2 || dow === 4) && rand() < 0.75 + resolution) {
      const km = between(5, 9);
      push({ type: 'Run', start: at(6, 15), durationSec: km * between(320, 360), distanceM: km * 1000, calories: km * 68, elevationM: between(20, 90), avgHr: between(145, 160) });
    }
    if (dow === 6 && rand() < 0.7) {
      const km = between(12, month >= 8 && month <= 9 ? 30 : 21);
      push({ type: 'Run', start: at(7, 30), durationSec: km * between(340, 380), distanceM: km * 1000, calories: km * 70, elevationM: between(60, 250), avgHr: between(140, 155) });
    }
    // Strength Mon/Wed evenings
    if ((dow === 1 || dow === 3) && rand() < 0.7 + resolution) {
      push({ type: 'WeightTraining', start: at(18, 0), durationSec: between(40, 70) * 60, distanceM: 0, calories: between(250, 400), elevationM: 0, avgHr: between(110, 130) });
    }
    // Sunday rides, more in summer
    if (dow === 0 && rand() < (summer ? 0.8 : 0.3)) {
      const km = between(30, summer ? 90 : 50);
      push({ type: 'Ride', start: at(9, 0), durationSec: km * between(110, 140), distanceM: km * 1000, calories: km * 28, elevationM: between(200, 1100), avgHr: between(130, 150) });
    }
    // Friday yoga
    if (dow === 5 && rand() < 0.45) {
      push({ type: 'Yoga', start: at(19, 0), durationSec: between(45, 75) * 60, distanceM: 0, calories: between(120, 200), elevationM: 0 });
    }
    // Occasional swims and hikes
    if (dow === 3 && summer && rand() < 0.35) {
      const m = between(1500, 2500);
      push({ type: 'Swim', start: at(7, 0), durationSec: (m / 100) * between(110, 130), distanceM: m, calories: m * 0.25, elevationM: 0 });
    }
    if (dow === 6 && summer && rand() < 0.2) {
      const km = between(8, 18);
      push({ type: 'Hike', start: at(10, 0), durationSec: km * between(700, 900), distanceM: km * 1000, calories: km * 55, elevationM: between(300, 1200) });
    }
  }
  return out;
}
