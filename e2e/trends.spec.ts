import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { EXAMPLE_SKILLS } from "../src/simulator/slice";
import { blockWebFont, freshPage, inEveryContext, wideFallback } from "./pages";

const slider = (page: import("@playwright/test").Page) =>
  page.getByRole("slider", { name: "Month shown in the readout" });
const chips = (page: import("@playwright/test").Page) =>
  page.getByRole("list", { name: "Skills on the chart" }).getByRole("button");

/**
 * The month view. The islands are interactive once React has hydrated: a key press moves the
 * readout.
 */
async function open(
  page: import("@playwright/test").Page,
  path = "/trends?data=sweden&view=month",
) {
  await page.goto(path);
  await expect(async () => {
    await slider(page).press("Home");
    await expect(slider(page)).toHaveAttribute("aria-valuenow", "0", { timeout: 250 });
  }).toPass();
  await slider(page).press("End");
}

test("draws complete and incomplete months apart and says why", async ({ page }) => {
  await page.goto("/trends?data=sweden&min=1");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(chips(page).first()).toBeVisible();
  const skills = await chips(page).count();
  await expect(page.locator("[data-end-label]")).toHaveCount(skills);
  await expect(page.locator('[data-line] path[data-status="ok"]').first()).toBeAttached();
  await expect(page.locator('[data-line] path[data-status="partial"]').first()).toBeAttached();
  await expect(page.getByTestId("chart-key")).toContainText("At least, per year");
  const note = page.getByTestId("source-note");
  await expect(note).toContainText("lost sentences");
  await expect(note.getByRole("link")).toHaveAttribute("href", "/methods");
  await expect(page.getByRole("heading", { name: "What rose and what fell" })).toBeVisible();
});

test("opens with the multiple, its rule and the proof, then three lines", async ({ page }) => {
  await page.goto("/trends?data=sweden");
  const lead = page.getByTestId("lead");
  const heading = lead.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(/ grew [a-z]+fold in Swedish IT job ads$/);
  await expect(heading.locator('[data-metric="trend.growth.top"]')).toBeVisible();
  await expect(lead.locator("p")).toHaveText(
    /^It is in [\d.]+% of open ads on Platsbanken today, up from [\d.]+% in 2016 to 2019\.\*$/,
  );
  const rule = page.getByTestId("lead-rule");
  await expect(rule).toContainText("The largest multiple among skills in at least 1%");
  await expect(rule).toContainText("gained more points");
  const name = (await heading.textContent())!.replace(/ grew .*$/, "");
  // The headline says it once: the list under it does not repeat it.
  await expect(page.locator("#movers")).not.toContainText("Fastest growing");
  await expect(page.locator('#movers [data-metric="trend.growth.top"]')).toHaveCount(0);
  // Each list is in the order of its points, the headline's skill in its own place.
  const lists = await page
    .locator("#movers ul")
    .evaluateAll((all) =>
      all.map((ul) =>
        [...ul.querySelectorAll('[data-metric="trend.live.change"]')].map((el) =>
          Math.abs(parseFloat(el.textContent!.replace("−", "-"))),
        ),
      ),
    );
  for (const list of lists) expect(list).toEqual([...list].sort((a, b) => b - a));
  await expect(page.locator("#movers li").filter({ hasText: name })).toHaveCount(1);
  await expect(page.locator("#movers")).toContainText("Today: Platsbanken ads open");
  // Three lines, the headline's among them, and no month beside today until one is picked.
  await expect(chips(page)).toHaveCount(3);
  await expect(page.getByRole("button", { name: `Remove ${name}`, exact: true })).toBeVisible();
  await expect(page.getByTestId("month-status")).toHaveCount(0);
  await expect(page.locator("[data-cursor]")).toHaveCount(0);
  // What is left off the chart is said under it, not in the headline.
  await expect(page.getByTestId("not-shown")).toHaveText(
    "archive incomplete for the months between",
  );
  await expect(async () => {
    await page.getByRole("button", { name: "By month" }).click({ timeout: 500 });
    await expect(page.getByTestId("month-hint")).toBeVisible({ timeout: 500 });
    await page.getByRole("button", { name: "Read a month" }).click({ timeout: 500 });
    await expect(page.getByTestId("month-role")).toHaveText("A month of the history", {
      timeout: 500,
    });
  }).toPass();
});

test("leaves the lines on the chart alone when one is added", async ({ page }) => {
  await open(page, "/trends?data=sweden&view=month&skills=java,python");
  const path = (slug: string) => page.locator(`[data-line="${slug}"] path`).first();
  const before = await path("java").getAttribute("d");
  await expect(page.locator('[data-line="java"]')).toHaveCSS("animation-name", "none");
  const box = page.getByRole("combobox", { name: "Add a skill" });
  await box.click();
  await box.pressSequentially("Docker");
  await page.getByRole("option", { name: /^Docker/ }).click();
  await expect(page.locator('[data-line="docker"]')).not.toHaveCSS("animation-name", "none");
  // The pointer now rests where the new chip appeared: nothing may dim or move for that.
  await expect(page.locator('[data-line="java"]')).toHaveCSS("opacity", "1");
  await expect(page.locator('[data-line="java"]')).toHaveCSS("animation-name", "none");
  expect(await path("java").getAttribute("d")).toBe(before);
});

test("draws each incomplete period as one step line, joined to nothing, and names its band", async ({
  page: opened,
}) => {
  let page = opened;
  for (const skills of ["java", "kubernetes,java,python", "java,python,react,docker,linux,go"]) {
    page = await freshPage(page);
    await page.goto(`/trends?data=sweden&skills=${skills}&min=1`);
    const floors = page.locator('[data-line="java"] path[data-status="partial"]');
    await expect(floors).toHaveCount(2);
    await expect(floors.first()).toHaveCSS("fill", "none");
    await expect(floors.first()).toHaveCSS("stroke-dasharray", "none");
    // One pen stroke with no break: a level run a year, upright from one year to the next.
    for (const d of await floors.evaluateAll((all) => all.map((p) => p.getAttribute("d")!))) {
      expect(d).toMatch(/^M[\d.]+ [\d.]+H[\d.]+(V[\d.]+H[\d.]+){2,}$/);
    }
    // The stated rule: a floor never touches a complete line. Each path keeps to its own months.
    const runs = await page.locator('[data-line="java"] path').evaluateAll((all) =>
      all
        .map((p) => (p as SVGPathElement).getBBox())
        .map((box) => [box.x, box.x + box.width])
        .sort((a, b) => a[0]! - b[0]!),
    );
    for (const [i, [start]] of runs.slice(1).entries()) {
      expect(start).toBeGreaterThan(runs[i]![1]! + 0.3);
    }
    await expect(page.locator('[data-band="partial"]')).toHaveCount(2);
    await expect(page.locator("[data-band-label]")).toHaveCount(2);
  }
  await expect(page.getByTestId("chart-key")).toContainText("At least, per year");
});

