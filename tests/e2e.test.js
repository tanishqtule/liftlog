const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

let chromium;
try { ({ chromium } = require("playwright")); } catch { chromium = null; }
const PAGE = "file://" + path.resolve(__dirname, "..", "index.html");

test("liftlog on a phone-sized browser", { skip: chromium ? false : "playwright not installed" }, async (t) => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); }); // CSP violations fail the run
    page.on("dialog", (d) => d.accept());
    await page.goto(PAGE);
    return page;
  };
  const logBench = async (page, date, sets) => {
    await page.selectOption("#pick", { label: "Bench press" });
    await page.click("#add-ex");
    for (let i = 0; i < sets.length; i++) {
      if (i) await page.click("[data-act=add-set]");
      await page.fill(`.entry .set:nth-child(${i + 1}) .w`, String(sets[i][0]));
      await page.fill(`.entry .set:nth-child(${i + 1}) .r`, String(sets[i][1]));
    }
    await page.fill("#s-date", date);
    await page.click("#finish");
  };
  try {
    await t.test("log a session, get a progression suggestion next time", async () => {
      const page = await open();
      await logBench(page, "2026-10-27", [[60, 10], [60, 10], [60, 10]]);
      assert.match(await page.textContent("#saved"), /Saved/);
      await page.selectOption("#pick", { label: "Bench press" });
      await page.click("#add-ex");
      assert.match(await page.textContent(".entry .hint"), /Go up to 62\.5 kg/);
      assert.equal(await page.inputValue(".set .w"), "62.5");
    });

    await t.test("an unfinished session survives a reload", async () => {
      const page = await open();
      await page.selectOption("#pick", { label: "Squat" });
      await page.click("#add-ex");
      await page.fill(".set .w", "100");
      await page.reload();
      assert.equal(await page.inputValue(".set .w"), "100");
    });

    await t.test("a heavier set is flagged as a record in history", async () => {
      const page = await open();
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await logBench(page, "2026-10-20", [[60, 8]]);
      await logBench(page, "2026-10-24", [[65, 8]]);
      assert.match(await page.textContent("#saved"), /New records: Bench press/);
      await page.click("[data-tab=history]");
      assert.match(await page.textContent("#history"), /record/);
    });

    await t.test("rest timer counts down", async () => {
      const page = await open();
      await page.click("[data-rest='90']");
      assert.equal(await page.isVisible("#timer"), true);
      assert.match(await page.textContent("#timer-left"), /^1:(30|29)$/);
      await page.click("#timer-stop");
      assert.equal(await page.isVisible("#timer"), false);
    });

    await t.test("body weight: average and rate", async () => {
      const page = await open();
      await page.click("[data-tab=body]");
      for (const [d, kg] of [["2026-10-01", 90], ["2026-10-08", 89.5], ["2026-10-15", 89], ["2026-10-22", 88.5]]) {
        await page.fill("#w-date", d);
        await page.fill("#w-kg", String(kg));
        await page.click("#w-add");
      }
      assert.match(await page.textContent("#w-rate"), /down about 0\.50 kg a week, measured over 14 days/);
    });

    await t.test("plates calculator and custom exercise", async () => {
      const page = await open();
      await page.click("[data-tab=progress]");
      await page.fill("#p-plates-in", "100");
      assert.match(await page.textContent("#p-plates"), /25 \+ 15/);
      await page.click("[data-tab=more]");
      await page.fill("#n-name", "Cable fly");
      await page.click("#n-add");
      assert.match(await page.textContent("#n-err"), /Added Cable fly/);
      await page.click("#n-add");
      assert.match(await page.textContent("#n-err"), /Give the exercise a name/);
    });

    await t.test("no sideways scrolling", async () => {
      const page = await open();
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
    });

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
