const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../lift.js");

const bench = { id: "b", name: "Bench", muscle: "Chest", increment: 2.5, repLo: 6, repHi: 10 };
const sess = (id, date, exerciseId, sets, kind = "strength") => ({ id, date, kind, entries: [{ exerciseId, sets: sets.map(([weight, reps]) => ({ weight, reps })) }] });

test("Epley e1RM: 100 kg × 5 = 116.7 kg; singles are exact; long sets aren't estimated", () => {
  assert.ok(Math.abs(L.e1rm(100, 5) - 116.667) < 0.01);
  assert.equal(L.e1rm(140, 1), 140);
  assert.equal(L.e1rm(40, 20), null);
  assert.equal(L.e1rm(0, 5), null);
});

test("history ignores sets with no reps and sorts by date", () => {
  const h = L.history([sess("2", "2026-11-05", "b", [[60, 8]]), sess("1", "2026-11-01", "b", [[60, 6], [60, 0]])], "b");
  assert.deepEqual(h.map((x) => x.date), ["2026-11-01", "2026-11-05"]);
  assert.equal(h[0].sets.length, 1);
});

test("double progression: all sets at the top of the range → add the increment", () => {
  const s = L.suggest([sess("1", "2026-11-01", "b", [[60, 10], [60, 10], [60, 10]])], bench);
  assert.equal(s.action, "increase");
  assert.equal(s.weight, 62.5);
  assert.equal(s.reps, 6);
});

test("double progression: in the range → same weight, one more rep", () => {
  const s = L.suggest([sess("1", "2026-11-01", "b", [[60, 9], [60, 8], [60, 7]])], bench);
  assert.equal(s.action, "reps");
  assert.equal(s.weight, 60);
  assert.equal(s.reps, 8);
});

test("double progression: below the range → repeat the weight", () => {
  const s = L.suggest([sess("1", "2026-11-01", "b", [[60, 6], [60, 5]])], bench);
  assert.equal(s.action, "repeat");
});

test("lighter warm-up sets don't count against progression", () => {
  const s = L.suggest([sess("1", "2026-11-01", "b", [[40, 5], [60, 10], [60, 10]])], bench);
  assert.equal(s.action, "increase");
});

test("stall for 3 sessions → deload ~10%, rounded to the increment", () => {
  const sessions = ["01", "04", "07", "10"].map((d, i) => sess(String(i), `2026-11-${d}`, "b", [[80, 6], [80, 6]]));
  const s = L.suggest(sessions, bench);
  assert.equal(s.action, "deload");
  assert.equal(s.weight, 72.5); // 72 → nearest 2.5
});

test("first time doing an exercise", () => {
  assert.equal(L.suggest([], bench).action, "start");
});

test("timed/bodyweight exercises progress by reps or seconds", () => {
  const plank = { id: "p", name: "Plank", muscle: "Core", increment: 0, repLo: 30, repHi: 60 };
  const s = L.suggest([sess("1", "2026-11-01", "p", [[0, 45]])], plank);
  assert.equal(s.reps, 50);
});

test("records and which session set them", () => {
  const sessions = [sess("1", "2026-11-01", "b", [[60, 10]]), sess("2", "2026-11-04", "b", [[70, 5]])];
  const r = L.records(sessions, "b");
  assert.equal(r.weight.value, 70);
  assert.equal(r.weight.sessionId, "2");
  assert.equal(r.e1rm.sessionId, "2"); // 70×5 → 81.7 beats 60×10 → 80
  assert.equal(r.volume.sessionId, "1"); // 600 vs 350
  const prs = L.newRecordsIn(sessions, sessions[1]);
  assert.deepEqual(prs.map((p) => p.kind).sort(), ["e1rm", "weight"]);
});

test("first-ever session doesn't count as a PR", () => {
  const sessions = [sess("1", "2026-11-01", "b", [[60, 10]])];
  assert.deepEqual(L.newRecordsIn(sessions, sessions[0]), []);
});

test("ISO weeks start on Monday and handle the year boundary", () => {
  assert.equal(L.isoWeek("2026-11-02"), "2026-W45"); // a Monday
  assert.equal(L.isoWeek("2026-11-08"), "2026-W45"); // the Sunday after
  assert.equal(L.isoWeek("2026-11-09"), "2026-W46");
  assert.equal(L.isoWeek("2027-01-01"), "2026-W53"); // Friday 1 Jan 2027 belongs to 2026's last week
  assert.equal(L.isoWeek("2027-01-04"), "2027-W01");
});