// One test a width: each loads three pages, which a loaded machine does not do five times over in
// one test's time.
for (const width of [320, 390, 768, 1024, 1440]) {
  test(`names the shaded periods at ${width} in any font, never past a band's edge`, async ({
    page: opened,
  }) => {
    let page = opened;
    // The fallback font is wider: the case that once covered a caption.
    await blockWebFont(page.context());
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      "/trends?data=sweden&all=1",
      "/trends?data=sweden&min=1",
      "/trends?data=sweden&from=2022-01",
    ]) {
      page = await freshPage(page);
      await page.goto(path);
      // Each band says what it is, in as many words as it has room for. A closed one on a
      // phone leaves that to the caption.
      const labels = page.locator("[data-band-label]:visible");
      if (path !== "/trends?data=sweden&min=1" && width < 768) {
        await expect(page.getByTestId("lost-caption")).toContainText("Archive incomplete,");
        await expect(labels).toHaveCount(0);
      } else {
        // Zoomed to the last years, the first band is too narrow for a word.
        await expect(labels).not.toHaveCount(0);
        if (path === "/trends?data=sweden&all=1") await expect(labels).toHaveCount(2);
      }
      for (const label of await labels.all()) {
        expect(await label.innerText(), `${path} at ${width}`).toMatch(
          /^(Archive\s+incomplete,?\s+(not plotted\s+)?)?(Jan )?20\d\d/,
        );
      }
      const spilled = await page.locator("[data-band-label]").evaluateAll((all) =>
        all
          .filter((el) => el.checkVisibility())
          .filter((el) => {
            const band = el.parentElement!.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(el);
            return [...range.getClientRects()].some(
              (box) => box.left < band.left - 0.5 || box.right > band.right + 0.5,
            );
          })
          .map((el) => el.textContent),
      );
      expect(spilled, `${path} at ${width}`).toEqual([]);
    }
  });
}

test("names the months of a band in full, on three lines where it is closed", async ({
  page: opened,
}) => {
  let page = opened;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/trends?data=sweden&all=1");
  await expect(page.locator("[data-band-label]")).toHaveText(
    [
      /^Archive\s+incomplete,\s+not plotted\s+Jan 2020–\s+Jul 2022$/,
      /^Archive\s+incomplete,\s+not plotted\s+Jan 2023–\s+Sep 2026$/,
    ],
    { useInnerText: true },
  );
  page = await freshPage(page);
  await page.goto("/trends?data=sweden&min=1");
  await expect(page.locator("[data-band-label]")).toHaveText(
    [/^Archive incomplete\s+Jan 2020–Jul 2022$/, /^Archive incomplete\s+Jan 2023–Sep 2026$/],
    { useInnerText: true },
  );
});

test("names each line's share today beside its name on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/trends?data=sweden");
  const list = page.getByRole("list", { name: "Skills on the chart" });
  await expect(list.locator('[data-metric="trend.live.share"]')).toHaveCount(3);
  for (const chip of await list.getByRole("listitem").all()) {
    await expect(chip.locator('[data-metric="trend.live.share"]')).toBeVisible();
  }
  await expect(list.locator('[data-metric="trend.live.share"]')).toHaveCount(3);
});

test("compares the complete periods by default: six even columns, every value in the frame", async ({
  page: opened,
}) => {
  let page = opened;
  await blockWebFont(page.context());
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto("/trends?data=sweden");
    const rects = (selector: string) =>
      page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect()));
    await expect(page.locator("[data-period]")).toHaveText([
      "2016",
      "2017",
      "2018",
      "2019",
      /^Aug–Dec\s?2022$/,
      "Today",
    ]);
    const heads = await rects("[data-period]");
    const centres = heads.map((b) => b.x + b.width / 2);
    for (const [i, at] of centres.slice(1).entries()) {
      expect(at - centres[i]!, `at ${width}`).toBeCloseTo(centres[1]! - centres[0]!, 0);
      expect(heads[i + 1]!.left, `at ${width}`).toBeGreaterThan(heads[i]!.right);
    }
    await expect(page.locator("[data-band]")).toHaveCount(0);
    // Three connected lines of five stretches, the last two across lost text.
    await expect(page.locator("[data-line] > svg path")).toHaveCount(15);
    await expect(page.locator("[data-line] > svg path[data-lost]")).toHaveCount(6);
    await expect(page.locator("[data-mark]")).toHaveCount(18);
    // Three lines: first and last on a phone, every value on a wide chart.
    await expect(page.locator("[data-value-label]:visible")).toHaveCount(width < 1440 ? 6 : 18);
    const [frame] = await rects("[data-frame]");
    const labels = await rects("[data-value-label]:visible");
    for (const [i, a] of labels.entries()) {
      expect(a.left, `at ${width}`).toBeGreaterThanOrEqual(frame!.left);
      expect(a.right, `at ${width}`).toBeLessThanOrEqual(frame!.right);
      expect(a.top, `at ${width}`).toBeGreaterThanOrEqual(frame!.top);
      expect(a.bottom, `at ${width}`).toBeLessThanOrEqual(frame!.bottom + 0.5);
      for (const b of labels.slice(i + 1)) {
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        expect(across > 1 && down > 2, `at ${width}`).toBe(false);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // No range to set here, and no month to read.
    await expect(page.getByRole("combobox")).toHaveCount(1);
    await expect(slider(page)).toHaveCount(0);
  }
});

test("fills a wide chart to its end names, the axis broken where time is skipped", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/trends?data=sweden&skills=infrastructure-as-code,java,python");
  await expect(page.locator("[data-periods] [data-break]")).toHaveCount(2);
  await expect(async () => {
    const [frame, ends, marks, periods] = await page.locator("[data-periods]").evaluate((chart) => {
      const rects = (selector: string) =>
        [...chart.querySelectorAll(selector)].map((el) => el.getBoundingClientRect().toJSON());
      return [
        rects("[data-frame]"),
        rects('[data-end="last"]').length ? rects("[data-end-name]") : [],
        rects("[data-break]"),
        rects("[data-period]"),
      ];
    });
    const end = Math.max(...ends!.map((b) => b.right));
    expect(end).toBeLessThanOrEqual(frame![0]!.right);
    expect(end).toBeGreaterThan(frame![0]!.right - 24);
    // Each break between the two periods it parts.
    for (const [i, mark] of marks!.entries()) {
      expect(mark.left).toBeGreaterThan(periods![3 + i]!.left);
      expect(mark.right).toBeLessThan(periods![4 + i]!.right);
    }
  }).toPass();
});

test("keeps the note on the dashes under the periods' names, however both wrap", async ({
  page,
}) => {
  // The widest words the page has to stand: the note takes two lines, the latest period three.
  await wideFallback(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/trends?data=sweden");
  await expect(page.locator("[data-mark]")).toHaveCount(18);
  const bottom = await page
    .locator("[data-period] span")
    .evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().bottom)));
  const note = (await page.getByTestId("not-shown").boundingBox())!;
  expect(note.y).toBeGreaterThanOrEqual(bottom);
});

