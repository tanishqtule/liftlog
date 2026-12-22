(function () {
  "use strict";
  // Bar widths are set through the DOM rather than inline style attributes, so the
  // page's Content-Security-Policy can forbid inline styles.
  const applyWidths = (root) => { for (const el of root.querySelectorAll("[data-w]")) el.style.width = el.dataset.w + "%"; };
  const L = window.Lift;
  const STORE = "liftlog:v1";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); // local date
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  let data = load();

  function fresh() {
    return { exercises: L.DEFAULT_EXERCISES.map((e) => ({ ...e })), sessions: [], bodyweight: [], draft: null };
  }
  function load() {
    try {
      const { data: d } = L.sanitizeData(JSON.parse(localStorage.getItem(STORE)));
      if (d) return d;
    } catch { /* fall through */ }
    return fresh();
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(data)); } catch { /* storage unavailable */ }
  }
  const exById = (id) => data.exercises.find((e) => e.id === id);

  function newDraft() {
    return { id: uid(), date: today(), kind: "strength", minutes: "", entries: [] };
  }

  // ---------- tabs ----------
  document.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    for (const btn of document.querySelectorAll(".tabs button")) btn.removeAttribute("aria-current");
    b.setAttribute("aria-current", "page");
    for (const t of document.querySelectorAll(".tab")) t.hidden = t.id !== "tab-" + b.dataset.tab;
    render();
    window.scrollTo(0, 0);
  });

  // ---------- today ----------
  for (const [k, v] of Object.entries(L.SESSION_KINDS)) $("s-kind").add(new Option(v, k));

  function fillPickers() {
    const opts = [...data.exercises].sort((a, b) => a.name.localeCompare(b.name)).map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("");
    $("pick").innerHTML = opts;
    const cur = $("p-ex").value;
    $("p-ex").innerHTML = opts;
    if (cur) $("p-ex").value = cur;
  }

  function renderToday() {
    if (!data.draft) data.draft = newDraft();
    const d = data.draft;
    $("s-date").value = d.date;
    $("s-kind").value = d.kind;
    $("s-min").value = d.minutes;
    const others = data.sessions.filter((s) => s.id !== d.id);
    $("entries").innerHTML = d.entries.map((en, i) => {
      const ex = exById(en.exerciseId);
      if (!ex) return "";
      const sug = L.suggest(others, ex);
      const h = L.history(others, ex.id);
      const last = h.length ? h[h.length - 1] : null;
      const lastText = last ? `Last time (${last.date}): ${last.sets.map((s) => ex.increment ? `${s.weight}×${s.reps}` : `${s.reps}`).join(", ")}` : "";
      return `<article class="entry" data-i="${i}">
        <div class="entry-top"><h3>${esc(ex.name)}</h3><button type="button" class="remove" data-act="remove">Remove</button></div>
        <p class="hint">${esc(sug.text)}</p>
        ${lastText ? `<p class="hint last">${esc(lastText)}</p>` : ""}
        <div class="set-labels"><span>Set</span><span>${ex.increment ? "kg" : "—"}</span><span>${ex.increment ? "Reps" : "Reps / sec"}</span><span></span></div>
        <div class="sets">${en.sets.map((s, j) => `
          <div class="set" data-j="${j}"><span class="n">${j + 1}</span>
          <input class="w" inputmode="decimal" value="${esc(s.weight)}" aria-label="Set ${j + 1} weight" ${ex.increment ? "" : "disabled"}>
          <input class="r" inputmode="numeric" value="${esc(s.reps)}" aria-label="Set ${j + 1} reps">
          <button type="button" class="x" data-act="del-set" aria-label="Delete set ${j + 1}">×</button></div>`).join("")}</div>
        <button type="button" class="add-set" data-act="add-set">Add set</button>
      </article>`;
    }).join("") || '<p class="empty">Add the first exercise of today\'s session.</p>';
  }

  function addExercise(id) {
    const ex = exById(id);
    const sug = L.suggest(data.sessions, ex);
    const weight = sug.weight ?? "";
    const reps = sug.reps ?? "";
    data.draft.entries.push({ exerciseId: id, sets: [{ weight, reps }] });
    save();
    renderToday();
  }

  $("add-ex").addEventListener("click", () => addExercise($("pick").value));
  $("entries").addEventListener("input", (e) => {
    const art = e.target.closest(".entry");
    const row = e.target.closest(".set");
    if (!art || !row) return;
    const set = data.draft.entries[+art.dataset.i].sets[+row.dataset.j];
    if (e.target.classList.contains("w")) set.weight = e.target.value.replace(",", ".");
    if (e.target.classList.contains("r")) set.reps = e.target.value;
    save();
  });
  $("entries").addEventListener("click", (e) => {
    const act = e.target.dataset.act;
    if (!act) return;
    const art = e.target.closest(".entry");
    const en = data.draft.entries[+art.dataset.i];
    if (act === "remove") data.draft.entries.splice(+art.dataset.i, 1);
    if (act === "add-set") en.sets.push({ ...(en.sets[en.sets.length - 1] || { weight: "", reps: "" }) }); // copy the last set
    if (act === "del-set") en.sets.splice(+e.target.closest(".set").dataset.j, 1);
    save();
    renderToday();
    // The list was just redrawn, so look the new set up again rather than using the old element.
    if (act === "add-set") $("entries").querySelector(`.entry[data-i="${art.dataset.i}"] .set:last-child .r`)?.focus();
  });
  for (const [id, key] of [["s-date", "date"], ["s-kind", "kind"], ["s-min", "minutes"]]) {
    $(id).addEventListener("input", () => { data.draft[key] = $(id).value; save(); });
  }

  $("finish").addEventListener("click", () => {
    const d = data.draft;
    const entries = d.entries
      .map((en) => ({ exerciseId: en.exerciseId, sets: en.sets.map((s) => ({ weight: +s.weight || 0, reps: Math.floor(+s.reps || 0) })).filter((s) => s.reps > 0) }))
      .filter((en) => en.sets.length);
    if (!entries.length && d.kind === "strength") {
      $("saved").textContent = "Add at least one set with reps first.";
      return;
    }
    const session = { id: d.id, date: d.date || today(), kind: d.kind, minutes: +d.minutes || 0, entries };
    data.sessions = data.sessions.filter((s) => s.id !== session.id).concat(session);
    const prs = L.newRecordsIn(data.sessions, session);
    data.draft = null;
    save();
    $("saved").textContent = prs.length
      ? `Saved. New records: ${[...new Set(prs.map((p) => exById(p.exerciseId).name))].join(", ")}!`
      : "Saved.";
    renderToday();
  });

  // ---------- rest timer ----------
  let timerEnd = 0;
  let timerHandle = null;
  function tick() {
    const left = Math.max(0, Math.round((timerEnd - Date.now()) / 1000));
    $("timer-left").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left === 0) {
      clearInterval(timerHandle);
      $("timer-left").textContent = "Go";
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      setTimeout(() => { $("timer").hidden = true; }, 4000);
    }
  }
  document.querySelector(".rest").addEventListener("click", (e) => {
    const secs = +e.target.dataset.rest;
    if (!secs) return;
    timerEnd = Date.now() + secs * 1000;
    $("timer").hidden = false;
    clearInterval(timerHandle);
    timerHandle = setInterval(tick, 250);
    tick();
  });
  $("timer-stop").addEventListener("click", () => { clearInterval(timerHandle); $("timer").hidden = true; });

  // ---------- history ----------
  function renderHistory() {
    const list = [...data.sessions].sort((a, b) => b.date.localeCompare(a.date));
    $("history").innerHTML = list.map((s) => {
      const prs = L.newRecordsIn(data.sessions, s);
      const prEx = new Set(prs.map((p) => p.exerciseId));
      const lines = s.entries.map((en) => {
        const ex = exById(en.exerciseId);
        const sets = en.sets.map((x) => (ex && ex.increment ? `${x.weight}×${x.reps}` : x.reps)).join(", ");
        return `<li>${esc(ex ? ex.name : "Deleted exercise")}: ${sets}${prEx.has(en.exerciseId) ? ' <span class="pr">record</span>' : ""}</li>`;
      }).join("");
      return `<li><p class="when">${new Date(s.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</p>
        <p class="kind">${L.SESSION_KINDS[s.kind] || "Other"}${s.minutes ? `, ${s.minutes} min` : ""}</p>
        ${lines ? `<ul>${lines}</ul>` : ""}
        <button type="button" class="del" data-del="${s.id}">Delete</button></li>`;
    }).join("") || '<li class="empty">No sessions yet.</li>';
  }
  $("history").addEventListener("click", (e) => {
    const id = e.target.dataset.del;
    if (!id || !confirm("Delete this session?")) return;
    data.sessions = data.sessions.filter((s) => s.id !== id);
    save();
    renderHistory();
  });

  // ---------- charts ----------
  function lineChart(canvas, points, opts = {}) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight || 190;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const css = getComputedStyle(document.documentElement);
    g.font = `12px ${css.getPropertyValue("--body")}`;
    g.fillStyle = css.getPropertyValue("--muted");
    if (points.length < 2) {
      g.fillText(opts.empty || "Log at least two sessions to see a trend.", 12, h / 2);
      return;
    }
    const xs = points.map((p) => Date.parse(p.date));
    const ys = points.flatMap((p) => [p.y, p.y2].filter((v) => v != null));
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    let [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const pad = Math.max((y1 - y0) * 0.15, 0.5);
    y0 -= pad; y1 += pad;
    const L_ = 40, R = 10, T_ = 12, B = 22;
    const X = (t) => L_ + ((t - x0) / (x1 - x0 || 1)) * (w - L_ - R);
    const Y = (v) => T_ + (1 - (v - y0) / (y1 - y0)) * (h - T_ - B);
    g.strokeStyle = css.getPropertyValue("--line");
    g.lineWidth = 1;
    for (const v of [y0 + pad, (y0 + y1) / 2, y1 - pad]) {
      g.beginPath(); g.moveTo(L_, Y(v)); g.lineTo(w - R, Y(v)); g.stroke();
      g.fillText(v.toFixed(1), 4, Y(v) + 4);
    }
    g.fillText(points[0].date.slice(5), L_, h - 6);
    g.fillText(points[points.length - 1].date.slice(5), w - R - 36, h - 6);
    if (opts.dots) {
      g.fillStyle = css.getPropertyValue("--muted");
      for (const p of points) { g.beginPath(); g.arc(X(Date.parse(p.date)), Y(p.y), 2.5, 0, Math.PI * 2); g.fill(); }
    }
    g.strokeStyle = css.getPropertyValue("--red");
    g.lineWidth = 2.2;
    g.beginPath();
    points.forEach((p, i) => {
      const v = opts.dots ? p.y2 : p.y;
      const x = X(Date.parse(p.date));
      i ? g.lineTo(x, Y(v)) : g.moveTo(x, Y(v));
    });
    g.stroke();
  }

  // ---------- progress ----------
  function renderProgress() {
    const ex = exById($("p-ex").value) || data.exercises[0];
    if (!ex) return;
    $("p-ex").value = ex.id;
    const pts = L.history(data.sessions, ex.id).map((h) => ({ date: h.date, y: L.bestOf(h.sets).topE1rm || Math.max(...h.sets.map((s) => s.reps)) }));
    lineChart($("p-chart"), pts);
    const r = L.records(data.sessions, ex.id);
    const row = (label, rec, fmt) => rec ? `<dt>${label}</dt><dd>${fmt(rec.value)} <span class="caption">${rec.date}</span></dd>` : "";
    $("p-records").innerHTML = ex.increment
      ? row("Heaviest weight", r.weight, L.fmtKg) + row("Best estimated 1RM", r.e1rm, (v) => L.fmtKg(Math.round(v * 2) / 2)) + row("Most volume in a session", r.volume, (v) => `${Math.round(v)} kg`)
      : row("Most reps / seconds", r.reps, (v) => v);
    if (!$("p-records").innerHTML) $("p-records").innerHTML = '<dt class="empty">No records yet.</dt>';

    const wk = L.isoWeek(today());
    const sets = L.weeklySets(data.sessions, data.exercises, wk);
    const act = L.weeklyActivity(data.sessions, wk);
    const max = Math.max(10, ...Object.values(sets));
    const activity = Object.entries(act).filter(([, v]) => v.count).map(([k, v]) => `${L.SESSION_KINDS[k]}: ${v.count}`).join(", ");
    $("p-week").innerHTML = `<p class="caption">Sessions: ${activity || "none yet"}. Hard sets per muscle group:</p>` +
      Object.entries(sets).map(([m, n]) => `<div class="week-row"><span>${m}</span><span class="b"><i data-w="${(n / max) * 100}"></i></span><span>${n}</span></div>`).join("");
    applyWidths($("p-week"));
  }
  $("p-ex").addEventListener("change", renderProgress);
  $("p-plates-in").addEventListener("input", () => {
    const v = +$("p-plates-in").value.replace(",", ".");
    const p = v ? L.plates(v) : null;
    $("p-plates").textContent = !v ? "" : !p ? "That's less than the bar." :
      `Each side: ${p.perSide.join(" + ") || "nothing"}${p.leftover ? ` (can't make the last ${p.leftover} kg with standard plates)` : ""}`;
  });

  // ---------- body weight ----------
  function renderBody() {
    if (!$("w-date").value) $("w-date").value = today();
    const t = L.weightTrend(data.bodyweight);
    lineChart($("w-chart"), t.map((x) => ({ date: x.date, y: x.kg, y2: x.avg })), { dots: true, empty: "Add two or more weigh-ins to see the trend." });
    const r = L.weeklyRate(data.bodyweight);
    $("w-rate").textContent = r === null ? "Rate of change appears after about two weeks of weigh-ins." :
      `7-day average is ${r.perWeek <= 0 ? "down" : "up"} about ${Math.abs(r.perWeek).toFixed(2)} kg a week, measured over ${r.spanDays} days.`;
    $("w-list").innerHTML = [...t].reverse().slice(0, 14).map((x) =>
      `<li><span>${x.date}</span><span>${x.kg} kg (avg ${x.avg.toFixed(1)})</span><button type="button" data-wdel="${x.date}" aria-label="Delete ${x.date}">×</button></li>`).join("");
  }
  $("w-add").addEventListener("click", () => {
    const kg = +$("w-kg").value.replace(",", ".");
    if (!(kg > 20 && kg < 400)) { $("w-kg").focus(); return; }
    data.bodyweight = data.bodyweight.filter((x) => x.date !== $("w-date").value).concat({ date: $("w-date").value, kg });
    $("w-kg").value = "";
    save();
    renderBody();
  });
  $("w-list").addEventListener("click", (e) => {
    const d = e.target.dataset.wdel;
    if (!d) return;
    data.bodyweight = data.bodyweight.filter((x) => x.date !== d);
    save();
    renderBody();
  });

  // ---------- more ----------
  for (const m of L.MUSCLES) $("n-muscle").add(new Option(m, m));
  $("n-add").addEventListener("click", () => {
    const name = $("n-name").value.trim();
    const inc = +$("n-inc").value.replace(",", ".");
    const lo = +$("n-lo").value;
    const hi = +$("n-hi").value;
    const err = !name ? "Give the exercise a name." :
      data.exercises.some((e) => e.name.toLowerCase() === name.toLowerCase()) ? "You already have an exercise with that name." :
      !(inc >= 0) ? "Smallest jump must be 0 or more (0 = no added weight)." :
      !(lo >= 1 && hi >= lo) ? "Rep range: the first number must be 1 or more, and not bigger than the second." : "";
    $("n-err").textContent = err;
    if (err) return;
    data.exercises.push({ id: "c" + uid(), name, muscle: $("n-muscle").value, increment: inc, repLo: lo, repHi: hi });
    $("n-name").value = "";
    save();
    fillPickers();
    $("n-err").textContent = `Added ${name}.`;
  });
  $("backup").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `liftlog-backup-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("restore").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (f.size > 5_000_000) throw new Error("it's too large to be a liftlog backup");
      const { data: d, errors } = L.sanitizeData(JSON.parse(await f.text()));
      if (!d) throw new Error(errors[0]);
      if (confirm(`Replace everything here with this backup (${d.sessions.length} sessions)?`)) {
        data = d;
        save();
        fillPickers();
        render();
      }
    } catch (err) {
      alert(`That file couldn't be loaded: ${err.message}`);
    }
    e.target.value = "";
  });

  function render() {
    renderToday();
    if (!$("tab-history").hidden) renderHistory();
    if (!$("tab-progress").hidden) renderProgress();
    if (!$("tab-body").hidden) renderBody();
  }

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => { /* offline support is a bonus */ });
  }

  fillPickers();
  render();
})();
