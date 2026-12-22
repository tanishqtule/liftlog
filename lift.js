/*
 * liftlog core: workouts, records, progression suggestions, weekly volume, body-weight trend.
 * No DOM code, so it runs in Node tests too. Weights are in kg.
 */
(function (root) {
  "use strict";

  const MUSCLES = ["Chest", "Back", "Shoulders", "Quads", "Hamstrings", "Glutes", "Biceps", "Triceps", "Core", "Calves"];

  // A starting library; users add their own. increment = smallest jump you'd usually make.
  const DEFAULT_EXERCISES = [
    ["Bench press", "Chest", 2.5, 6, 10], ["Incline dumbbell press", "Chest", 2, 8, 12],
    ["Squat", "Quads", 2.5, 5, 8], ["Leg press", "Quads", 5, 10, 15],
    ["Deadlift", "Back", 5, 3, 6], ["Romanian deadlift", "Hamstrings", 2.5, 8, 12],
    ["Overhead press", "Shoulders", 2.5, 6, 10], ["Lateral raise", "Shoulders", 1, 12, 20],
    ["Barbell row", "Back", 2.5, 6, 10], ["Lat pulldown", "Back", 2.5, 8, 12],
    ["Pull-up", "Back", 2.5, 5, 10], ["Hip thrust", "Glutes", 5, 8, 12],
    ["Leg curl", "Hamstrings", 2.5, 10, 15], ["Calf raise", "Calves", 5, 10, 15],
    ["Biceps curl", "Biceps", 1, 8, 12], ["Triceps pushdown", "Triceps", 2.5, 10, 15],
    ["Plank (seconds)", "Core", 0, 30, 60],
  ].map(([name, muscle, increment, lo, hi], i) => ({ id: `e${i + 1}`, name, muscle, increment, repLo: lo, repHi: hi }));

  const SESSION_KINDS = { strength: "Weights", functional: "Functional training", badminton: "Badminton", other: "Other" };

  const ID = /^[a-z0-9]{1,40}$/i;
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const clampNum = (x, lo, hi) => (Number.isFinite(+x) ? Math.min(Math.max(+x, lo), hi) : lo);
  const round = (x, step) => (step > 0 ? Math.round(x / step) * step : x);
  const num = (x) => (Number.isFinite(+x) && +x >= 0 ? +x : 0);

  /**
   * Estimated one-rep max (Epley): weight × (1 + reps / 30).
   * Reasonable for sets of about 1–10 reps; past ~12 reps the estimate gets loose,
   * so it returns null rather than pretend.
   */
  function e1rm(weight, reps) {
    const w = num(weight);
    const r = Math.floor(num(reps));
    if (!w || !r) return null;
    if (r === 1) return w;
    if (r > 12) return null;
    return w * (1 + r / 30);
  }

  /** All sets of one exercise, with the date of their session, oldest first. */
  function history(sessions, exerciseId) {
    const out = [];
    for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
      for (const e of s.entries || []) {
        if (e.exerciseId !== exerciseId) continue;
        const sets = (e.sets || []).filter((x) => num(x.reps) > 0);
        if (sets.length) out.push({ date: s.date, sessionId: s.id, sets: sets.map((x) => ({ weight: num(x.weight), reps: Math.floor(num(x.reps)) })) });
      }
    }
    return out;
  }

  function bestOf(sets) {
    let topWeight = 0;
    let topE1rm = 0;
    let volume = 0;
    let topReps = 0;
    for (const s of sets) {
      topWeight = Math.max(topWeight, s.weight);
      topReps = Math.max(topReps, s.reps);
      volume += s.weight * s.reps;
      const est = e1rm(s.weight, s.reps);
      if (est) topE1rm = Math.max(topE1rm, est);
    }
    return { topWeight, topE1rm, volume, topReps };
  }

  /** Personal records per exercise, and which session set each one. */
  function records(sessions, exerciseId) {
    const rec = { weight: null, e1rm: null, volume: null, reps: null };
    for (const h of history(sessions, exerciseId)) {
      const b = bestOf(h.sets);
      const consider = (key, value) => {
        if (value > 0 && (!rec[key] || value > rec[key].value)) rec[key] = { value, date: h.date, sessionId: h.sessionId };
      };
      consider("weight", b.topWeight);
      consider("e1rm", b.topE1rm);
      consider("volume", b.volume);
      consider("reps", b.topReps);
    }
    return rec;
  }

  /** Records that a given session set (for the "New PR" badges). */
  function newRecordsIn(sessions, session) {
    const found = [];
    for (const e of session.entries || []) {
      const rec = records(sessions, e.exerciseId);
      for (const [key, r] of Object.entries(rec)) {
        if (r && r.sessionId === session.id && history(sessions, e.exerciseId).length > 1) found.push({ exerciseId: e.exerciseId, kind: key, value: r.value });
      }
    }
    return found;
  }

  /**
   * What to do next time, by double progression:
   *   1. Work within a rep range (e.g. 6–10) at a fixed weight.
   *   2. When every working set reaches the top of the range, add the smallest increment
   *      and start again at the bottom of the range.
   *   3. If the best estimated 1RM hasn't improved for 3 sessions in a row, suggest dropping
   *      about 10% for a session or two (a deload) before building back up.
   */
  function suggest(sessions, exercise) {
    const h = history(sessions, exercise.id);
    if (!h.length) return { action: "start", text: `Pick a weight you can lift for ${exercise.repLo}–${exercise.repHi} reps with good form.` };
    const last = h[h.length - 1];
    const working = last.sets;
    const weight = Math.max(...working.map((s) => s.weight));
    const atTop = working.filter((s) => s.weight === weight);
    const allTop = atTop.length > 0 && atTop.every((s) => s.reps >= exercise.repHi);
    const anyLow = atTop.some((s) => s.reps < exercise.repLo);

    const trend = h.slice(-4).map((x) => bestOf(x.sets).topE1rm);
    const stalled = trend.length === 4 && trend[3] > 0 && trend.slice(1).every((v) => v <= trend[0] + 1e-9);

    if (exercise.increment === 0) {
      // Timed or bodyweight-only: progress by adding reps/seconds.
      const best = Math.max(...working.map((s) => s.reps));
      return { action: "more", reps: best + (best >= 30 ? 5 : 1), text: `Beat ${best}: aim for ${best + (best >= 30 ? 5 : 1)}.` };
    }
    if (stalled) {
      const lighter = round(weight * 0.9, exercise.increment);
      return { action: "deload", weight: lighter, reps: exercise.repHi, text: `No progress for 3 sessions. Drop to ${fmtKg(lighter)} for ${exercise.repHi} reps, then build back up.` };
    }
    if (allTop) {
      const heavier = round(weight + exercise.increment, exercise.increment);
      return { action: "increase", weight: heavier, reps: exercise.repLo, text: `All sets hit ${exercise.repHi}. Go up to ${fmtKg(heavier)} and aim for ${exercise.repLo}+ reps.` };
    }
    if (anyLow) {
      return { action: "repeat", weight, reps: exercise.repLo, text: `Stay at ${fmtKg(weight)} until every set reaches ${exercise.repLo} reps.` };
    }
    const minReps = Math.min(...atTop.map((s) => s.reps));
    return { action: "reps", weight, reps: Math.min(minReps + 1, exercise.repHi), text: `Stay at ${fmtKg(weight)}; add a rep: aim for ${Math.min(minReps + 1, exercise.repHi)} on every set.` };
  }

  function fmtKg(x) {
    return `${Number.isInteger(x) ? x : x.toFixed(1)} kg`;
  }

  /** ISO week key, e.g. "2026-W45" (weeks start on Monday). */
  function isoWeek(dateStr) {
    const d = new Date(dateStr + "T00:00:00Z");
    const day = (d.getUTCDay() + 6) % 7; // Monday = 0
    d.setUTCDate(d.getUTCDate() - day + 3); // Thursday of this week decides the year
    const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    const week = 1 + Math.round(((d - firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
  }

  /** Working sets per muscle group in one ISO week (a common way to track training volume). */
  function weeklySets(sessions, exercises, weekKey) {
    const byId = Object.fromEntries(exercises.map((e) => [e.id, e]));
    const out = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
    for (const s of sessions) {
      if (isoWeek(s.date) !== weekKey) continue;
      for (const e of s.entries || []) {
        const ex = byId[e.exerciseId];
        if (!ex) continue;
        out[ex.muscle] = (out[ex.muscle] || 0) + (e.sets || []).filter((x) => num(x.reps) > 0).length;
      }
    }
    return out;
  }

  /** Sessions per kind in one ISO week, including badminton and functional training. */
  function weeklyActivity(sessions, weekKey) {
    const out = Object.fromEntries(Object.keys(SESSION_KINDS).map((k) => [k, { count: 0, minutes: 0 }]));
    for (const s of sessions) {
      if (isoWeek(s.date) !== weekKey) continue;
      const k = SESSION_KINDS[s.kind] ? s.kind : "other";
      out[k].count += 1;
      out[k].minutes += num(s.minutes);
    }
    return out;
  }

  /**
   * Body-weight trend: for each weigh-in, the average of all weigh-ins in the 7 days up to it.
   * Daily weight swings by a kilo or more with water and food; the average shows the direction.
   */
  function weightTrend(entries) {
    const sorted = [...entries].filter((e) => num(e.kg) > 0).sort((a, b) => a.date.localeCompare(b.date));
    const day = (s) => Date.parse(s + "T00:00:00Z") / 86400000;
    return sorted.map((e, i) => {
      const window = sorted.slice(0, i + 1).filter((x) => day(e.date) - day(x.date) < 7);
      return { date: e.date, kg: num(e.kg), avg: window.reduce((a, x) => a + num(x.kg), 0) / window.length };
    });
  }

  /** Change in the 7-day average per week, over (up to) the last `days` days.
   *  Returns {perWeek, spanDays}, or null without at least a week of data. */
  function weeklyRate(entries, days = 28) {
    const t = weightTrend(entries);
    if (t.length < 2) return null;
    const last = t[t.length - 1];
    const day = (s) => Date.parse(s + "T00:00:00Z") / 86400000;
    const first = day(t[0].date);
    // Start from an average that already covers a full week; earlier averages are built on
    // fewer weigh-ins and lag behind, which made the rate read too low.
    const start = t.find((x) => day(x.date) - first >= 6 && day(last.date) - day(x.date) <= days);
    if (!start) return null;
    const span = day(last.date) - day(start.date);
    if (span < 7) return null;
    return { perWeek: ((last.avg - start.avg) / span) * 7, spanDays: span };
  }

  /** Plates per side for a barbell weight (20 kg bar by default). */
  function plates(total, bar = 20, available = [25, 20, 15, 10, 5, 2.5, 1.25]) {
    let side = (num(total) - bar) / 2;
    if (side < 0) return null;
    const out = [];
    for (const p of available) {
      while (side >= p - 1e-9) {
        out.push(p);
        side -= p;
      }
    }
    return { perSide: out, leftover: Math.round(side * 2 * 100) / 100 };
  }

  /**
   * Check a backup or saved state and rebuild it from known fields only.
   * Everything here ends up in the page, so ids, dates and numbers are checked and
   * anything unexpected is dropped. Returns {data, errors}; data is null if unusable.
   */
  function sanitizeData(d) {
    if (!d || typeof d !== "object") return { data: null, errors: ["Not a liftlog backup."] };
    const errors = [];
    for (const [key, label] of [["exercises", "exercises"], ["sessions", "sessions"], ["bodyweight", "body-weight"]]) {
      if (!Array.isArray(d[key])) errors.push(`Missing ${label} list.`);
    }
    const badDate = (d.sessions || []).find((s) => !DATE.test(s && s.date));
    if (badDate) errors.push(`A session has a bad date: ${String(badDate && badDate.date).slice(0, 20)}`);
    if (errors.length) return { data: null, errors };

    const exercises = d.exercises.slice(0, 500)
      .filter((e) => e && ID.test(e.id) && typeof e.name === "string" && e.name.trim())
      .map((e) => ({
        id: e.id,
        name: e.name.trim().slice(0, 60),
        muscle: MUSCLES.includes(e.muscle) ? e.muscle : "Core",
        increment: clampNum(e.increment, 0, 50),
        repLo: Math.round(clampNum(e.repLo, 1, 300)),
        repHi: Math.round(clampNum(e.repHi, 1, 300)),
      }));
    const known = new Set(exercises.map((e) => e.id));
    const entries = (list, toSet) => (Array.isArray(list) ? list : [])
      .filter((en) => en && known.has(en.exerciseId))
      .map((en) => ({ exerciseId: en.exerciseId, sets: (Array.isArray(en.sets) ? en.sets : []).slice(0, 50).filter(Boolean).map(toSet) }));
    const kind = (k) => (typeof k === "string" && Object.hasOwn(SESSION_KINDS, k) ? k : "other");

    const sessions = d.sessions.slice(0, 20000).filter((s) => ID.test(s.id)).map((s) => ({
      id: s.id,
      date: s.date,
      kind: kind(s.kind),
      minutes: Math.round(clampNum(s.minutes, 0, 1440)),
      entries: entries(s.entries, (x) => ({ weight: clampNum(x.weight, 0, 1000), reps: Math.round(clampNum(x.reps, 0, 1000)) })),
    }));
    const bodyweight = d.bodyweight.slice(0, 20000)
      .filter((x) => x && DATE.test(x.date) && +x.kg > 20 && +x.kg < 400)
      .map((x) => ({ date: x.date, kg: +x.kg }));

    // The unfinished session keeps half-typed values as text, so only digits and one dot are allowed through.
    const typed = (v) => (/^\d{0,4}(\.\d{0,2})?$/.test(String(v ?? "")) ? String(v ?? "") : "");
    const dr = d.draft;
    const draft = dr && typeof dr === "object" && ID.test(dr.id) ? {
      id: dr.id,
      date: DATE.test(dr.date) ? dr.date : "",
      kind: kind(dr.kind),
      minutes: typed(dr.minutes),
      entries: entries(dr.entries, (x) => ({ weight: typed(x.weight), reps: typed(x.reps) })),
    } : null;

    return { data: { exercises, sessions, bodyweight, draft }, errors: [] };
  }

  const api = {
    MUSCLES, DEFAULT_EXERCISES, SESSION_KINDS, e1rm, history, bestOf, records, newRecordsIn, suggest,
    isoWeek, weeklySets, weeklyActivity, weightTrend, weeklyRate, plates, sanitizeData, fmtKg, round,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Lift = api;
})(typeof self !== "undefined" ? self : this);