test("keeps the longest end name 8 px inside a wide frame", async ({ page }) => {
  // "Microsoft Configuration Manager" is the longest name the tests' database holds.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/trends?data=sweden&skills=sccm,infrastructure-as-code,kubernetes");
  await expect(page.locator("[data-end-name]")).toHaveCount(3);
  await expect(async () => {
    const clear = await page.locator("[data-periods]").evaluate((chart) => {
      const frame = chart.querySelector("[data-frame]")!.getBoundingClientRect();
      const ends = [...chart.querySelectorAll("[data-end-name]")].map(
        (el) => el.getBoundingClientRect().right,
      );
      return frame.right - Math.max(...ends);
    });
    expect(clear).toBeGreaterThanOrEqual(8);
  }).toPass();
});

test("changes to the months and back without moving the chart", async ({ page }) => {
  await page.goto("/trends?data=sweden");
  const frame = page.locator("[data-frame]");
  const top = () => frame.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await expect(frame).toBeVisible();
  const before = await top();
  await expect(async () => {
    await page.getByRole("button", { name: "By month" }).click({ timeout: 500 });
    await expect(page).toHaveURL(/\/trends\?data=sweden&view=month$/, { timeout: 500 });
  }).toPass();
  await expect(page.locator('[data-band="partial"]')).toHaveCount(2);
  expect(await top()).toBe(before);
  await page.reload();
  await expect(page.getByRole("button", { name: "By month" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(async () => {
    await page.getByRole("button", { name: "By period" }).click({ timeout: 500 });
    await expect(page).toHaveURL(/\/trends\?data=sweden$/, { timeout: 500 });
  }).toPass();
  // The address changes first: wait for the columns before measuring them.
  await expect(page.locator("[data-periods]")).toBeVisible();
  expect(await top()).toBe(before);
});

test("writes nothing under 14px on a wide screen", async ({ page: opened }) => {
  let page = opened;
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ["/trends?data=sweden", "/trends?data=sweden&min=1"]) {
    page = await freshPage(page);
    if (path === "/trends?data=sweden") await page.goto(path);
    else await open(page, path);
    await expect(page.locator("main h1")).toBeVisible();
    const small = await page
      .locator("main")
      .evaluate((main) =>
        [...main.querySelectorAll<HTMLElement>("*")]
          .filter(
            (el) =>
              el.checkVisibility() &&
              el.getBoundingClientRect().width > 1 &&
              !el.closest(".sr-only, sup, option") &&
              [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) &&
              parseFloat(getComputedStyle(el).fontSize) < 14,
          )
          .map((el) => el.textContent),
      );
    expect(small, path).toEqual([]);
  }
});

test("closes the lost stretches to breaks in the axis, and dates them", async ({
  page: opened,
}) => {
  let page = opened;
  await blockWebFont(page.context());
  for (const [width, band, run] of [
    [390, 14, 40],
    [1440, 88, 90],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto("/trends?data=sweden&view=month");
    const rects = (selector: string) =>
      page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect()));
    await expect(page.locator("[data-run]")).toHaveCount(4);
    const [four, first, five, second] = await rects("[data-run]");
    for (const lost of [first!, second!]) expect(lost.width, `at ${width}`).toBeCloseTo(band, 0);
    expect(five!.width, `at ${width}`).toBeGreaterThanOrEqual(run - 0.5);
    expect(four!.width, `at ${width}`).toBeGreaterThan(five!.width);
    await expect(page.locator("[data-break]")).toHaveCount(2);
    // Years that were measured, and the five months under their own name.
    await expect(page.locator("[data-tick]")).toHaveText([
      "2016",
      "2017",
      "2018",
      "2019",
      /^Aug–Dec\s?2022$/,
    ]);
    // One line of words where there is room.
    const [own] = await rects('[data-tick="2022-08"]');
    if (width === 1440) expect(own!.height).toBeLessThan(25);
    // Lines stop at the bands: none reaches into one.
    for (const stroke of await rects("[data-line] path")) {
      for (const box of [first!, second!]) {
        expect(stroke.right <= box.left + 0.5 || stroke.left >= box.right - 0.5).toBe(true);
      }
    }
    await expect(page.locator("[data-line] path")).toHaveCount(6);
    for (const mark of await rects("[data-point]")) {
      expect(mark.left).toBeGreaterThanOrEqual(second!.right - 0.5);
    }
    // The dates: in the bands where they are wide, else under the chart.
    const caption = page.getByTestId("lost-caption");
    await expect(caption).toHaveText(
      "Archive incomplete, not plotted: Jan 2020–Jul 2022, Jan 2023–Sep 2026",
    );
    if (width < 1440) {
      expect((await caption.boundingBox())!.height, `at ${width}`).toBeGreaterThan(10);
      await expect(page.locator("[data-band-label]:visible")).toHaveCount(0);
    } else {
      expect((await caption.boundingBox())!.height).toBeLessThanOrEqual(1);
      await expect(page.locator("[data-band-label]:visible")).toHaveCount(2);
    }
  }
});

test("opens the true timeline with minimums: every month as wide, today at the end", async ({
  page: opened,
}) => {
  let page = opened;
  await blockWebFont(page.context());
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto("/trends?data=sweden&min=1");
    const rects = (selector: string) =>
      page.locator(selector).evaluateAll((all) => all.map((el) => el.getBoundingClientRect()));
    await expect(page.locator('[data-band="partial"]').nth(1)).toBeAttached();
    const [frame] = await rects("[data-frame]");
    const [first, second] = await rects('[data-band="partial"]');
    // 31 months and 45 months, on an axis that starts in January 2016.
    const [start] = await rects('[data-tick="2016-01"]');
    const [next] = await rects('[data-tick="2020-01"]');
    const month = (next!.left - start!.left) / 48;
    expect(Math.abs(first!.width - 31 * month), `at ${width}`).toBeLessThan(2);
    expect(Math.abs(second!.width - 45 * month), `at ${width}`).toBeLessThan(2);
    expect(Math.abs(first!.left - start!.left - 48 * month)).toBeLessThan(2);
    // The years, evenly: each as far from the one before.
    const ticks = await rects("[data-tick]:visible");
    for (const [i, tick] of ticks.slice(1).entries()) {
      expect(tick.left - ticks[i]!.left).toBeCloseTo(ticks[1]!.left - ticks[0]!.left, 0);
      expect(tick.left, `at ${width}`).toBeGreaterThan(ticks[i]!.right);
    }
    // Today's marks stand where the axis ends, after the last band.
    for (const mark of await rects("[data-point]")) {
      // As far past the last band as today is from the last month, on the same scale.
      expect(Math.abs(mark.left - second!.right - 3 * month), `at ${width}`).toBeLessThan(2);
      expect(mark.right).toBeLessThan(frame!.right);
    }
    await expect(page.locator("[data-today]")).toHaveText("Today");
  }
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`writes no word of the month chart over another at ${width}`, async ({ page: opened }) => {
    let page = opened;
    await wideFallback(page);
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["view=month", "min=1", "from=2022-01", "from=2016-01&to=2023-06"]) {
      page = await freshPage(page);
      await page.goto(`/trends?data=sweden&${path}&skills=java,python,kubernetes`);
      await expect(page.locator("[data-end-label]")).toHaveCount(3);
      const clashes = await page.locator("[data-chart]").evaluate((chart) => {
        const words = [
          ...chart.querySelectorAll(
            "[data-tick], [data-today], [data-band-label], [data-end-label], " +
              "[data-number-source] span:not([data-gridline])",
          ),
        ]
          .filter((el) => el.checkVisibility())
          .map((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return { text: el.textContent, boxes: [...range.getClientRects()] };
          });
        const found: string[] = [];
        for (const [i, a] of words.entries()) {
          for (const b of words.slice(i + 1)) {
            const over = a.boxes.some((p) =>
              b.boxes.some(
                (q) =>
                  Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 &&
                  // A line box is taller than its letters.
                  Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2,
              ),
            );
            if (over) found.push(`${a.text} on ${b.text}`);
          }
        }
        return found;
      });
      expect(clashes, `${path} at ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });
}

test("keeps today's marks and names apart when two shares are all but equal", async ({
  page: opened,
}) => {
  let page = opened;
  await blockWebFont(page.context());
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    page = await freshPage(page);
    await page.goto("/trends?data=sweden&skills=kubernetes,java,python,aws,react&view=month");
    for (const selector of ["[data-point]", "[data-end-label]"])
      await expect(page.locator(selector)).toHaveCount(5);
    for (const selector of ["[data-point]", "[data-end-label]"]) {
      const boxes = await page
        .locator(selector)
        .evaluateAll((all) => all.map((el) => el.getBoundingClientRect()));
      expect(boxes).toHaveLength(5);
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          expect(across > 1 && down > 0.5, `${selector} at ${width}`).toBe(false);
        }
      }
    }
    // Every share today is written beside its name, whole.
    await expect(page.locator('[data-end-label] [data-metric="trend.live.share"]')).toHaveCount(5);
    for (const label of await page.locator("[data-end-label]").all()) {
      await expect(label.locator('[data-metric="trend.live.share"]')).toBeVisible();
    }
  }
});

test("shows the chart on a phone's first screen under its heading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/trends?data=sweden&skills=kubernetes,java,python,aws,react&view=month");
  await expect(page.locator("[data-frame]")).toBeVisible();
  await page.locator("#timeline").evaluate((el) => el.scrollIntoView());
  await expect(page.locator("[data-frame]")).toBeInViewport({ ratio: 1 });
});

test("puts the month being read directly under the chart on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const bottom = async (locator: import("@playwright/test").Locator) => {
    const box = (await locator.boundingBox())!;
    return [box.y, box.y + box.height] as const;
  };
  const [, chart] = await bottom(page.getByRole("region", { name: "Chart" }));
  const [reading, readingEnd] = await bottom(page.locator("#readout-title").locator("../.."));
  const [controls] = await bottom(page.getByRole("group", { name: "Period" }));
  const [, frameEnd] = await bottom(page.locator("[data-frame]"));
  expect(reading - chart).toBeLessThan(40);
  expect(readingEnd).toBeGreaterThan(reading);
  // The range stands under the chart it sets, which so stays put when the view changes.
  expect(controls).toBeGreaterThanOrEqual(frameEnd);
});

test("shows the whole axis with step lines when minimums are on", async ({ page }) => {
  await open(page, "/trends?data=sweden&all=1");
  const toggle = page.getByRole("switch", { name: "Show minimums" });
  await toggle.click();
  await expect(page).toHaveURL(/\/trends\?data=sweden&min=1$/);
  await expect(page.locator('path[data-status="partial"]')).toHaveCount(6);
  await expect(page.getByTestId("chart-key")).toContainText("At least, per year");
  const plot = (await slider(page).boundingBox())!;
  const drawn = (await page.locator('[data-line="java"] svg').boundingBox())!;
  // All but the months from the end of the history to today.
  expect(drawn.width / plot.width).toBeCloseTo(129 / 132, 2);
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
});

test("reads every month, lost ones too, and says so in words", async ({ page }) => {
  await open(page, "/trends?data=sweden&all=1");
  const heading = page.locator("#readout-title");
  await slider(page).press("Home");
  for (let i = 0; i < 4; i++) await slider(page).press("PageUp");
  await expect(heading).toHaveText("Jan 2020");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /the archive is incomplete/);
  await expect(page.getByTestId("month-status")).toContainText("Archive incomplete");
  // Its place is marked in its band, with no point of a line there.
  await expect(page.locator("[data-cursor]")).toHaveCount(1);
  // The pointer, in the middle of the first band: a month of that period, where it is in time.
  const band = (await page.locator('[data-band="partial"]').first().boundingBox())!;
  await page.mouse.click(band.x + band.width / 2, band.y + band.height / 2);
  await expect(heading).toHaveText(/^[A-Z][a-z]{2} 2021$/);
  await page.getByRole("combobox", { name: "From", exact: true }).selectOption("2019-07");
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "86");
});

test("names each line at today's mark on a phone, in any font", async ({ page: opened }) => {
  let page = opened;
  await blockWebFont(page.context());
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    page = await freshPage(page);
    await page.goto("/trends?data=sweden&view=month");
    for (const [slug, name] of [
      ["kubernetes", "Kubernetes"],
      ["java", "Java"],
      ["python", "Python"],
    ]) {
      const label = page.locator(`[data-end-label="${slug}"]`);
      await expect(label).toHaveText(new RegExp(`${name}$`));
      await expect(label.getByText(name!, { exact: true })).toBeVisible();
      // Whole: not shortened.
      expect(
        await label
          .getByText(name!, { exact: true })
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(0);
    }
  }
});

test("says the same in a table for who cannot see the chart", async ({ page }) => {
  await page.goto("/trends?data=sweden");
  const table = page.getByRole("table", { name: "Share of ads naming each skill, by period" });
  await expect(table.locator("thead th")).toHaveText([
    "Skill",
    "2016",
    "2017",
    "2018",
    "2019",
    "Aug–Dec 2022",
    "Today",
  ]);
  const rows = table.locator("[data-skill-periods]");
  await expect(rows).toHaveCount(3);
  await expect(rows.first().locator('[data-metric="trend.period.share"]')).toHaveCount(5);
  await expect(rows.first().locator('[data-metric="trend.live.share"]')).toHaveCount(1);
});

test("compares what moved with today", async ({ page }) => {
  await page.goto("/trends?data=sweden");
  const row = page.locator("[data-mover]").nth(1);
  await expect(row.locator('[data-metric="trend.period.share"]')).toHaveCount(2);
  await expect(row.locator('[data-metric="trend.live.share"]')).toHaveCount(1);
  await expect(row.locator('[data-metric="trend.live.change"]')).toHaveCount(1);
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`puts the headline and then the chart on the first screen at ${width}, the proof after`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/trends?data=sweden");
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-frame]")).toBeInViewport({ ratio: 1 });
    const chart = (await page.locator("#chart").boundingBox())!;
    const movers = (await page.locator("#movers").boundingBox())!;
    expect(movers.y).toBeGreaterThan(chart.y + chart.height);
  });
}

test("lays text out without overlap or cut at every width", async ({ page: opened }) => {
  let page = opened;
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto(
      "/trends?data=sweden&skills=kubernetes,python,java,javascript,typescript,docker&view=month",
    );
    await expect(page.locator("#movers li").first()).toBeVisible();
    await expect(page.locator("[data-live]").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const clashes = await page.evaluate(() => {
      const texts: { text: string; box: DOMRect; row: Element }[] = [];
      const scale = "#movers [data-number-source='axis scale']";
      for (const row of document.querySelectorAll(`#movers li, [data-live], ${scale}`)) {
        const words = row.matches(scale)
          ? ":scope > span"
          : "[data-name], button > span:last-child, [data-metric]";
        for (const el of row.querySelectorAll(words)) {
          const range = document.createRange();
          range.selectNodeContents(el);
          const box = range.getBoundingClientRect();
          if (box.width > 1 && el.checkVisibility()) {
            texts.push({ text: el.textContent!, box, row });
          }
        }
      }
      return texts.flatMap((a, i) => {
        const cut = a.box.left < 0 || a.box.right > innerWidth ? [`${a.text} is off the page`] : [];
        const over = texts
          .slice(i + 1)
          .filter(
            (b) =>
              b.row === a.row &&
              Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
              Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 3,
          )
          .map((b) => `${a.text} over ${b.text}`);
        return [...cut, ...over];
      });
    });
    expect(clashes, `at ${width}`).toEqual([]);
    // A track squeezed between the columns says nothing.
    const track = (await page.locator("#movers li > span[aria-hidden]").first().boundingBox())!;
    expect(track.width, `at ${width}`).toBeGreaterThan(200);
  }
});