test("weekly sets per muscle and weekly activity", () => {
  const ex = [bench, { id: "s", name: "Squat", muscle: "Quads", increment: 2.5, repLo: 5, repHi: 8 }];
  const sessions = [
    { id: "1", date: "2026-11-02", kind: "strength", minutes: 90, entries: [{ exerciseId: "b", sets: [{ weight: 60, reps: 8 }, { weight: 60, reps: 8 }] }, { exerciseId: "s", sets: [{ weight: 80, reps: 5 }] }] },
    { id: "2", date: "2026-11-03", kind: "badminton", minutes: 60, entries: [] },
    { id: "3", date: "2026-11-10", kind: "strength", entries: [{ exerciseId: "b", sets: [{ weight: 60, reps: 8 }] }] },
  ];
  const v = L.weeklySets(sessions, ex, "2026-W45");
  assert.equal(v.Chest, 2);
  assert.equal(v.Quads, 1);
  const a = L.weeklyActivity(sessions, "2026-W45");
  assert.deepEqual(a.badminton, { count: 1, minutes: 60 });
  assert.equal(a.strength.count, 1);
});

test("body-weight 7-day average smooths daily swings", () => {
  const t = L.weightTrend([{ date: "2026-11-01", kg: 89 }, { date: "2026-11-02", kg: 90 }, { date: "2026-11-03", kg: 88 }, { date: "2026-11-09", kg: 87 }]);
  assert.equal(t[2].avg, 89); // (89 + 90 + 88) / 3
  assert.equal(t[3].avg, 87.5); // the 9th's 7-day window is the 3rd to the 9th: (88 + 87) / 2
});

test("weekly rate needs at least a week of data", () => {
  assert.equal(L.weeklyRate([{ date: "2026-11-01", kg: 89 }, { date: "2026-11-03", kg: 88.8 }]), null);
  const entries = [];
  for (let d = 0; d < 21; d++) entries.push({ date: `2026-11-${String(d + 1).padStart(2, "0")}`, kg: 90 - d * 0.1 });
  const r = L.weeklyRate(entries);
  assert.ok(Math.abs(r.perWeek - -0.7) < 0.01); // 0.1 kg a day = 0.7 kg a week
  assert.equal(r.spanDays, 14); // measured from day 7 (first full-week average) to day 21
});

test("plates per side on a 20 kg bar", () => {
  assert.deepEqual(L.plates(100).perSide, [25, 15]);
  assert.deepEqual(L.plates(62.5).perSide, [20, 1.25]);
  assert.equal(L.plates(61).leftover, 1); // can't make 0.5 kg per side
  assert.equal(L.plates(15), null);
});

test("backup validation", () => {
  assert.deepEqual(L.sanitizeData({ exercises: [], sessions: [], bodyweight: [] }).errors, []);
  assert.ok(L.sanitizeData({ sessions: [{ date: "yesterday" }] }).errors.length >= 2);
  assert.deepEqual(L.sanitizeData(null).errors, ["Not a liftlog backup."]);
});

test("sanitizeData drops anything that could inject HTML", () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const { data } = L.sanitizeData({
    exercises: [{ id: "e1", name: "Bench <b>", muscle: evil, increment: evil }, { id: evil, name: "x" }],
    sessions: [{ id: "s1", date: "2026-11-01", kind: "constructor", minutes: evil,
      entries: [{ exerciseId: "e1", sets: [{ weight: evil, reps: 5 }] }, { exerciseId: evil, sets: [] }] }],
    bodyweight: [{ date: evil, kg: 80 }, { date: "2026-11-01", kg: "80.5" }],
    draft: { id: "d1", date: evil, kind: "strength", minutes: "4", entries: [{ exerciseId: "e1", sets: [{ weight: "62.", reps: evil }] }] },
  });
  assert.deepEqual(data.exercises.map((e) => e.id), ["e1"]);
  assert.equal(data.exercises[0].muscle, "Core");
  assert.equal(data.sessions[0].kind, "other");
  assert.equal(data.sessions[0].minutes, 0);
  assert.deepEqual(data.sessions[0].entries, [{ exerciseId: "e1", sets: [{ weight: 0, reps: 5 }] }]);
  assert.deepEqual(data.bodyweight, [{ date: "2026-11-01", kg: 80.5 }]);
  assert.deepEqual(data.draft.entries[0].sets, [{ weight: "62.", reps: "" }]);
  assert.equal(data.draft.date, "");
});