test("keeps figures clear of every upright rule", async ({ page: opened }) => {
  let page = opened;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await open(page);
    const crowded = await page.evaluate(() => {
      // The text itself, not the cell around it.
      const boxes = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      };
      const readout = document.querySelector('[aria-labelledby="readout-title"]')!;
      const rules = [...readout.querySelectorAll("*")].flatMap((el) => {
        const style = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        return [
          ...(parseFloat(style.borderLeftWidth) && el.tagName !== "BUTTON" ? [box.left] : []),
          ...(parseFloat(style.borderRightWidth) && el.tagName !== "BUTTON" ? [box.right] : []),
        ];
      });
      return [...readout.querySelectorAll("th, td, [data-metric]")]
        .filter((el) =>
          rules.some((rule) => boxes(el).left - 8 < rule && rule < boxes(el).right + 8),
        )
        .map((el) => el.textContent);
    });
    expect(crowded).toEqual([]);
  }
});

test("fits the chart to its skills and keeps today's labels apart", async ({ page: opened }) => {
  let page = opened;
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto(
      "/trends?data=sweden&skills=kubernetes,python,java,javascript,typescript,docker&view=month",
    );
    await expect(page.locator("[data-end-label]").first()).toBeVisible();
    const labels = await page.locator("[data-end-label]").evaluateAll((all) =>
      all
        .map((el) => el.getBoundingClientRect())
        .sort((a, b) => a.top - b.top)
        .map((box) => [box.top, box.bottom]),
    );
    expect(labels).toHaveLength(6);
    for (const [i, [top]] of labels.slice(1).entries()) {
      expect(top, `at ${width}`).toBeGreaterThanOrEqual(labels[i]![1]! - 0.5);
    }
  }
  // One skill alone: its largest figure comes close to the top of the scale.
  page = await freshPage(page);
  await page.goto("/trends?data=sweden&skills=kubernetes&view=month");
  await expect(page.locator('[data-point="kubernetes"]')).toBeVisible();
  const plot = (await page.locator('[data-line="kubernetes"]').boundingBox())!;
  const point = (await page.locator('[data-point="kubernetes"]').boundingBox())!;
  expect((point.y + point.height / 2 - plot.y) / plot.height).toBeLessThan(0.2);
});

test("has no upright page rule", async ({ page }) => {
  await page.goto("/trends?data=sweden");
  const rules = await page.evaluate(() =>
    [...document.querySelectorAll("#main, #main *")]
      .filter((el) => {
        const style = getComputedStyle(el, "::before");
        return style.display !== "none" && style.content !== "none" && style.width === "1.5px";
      })
      .map((el) => el.tagName),
  );
  expect(rules).toEqual([]);
});

test("reads out a month by arrow keys and buttons", async ({ page }) => {
  await open(page, "/trends?data=sweden&all=1");
  const readout = page.getByRole("region", { name: /^[A-Z][a-z]{2} \d{4}$/ });
  const before = await slider(page).getAttribute("aria-valuetext");
  await slider(page).press("Home");
  await expect(readout.getByRole("heading")).toHaveText("Jan 2016");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Jan 2016, complete texts/);
  await expect(slider(page)).not.toHaveAttribute("aria-valuetext", before!);
  await slider(page).press("PageUp");
  await expect(readout.getByRole("heading")).toHaveText("Jan 2017");
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(readout.getByRole("heading")).toHaveText("Feb 2017");
  await slider(page).press("End");
  await expect(page.getByTestId("month-status")).toContainText("shares are minimums");
});

test("reads out the month under the pointer or finger", async ({ page }) => {
  await open(page);
  const box = (await slider(page).boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + box.height / 2);
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Jan 2016/);
  // The last lost stretch is closed up: its latest month is its last pixel and a half.
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Sep 2026/);
});

test("adds and removes skills, and keeps them in the URL", async ({ page }) => {
  await open(page, "/trends?data=sweden&skills=python&view=month");
  await expect(chips(page)).toHaveCount(1);
  const box = page.getByRole("combobox", { name: "Add a skill" });
  await box.click();
  await box.pressSequentially("Docker");
  await page.getByRole("option", { name: /^Docker/ }).click();
  await expect(page).toHaveURL(/skills=python,docker/);
  await expect(page.locator('[data-end-label="docker"]')).toBeVisible();
  await expect(page.locator('tr[data-skill="docker"]')).toContainText("%");

  await page.reload();
  await expect(chips(page)).toHaveCount(2);
  await expect(async () => {
    await page.getByRole("button", { name: "Remove Python", exact: true }).click();
    await expect(chips(page)).toHaveCount(1, { timeout: 500 });
  }).toPass();
  await expect(page).toHaveURL(/skills=docker&view=month$/);
});

test("stops at six skills", async ({ page }) => {
  await page.goto("/trends?data=sweden&skills=java,python,react,docker,linux,typescript,go");
  await expect(chips(page)).toHaveCount(6);
  await expect(page.getByText("Six skills is the most.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Add a skill" })).toHaveCount(0);
});

test("picks a period", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "2016 to 2019" }).click();
  await expect(page).toHaveURL(/to=2019-12/);
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "47");
  await expect(page.locator('path[data-status="partial"]')).toHaveCount(0);
  await expect(page.locator("[data-band-label]")).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);
  // Dates of one's own are set from all months.
  await expect(page.getByRole("combobox", { name: "From", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "All months" }).click();
  // Only months that can be plotted are offered; with the minimums drawn, every month.
  const offered = page.getByRole("combobox", { name: "To", exact: true }).locator("option");
  await expect(offered).toHaveCount(53);
  await expect(page.getByRole("combobox", { name: "To", exact: true })).toHaveValue("2022-12");
  await page.getByRole("switch").click();
  await expect(offered).toHaveCount(129);
  await page.getByRole("switch").click();
  await expect(offered).toHaveCount(53);
  await page.getByRole("combobox", { name: "From", exact: true }).selectOption("2019-01");
  // Drawn before the other end is chosen: the address changes first, and To keeps the From shown.
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "92");
  await page.getByRole("combobox", { name: "To", exact: true }).selectOption("2019-12");
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "11");
  await page.getByRole("button", { name: "Aug–Dec 2022" }).click();
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "4");
  await page.getByRole("button", { name: "All months" }).click();
  await expect(page).toHaveURL(/\/trends\?data=sweden&view=month$/);
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "128");
  await page.getByRole("button", { name: "By period" }).click();
  await expect(page).toHaveURL(/\/trends\?data=sweden$/);
  await expect(slider(page)).toHaveCount(0);
});

test("keeps the choice when coming back", async ({ page }) => {
  await open(page, "/trends?data=sweden&skills=python&view=month");
  await page.getByRole("button", { name: "2016 to 2019" }).click();
  await page.getByRole("link", { name: "Stackgap", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(chips(page)).toHaveCount(1);
  await expect(slider(page)).toHaveAttribute("aria-valuemax", "47");
});

test("offers the chart as a table and as CSV", async ({ page, request }) => {
  await open(page, "/trends?data=sweden&skills=react,go&from=2022-08&to=2023-02");
  await page.getByText("Every month as a table").click();
  const table = page.getByRole("region", { name: "Monthly shares" });
  await expect(table.getByRole("row", { name: /^Dec 2022 complete/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /^Jan 2023 incomplete/ })).toBeVisible();

  const href = await page.getByRole("link", { name: "CSV of these skills" }).getAttribute("href");
  const csv = await (await request.get(href!)).text();
  expect(csv.split("\r\n")[0]).toBe("month,skill,status,ads,total_ads,raw_ads,share,reason");
  expect(csv).toMatch(/\n2023-01,react,partial,\d+,\d+,\d+,0\.\d+,.*sentences/);
  await expect(page.getByRole("link", { name: "CSV of everything" })).toHaveAttribute(
    "href",
    "/trends.csv?data=sweden",
  );
});

test("puts a riser on the chart without moving, and takes it off again", async ({ page }) => {
  await open(page, "/trends?data=sweden&view=month&skills=java");
  const add = page.getByRole("button", { name: /^Add to chart: / }).first();
  // The control's name may end in what the dot says of the skill; the chip has the skill alone.
  const name = (await add.getAttribute("aria-label"))!.replace(/^Add to chart: /, "");
  const skill = name.split(", ")[0]!;
  await add.scrollIntoViewIfNeeded();
  const at = () => page.evaluate(() => scrollY);
  const before = await at();
  const place = (await add.boundingBox())!.x;
  await add.click();
  const toggle = page.getByRole("button", { name: `In chart: ${name}` });
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  // The same control, where it was.
  expect((await toggle.boundingBox())!.x).toBe(place);
  await expect(page.getByRole("button", { name: `Remove ${skill}`, exact: true })).toBeVisible();
  expect(Math.abs((await at()) - before)).toBeLessThan(5);
  await toggle.click();
  await expect(page.getByRole("button", { name: `Add to chart: ${name}` })).toBeFocused();
  await expect(page.getByRole("button", { name: `Remove ${skill}`, exact: true })).toHaveCount(0);
});

test("keeps a row in the chart as tall as the others, its bar ending at the arrowhead", async ({
  page: opened,
}) => {
  let page = opened;
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto("/trends?data=sweden&skills=java,python&view=month");
    const rows = page.locator("#movers li");
    await expect(rows.first()).toBeVisible();
    const heights = await rows.evaluateAll((all) =>
      all.map((li) => Math.round(li.getBoundingClientRect().height)),
    );
    // A long name may take two lines; the controls add nothing.
    for (const slug of ["java", "python"]) {
      const own = await page.locator(`[data-mover="${slug}"]`).boundingBox();
      expect(Math.round(own!.height), `${slug} at ${width}`).toBe(Math.min(...heights));
    }
    // One control a row, all in one place, each big enough for a finger.
    const boxes = await page.locator("#movers li button").evaluateAll((all) =>
      all.map((b) => {
        const { x, width: w, height: h } = b.getBoundingClientRect();
        return { x: Math.round(x), small: Math.min(w, h) < 44 };
      }),
    );
    expect(boxes).toHaveLength(await rows.count());
    expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
    expect(boxes.filter((b) => b.small)).toEqual([]);
    // [bar start, bar end, head left, head right] of a rise and of a fall.
    for (const [slug, up] of [
      ["python", true],
      ["java", false],
    ] as const) {
      const [bar, head] = await page
        .locator(`[data-mover="${slug}"] > span[aria-hidden]`)
        .first()
        .evaluate((track) =>
          [track.firstElementChild!, track.lastElementChild!].map((el) => {
            const box = el.getBoundingClientRect();
            return { left: box.left, right: box.right };
          }),
        );
      const gap = up ? bar!.right - head!.left : head!.right - bar!.left;
      expect(Math.abs(gap), `${slug} at ${width}`).toBeLessThanOrEqual(1);
    }
  }
});

test("says so when a line cannot be loaded, and retries", async ({ page }) => {
  await open(page, "/trends?data=sweden&view=month&skills=java");
  await page.route("**/api/graphql", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page
    .getByRole("button", { name: /^Add to chart: / })
    .first()
    .click();
  const alert = page.getByRole("alert").filter({ hasText: "A line did not load." });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/graphql");
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-end-label]")).toHaveCount(2);
});

test("leads a phone from a toggle to the chart, and gets out of the way", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/trends?data=sweden&skills=java,python,aws,react,docker");
  // A row far enough down the table that the chart, above it, is off the screen: the last one
  // that is not on the chart.
  const row = page.locator("#movers li").filter({ has: page.locator('[aria-pressed="false"]') });
  const slug = (await row.last().getAttribute("data-mover"))!;
  const toggle = page.locator(`[data-mover="${slug}"] button`);
  const name = (await page.locator(`[data-mover="${slug}"] [data-name]`).textContent())!;
  const notice = page.getByTestId("chart-notice");
  const link = notice.getByRole("link", { name: "View chart" });
  await expect(notice).toHaveCount(0);
  // At the foot of the screen, where the bar would be: it keeps clear.
  await toggle.evaluate((el) => el.scrollIntoView({ block: "end" }));
  const top = () => toggle.evaluate((el) => el.getBoundingClientRect().top);
  const before = await top();
  await expect(async () => {
    if ((await toggle.getAttribute("aria-pressed")) === "false") await toggle.click();
    await expect(notice).toHaveText(`${name} added. The chart is full. View chart`, {
      timeout: 500,
    });
  }).toPass();
  // Said politely: the bar is the content of a status region that was there before it.
  await expect(page.getByRole("status").filter({ hasText: "View chart" })).toHaveCount(1);
  // The chart above grew a line: the row stays where it was, to the whole pixel a page scrolls by.
  expect(await top()).toBeCloseTo(before, 0);
  const clear = async () => {
    const bar = (await notice.boundingBox())!;
    const used = (await toggle.boundingBox())!;
    return bar.y + bar.height <= used.y || bar.y >= used.y + used.height;
  };
  expect(await clear()).toBe(true);
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await link.click();
  await expect(page.locator("#chart")).toBeFocused();
  await expect(page.locator("[data-frame]")).toBeInViewport({ ratio: 0.9 });
  await expect(notice).toHaveCount(0);
  // Back up and off again; scrolling to the chart by hand also ends the bar.
  await toggle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await toggle.click();
  await expect(notice).toHaveText(`${name} removed. View chart`);
  expect(await clear()).toBe(true);
  await page.locator("#chart").evaluate((el) => el.scrollIntoView());
  await expect(notice).toHaveCount(0);
});

test("shows the toggle's bar small, bottom right, on a wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/trends?data=sweden");
  const toggle = page.locator('[data-mover="kubernetes"] button');
  await expect(async () => {
    await toggle.click({ timeout: 500 });
    await expect(page.getByTestId("chart-notice")).toBeAttached({ timeout: 500 });
  }).toPass();
  const notice = page.getByTestId("chart-notice");
  await expect(notice).toBeVisible();
  const box = (await notice.boundingBox())!;
  expect(box.width).toBeLessThan(480);
  expect(box.x + box.width).toBeGreaterThan(1440 - 40);
  expect(box.y + box.height).toBeGreaterThan(900 - 40);
  await notice.getByRole("link", { name: "View chart" }).click();
  await expect(page.locator("[data-frame]")).toBeInViewport({ ratio: 0.9 });
  await expect(notice).toHaveCount(0);
});

test("fits a phone, with targets a finger can hit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  // No column beside the introduction; today's shares end the chart.
  const intro = (await page.getByTestId("lead").boundingBox())!;
  expect(intro.width).toBeGreaterThan(340);
  await expect(page.locator("[data-live]")).toBeVisible();
  const small = await page.locator("main").evaluate((main) =>
    [...main.querySelectorAll("button, select, summary, input, a")]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ text: el.textContent, h: el.getBoundingClientRect().height }))
      .filter((el) => el.h < 44),
  );
  expect(small).toEqual([]);
});

const keep = (
  target: import("@playwright/test").Page | import("@playwright/test").BrowserContext,
  skills: string[],
) =>
  target.addInitScript(
    (saved) => localStorage.setItem("stackgap:simulator:v1", saved),
    JSON.stringify({ v: 1, skills }),
  );

test("starts the chart from a visitor's own skills, without moving the page", async ({
  page: opened,
}) => {
  let page = opened;
  await inEveryContext(page.context(), (context) =>
    keep(context, ["react", "docker", "python", "go"]),
  );
  for (const width of [390, 1440]) {
    page = await freshPage(page);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      // WebKit reports no layout shifts: the places of what lies under the line are compared.
      addEventListener("DOMContentLoaded", () => {
        const top = (selector: string) =>
          document.querySelector(selector)!.getBoundingClientRect().top + scrollY;
        Object.assign(window, {
          served: [top("#timeline"), top('[aria-label="Choose what to compare"]')],
        });
      });
    });
    await page.goto("/trends?data=sweden");
    const whose = page.getByTestId("whose");
    await expect(whose).toHaveText("Your skills. Show the default");
    await expect(chips(page)).toHaveCount(3);
    for (const name of ["React", "Docker", "Python"]) {
      await expect(page.getByRole("button", { name: `Remove ${name}`, exact: true })).toBeVisible();
    }
    await expect(page.locator('[data-mover="python"] [data-mine]')).toHaveText("in my skills: ");
    await expect(page.locator("[data-mine-key]")).toHaveText(["in my skills"]);
    const [served, now] = await page.evaluate(() => [
      (window as unknown as { served: number[] }).served,
      ["#timeline", '[aria-label="Choose what to compare"]'].map(
        (s) => document.querySelector(s)!.getBoundingClientRect().top + scrollY,
      ),
    ]);
    expect(Math.abs(now![1]! - now![0]! - (served![1]! - served![0]!)), `at ${width}`).toBeLessThan(
      2,
    );
  }
  await page.getByRole("button", { name: "Show the default" }).click();
  await expect(page).toHaveURL(/skills=kubernetes,java,python/);
  for (const name of ["Kubernetes", "Java", "Python"]) {
    await expect(page.getByRole("button", { name: `Remove ${name}`, exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Show yours" }).click();
  await expect(page).toHaveURL(/\/trends\?data=sweden$/);
});

test("lets an address that names skills win, and keeps the visitor's own as they were", async ({
  page,
}) => {
  await keep(page, ["react", "docker"]);
  await page.goto("/trends?data=sweden&skills=java");
  await expect(chips(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Show yours" })).toBeVisible();
  await expect(page).toHaveURL(/skills=java/);
  expect(await page.evaluate(() => localStorage.getItem("stackgap:simulator:v1"))).toBe(
    JSON.stringify({ v: 1, skills: ["react", "docker"] }),
  );
});

for (const width of [320, 390, 1440]) {
  test(`lets no value cover another word or a mark, for one to six skills at ${width}`, async ({
    page: opened,
  }) => {
    let page = opened;
    await wideFallback(page);
    await page.setViewportSize({ width, height: 900 });
    const all = ["infrastructure-as-code", "java", "python", "kubernetes", "aws", "react"];
    for (const n of [1, 2, 3, 4, 5, 6]) {
      page = await freshPage(page);
      await page.goto(`/trends?data=sweden&skills=${all.slice(0, n).join(",")}`);
      await expect(page.locator("[data-mark]")).toHaveCount(6 * n);
      const clashes = await page.locator("[data-periods]").evaluate((chart) => {
        const boxes = (selector: string) =>
          [...chart.querySelectorAll(selector)]
            .filter((el) => el.checkVisibility())
            .map((el) => ({ text: el.textContent || "mark", box: el.getBoundingClientRect() }));
        const labels = boxes("[data-value-label], [data-period]");
        const marks = boxes("[data-mark] svg");
        const frame = chart.querySelector("[data-frame]")!.getBoundingClientRect();
        const found: string[] = [];
        for (const [i, a] of labels.entries()) {
          if (a.box.left < frame.left - 0.5 || a.box.right > frame.right + 0.5) {
            found.push(`${a.text} leaves the frame`);
          }
          for (const b of [...labels.slice(i + 1), ...marks]) {
            const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
            const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
            if (across > 0.5 && down > 0.5) found.push(`${a.text} on ${b.text}`);
          }
        }
        return found;
      });
      expect(clashes, `${n} skills at ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });
}

test("keeps the longest values inside the frame on the narrowest phone", async ({ page }) => {
  await wideFallback(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/trends?data=sweden&skills=infrastructure-as-code,java,python");
  await expect(page.locator("[data-mark]")).toHaveCount(18);
  // Longer than any share can be written, at both ends of every line.
  await page.locator("[data-end]").evaluateAll((all) => {
    for (const el of all) el.querySelector("[data-metric]")!.textContent = "100.0%";
  });
  await expect(async () => {
    const out = await page.locator("[data-periods]").evaluate((chart) => {
      const frame = chart.querySelector("[data-frame]")!.getBoundingClientRect();
      const marks = [...chart.querySelectorAll("[data-mark] svg")].map((m) =>
        m.getBoundingClientRect(),
      );
      return [...chart.querySelectorAll("[data-end]")]
        .map((el) => el.getBoundingClientRect())
        .filter(
          (a) =>
            a.left < frame.left ||
            a.right > frame.right ||
            marks.some(
              (b) =>
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5,
            ),
        ).length;
    });
    expect(out).toBe(0);
  }).toPass();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("writes only the first and last values when more than three lines share the columns", async ({
  page: opened,
}) => {
  let page = opened;
  await blockWebFont(page.context());
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto("/trends?data=sweden&skills=kubernetes,java,python,aws,react");
    await expect(page.locator("[data-mark]")).toHaveCount(30);
    await expect(page.locator("[data-value-label]:visible")).toHaveCount(10);
    // A wide chart names each line at its end, inside the frame.
    const names = page.locator("[data-end-name]:visible");
    await expect(names).toHaveCount(width > 390 ? 5 : 0);
    const frame = (await page.locator("[data-frame]").boundingBox())!;
    for (const name of await names.all()) {
      const box = (await name.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
    }
  }
});

test("keeps today's names whole inside the frame, long ones on a second line", async ({
  page: opened,
}) => {
  let page = opened;
  await blockWebFont(page.context());
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    page = await freshPage(page);
    await page.goto(
      "/trends?data=sweden&view=month&skills=azure,infrastructure-as-code,test-automation,java,python,kubernetes",
    );
    await expect(page.locator("[data-end-label]").first()).toBeVisible();
    const frame = (await page.locator("[data-frame]").boundingBox())!;
    const labels = await page.locator("[data-end-label]").evaluateAll((all) =>
      all
        .map((el) => {
          const box = el.getBoundingClientRect();
          const words = [...el.children].map((c) => c.getBoundingClientRect());
          return {
            name: el.textContent!,
            top: box.top,
            bottom: box.bottom,
            right: Math.max(...words.map((w) => w.right)),
            cut: [...el.children].some((c) => c.scrollWidth > c.clientWidth + 1),
          };
        })
        .sort((a, b) => a.top - b.top),
    );
    expect(labels).toHaveLength(6);
    for (const [i, label] of labels.entries()) {
      const at = `${label.name} at ${width}`;
      expect(label.cut, at).toBe(false);
      expect(label.right, at).toBeLessThanOrEqual(frame.x + frame.width);
      expect(label.top, at).toBeGreaterThanOrEqual(frame.y - 0.5);
      expect(label.bottom, at).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
      if (i) expect(label.top, at).toBeGreaterThanOrEqual(labels[i - 1]!.bottom - 0.5);
    }
  }
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [390, 1440]) {
    test(`passes axe at ${width}, ${scheme}, with a skill toggled`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await open(page, "/trends?data=sweden&all=1");
      const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
      const found = await new AxeBuilder(options).analyze();
      const bad = found.violations.filter((v) => /serious|critical/.test(v.impact ?? ""));
      expect(bad.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    });
  }
}

test("marks the example's skills with the field's dot, in the table alone", async ({ page }) => {
  await page.goto("/trends?data=sweden");
  await expect(page.locator("[data-mine-key]")).toHaveText(["in the example"]);
  const movers = await page
    .locator("[data-mover]")
    .evaluateAll((all) =>
      all.map((li) => [li.getAttribute("data-mover")!, !!li.querySelector("[data-mine]")] as const),
    );
  expect(movers).toEqual(movers.map(([slug]) => [slug, EXAMPLE_SKILLS.includes(slug)]));
  expect(movers.some(([, dotted]) => dotted)).toBe(true);
  // A chip has its line's mark, and no second one beside it.
  await expect(chips(page)).not.toHaveCount(0);
  await expect(page.locator('ul[aria-label="Skills on the chart"] [data-mine]')).toHaveCount(0);
});

test("never shows the example's dots to a visitor with skills of their own", async ({ page }) => {
  await keep(page, ["kubernetes"]);
  await page.addInitScript(() => {
    // Every dot that is ever painted, from the server's HTML on.
    const seen = new Set<string>();
    Object.assign(window, { dotted: seen });
    const look = () => {
      for (const dot of document.querySelectorAll("[data-mover] [data-mine]")) {
        if (getComputedStyle(dot).visibility === "visible") {
          seen.add(dot.closest("[data-mover]")!.getAttribute("data-mover")!);
        }
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto("/trends?data=sweden");
  await expect(page.locator('[data-mover="kubernetes"] [data-mine]')).toBeVisible();
  await expect(page.locator("[data-mover] [data-mine]")).toHaveCount(1);
  // Once seen it stays in the set: a dot of the example's, ever painted, would fail this.
  await expect
    .poll(() => page.evaluate(() => [...(window as unknown as { dotted: Set<string> }).dotted]))
    .toEqual(["kubernetes"]);
});
