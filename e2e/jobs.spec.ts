import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const rows = (page: Page) => page.getByTestId("job-list").getByRole("listitem");
const titles = (page: Page) => rows(page).getByRole("heading", { level: 2 });

/** The company of the first row: a search that is sure to find something. */
async function firstCompany(page: Page) {
  const line = rows(page).first().locator("p[data-number-source=ad] span").first();
  return (await line.innerText()).trim();
}

/** Waits until the page is interactive: a skill stored in the browser would be read by now. */
async function ready(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: /ads pass|ad passes/ })).toBeAttached();
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the list is there and the filters work as a plain form", async ({ page }) => {
    await page.goto("/jobs");
    await expect(titles(page).first()).toBeVisible();
    const company = await firstCompany(page);
    await page.getByRole("searchbox", { name: "Title or company" }).fill(company);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/[?&]q=/);
    await expect(rows(page).first()).toContainText(company);
    await expect(page.getByRole("button", { name: /^Saved?:/ })).toHaveCount(0);
  });
});

test("filters live in the address and come back with the back button", async ({ page }) => {
  await page.goto("/jobs");
  await ready(page);
  await page.getByRole("combobox", { name: "Source", exact: true }).selectOption("ashby");
  await expect(page).toHaveURL(/[?&]source=ashby/);
  await expect(rows(page).first()).toContainText("Ashby");
  await expect(rows(page).filter({ hasNotText: "Ashby" })).toHaveCount(0);

  await page
    .getByRole("combobox", { name: "Asks for", exact: true })
    .selectOption({ label: "Python" });
  await expect(page).toHaveURL(/[?&]asks=python/);
  await expect(rows(page).filter({ hasNotText: "Python" })).toHaveCount(0);

  await page.goBack();
  await expect(page).not.toHaveURL(/asks=/);
  await expect(page.getByRole("combobox", { name: "Source", exact: true })).toHaveValue("ashby");

  await page.getByRole("link", { name: "Clear all filters" }).click();
  await expect(page).toHaveURL(/\/jobs$/);
});

test("a search that matches nothing says so", async ({ page }) => {
  await page.goto("/jobs?q=zzqqxx-no-such-ad");
  await expect(
    page.getByRole("heading", { name: "No live ad matches these filters" }),
  ).toBeVisible();
});

test("a visitor's own skills decide the numbers", async ({ page }) => {
  await page.goto("/jobs?skills=python,linux,kubernetes");
  await expect(page.getByText(/^Your skills: /)).toContainText("Kubernetes");
  await ready(page);
  await expect(page).toHaveURL(/\/jobs$/);
  await page.getByRole("checkbox", { name: "Only ads I match" }).check();
  await expect(rows(page).first()).toContainText("you match this ad");
  await expect(rows(page).filter({ hasText: "below the 70% line" })).toHaveCount(0);
});

/** Loads a second page of the list and opens an ad from it; returns the way to check the place. */
async function openFromSecondPage(page: Page) {
  await page.goto("/jobs?sort=newest");
  await ready(page);
  const first = await rows(page).count();
  await page.getByRole("button", { name: "Show more" }).scrollIntoViewIfNeeded();
  await expect.poll(() => rows(page).count()).toBeGreaterThan(first);

  const target = titles(page)
    .nth(first + 2)
    .getByRole("link");
  await target.scrollIntoViewIfNeeded();
  await expect(target).not.toHaveText("");
  const title = ((await target.textContent()) ?? "").trim();
  const top = () => target.evaluate((link) => link.getBoundingClientRect().top);
  const before = await top();
  const scrolled = await page.evaluate(() => window.scrollY);
  await target.click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  return async () => {
    await expect(page).toHaveURL(/\/jobs\?sort=newest$/);
    await expect(titles(page).nth(first + 2)).toHaveText(title);
    await expect(titles(page).nth(first + 2)).toBeInViewport();
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(50);
    await expect
      .poll(() => page.evaluate((y) => Math.abs(window.scrollY - y), scrolled))
      .toBeLessThan(200);
  };
}

/** The ad's own link back to the list; the header has a link of the same name. */
const backLink = (page: Page) => page.getByRole("main").getByRole("link", { name: "Jobs" });

test("more ads load, and going back from an ad keeps the place", async ({ page }) => {
  const expectSamePlace = await openFromSecondPage(page);
  await backLink(page).click();
  await expectSamePlace();
});

test("the browser's back button keeps the place too", async ({ page }) => {
  const expectSamePlace = await openFromSecondPage(page);
  await page.goBack();
  await expectSamePlace();
});

// A reload drops everything the page held in memory, as a failed client navigation would.
for (const way of ["the back link", "the back button"] as const) {
  test(`after a full load of the ad, ${way} still returns to the place`, async ({ page }) => {
    const expectSamePlace = await openFromSecondPage(page);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (way === "the back link") await backLink(page).click();
    else await page.goBack();
    await expectSamePlace();
  });
}

test("an ad shows its skills, evidence, source and original", async ({ page }) => {
  // A stack without Java, so that there is a skill to add.
  await page.goto("/jobs?sort=newest&asks=java&skills=linux");
  await ready(page);
  const link = titles(page).first().getByRole("link");
  const title = await link.innerText();
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Java", exact: true })).toBeVisible();
  await expect(page.locator("blockquote").first()).not.toBeEmpty();
  await expect(page.getByRole("link", { name: /opens in a new tab/ })).toHaveAttribute(
    "rel",
    /noopener/,
  );
  await expect(page.getByRole("heading", { level: 2, name: "About this ad" })).toBeVisible();

  const add = page.getByRole("button", { name: "Add to my skills: Java", exact: true });
  const remove = page.getByRole("button", { name: "Remove Java from my skills", exact: true });
  await add.click();
  await expect(remove).toBeFocused();
  const held = page.getByRole("region", { name: "Your skills in this ad" });
  await expect(held.getByRole("heading", { level: 3, name: "Java", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo skill change" }).click();
  await expect(add).toBeVisible();
});
test("an unknown ad is a 404 with a way back", async ({ page }) => {
  const response = await page.goto("/jobs/greenhouse%3Ano-such-ad");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "No such job" })).toBeVisible();
  await expect(page.getByRole("link", { name: "See live ads" })).toBeVisible();
});

test("on a phone rows take the full width and nothing runs past the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  await ready(page);
  const row = rows(page).first();
  const save = row.getByRole("button", { name: /^Saved?:/ });
  const box = (await save.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeLessThan(60);
  expect(box.height).toBeGreaterThanOrEqual(44);
  // The rows' text reaches past the line: there is no rail beside it.
  const text = (await row.locator("p[data-number-source=ad]").boundingBox())!;
  const list = (await page.getByTestId("job-list").boundingBox())!;
  expect(text.x + text.width).toBeGreaterThan(list.x + list.width * 0.75);
  await expect(row).toContainText(/\d+ of \d+ skills/);
  const withBar = rows(page).filter({ has: page.locator("[data-bar]") });
  await page.goto("/jobs?sort=newest");
  await ready(page);
  await expect(withBar.first().locator("[data-block]").first()).toBeVisible();
  await page.goto("/jobs");
  await ready(page);

  await titles(page).first().getByRole("link").click();
  await expect(page.getByRole("heading", { level: 2, name: "About this ad" })).toBeVisible();
  await expect(page.getByRole("main").getByText("70%", { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return [...document.querySelectorAll("main p, main data, main h1, main a, main button")]
      .filter((e) => e.getBoundingClientRect().right > width + 0.5)
      .map((e) => e.textContent);
  });
  expect(overflow).toEqual([]);
});

/**
 * Texts of a row that the line runs through. Beside a right column the line runs the whole row,
 * so no text may cross it. A phone row covers the page's rule: there it is the figure's text that
 * keeps to one side, and nothing may touch the tick on the bar.
 */
function struckThrough(row: Locator, wholeRow: boolean) {
  return row.evaluate((li, wholeRow) => {
    const tick = li.querySelector("[data-rule]")!.getBoundingClientRect();
    const x = tick.x + tick.width / 2;
    const struck: string[] = [];
    const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement!;
      if (!node.textContent!.trim() || parent.getBoundingClientRect().width <= 1) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // A name in a row's bar sits on its block, which covers the line: only the marks count.
      const inBlock = parent.closest("[data-block-name]");
      const marks = [...li.querySelectorAll("[data-mark]")].map((m) => m.getBoundingClientRect());
      for (const box of range.getClientRects()) {
        if (inBlock) {
          const marked = marks.some(
            (m) =>
              box.left < m.right && box.right > m.left && box.top < m.bottom && box.bottom > m.top,
          );
          if (marked) struck.push(node.textContent!);
          continue;
        }
        const crosses = box.left < x && box.right > x;
        const onTick = crosses && box.top < tick.bottom && box.bottom > tick.top;
        if (onTick || (crosses && (wholeRow || parent.closest("[data-figure]")))) {
          struck.push(node.textContent!);
        }
      }
    }
    return struck;
  }, wholeRow);
}

for (const width of [1440, 390]) {
  test(`the line runs through no text of a row just over it, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?sort=newest&min=70");
    await ready(page);
    const near = rows(page).filter({
      has: page.locator("[data-figure] data", { hasText: /^7[0-8]%$/ }),
    });
    await expect(async () => {
      if ((await near.count()) === 0) {
        await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
      }
      expect(await near.count()).toBeGreaterThan(0);
    }).toPass();
    for (const row of await near.all()) {
      expect(await struckThrough(row, width >= 640)).toEqual([]);
    }
  });
}

test("with only the ads over the line, the number of the others still shows", async ({ page }) => {
  await page.goto("/jobs");
  await ready(page);
  const short = page.locator('main [data-metric="jobs.count"]').first();
  const all = await short.getAttribute("data-value");
  await page.getByRole("checkbox", { name: "Only ads I match" }).check();
  await expect(page.getByText("line, hidden")).toBeVisible();
  await expect(short).toHaveAttribute("data-value", all!);
  await page.reload();
  await expect(short).toHaveAttribute("data-value", all!);
});

test("an ad that repeats an earlier one says so, and is still counted", async ({ page }) => {
  await page.goto("/jobs?sort=newest");
  await ready(page);
  const note = rows(page).getByText("Same employer, title and skills as an ad above.");
  await expect(async () => {
    if ((await note.count()) === 0) {
      await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
    }
    expect(await note.count()).toBeGreaterThan(0);
  }).toPass();
  const row = rows(page)
    .filter({ has: page.getByText("as an ad above") })
    .first();
  const title = await row.getByRole("heading", { level: 2 }).innerText();
  expect(await titles(page).filter({ hasText: title }).count()).toBeGreaterThan(1);
});

test("one ad is an ad, not ads", async ({ page }) => {
  const found = await page.request.post("/api/graphql", {
    data: { query: "{ jobs(sort: NEWEST, first: 50) { edges { node { company } } } }" },
  });
  const names: string[] = (await found.json()).data.jobs.edges.map(
    (e: { node: { company: string } }) => e.node.company,
  );
  let single: string | undefined;
  for (const name of names) {
    const res = await page.request.post("/api/graphql", {
      data: {
        query: "query($q: String) { jobs(filter: { q: $q }) { totalCount } }",
        variables: { q: name },
      },
    });
    if ((await res.json()).data.jobs.totalCount === 1) {
      single = name;
      break;
    }
  }
  expect(single).toBeDefined();
  await page.goto(`/jobs?q=${encodeURIComponent(single!)}`);
  await ready(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "filters" })).toContainText(
    "1 ad passes the filters",
  );
  await expect(page.getByRole("main")).not.toContainText(/(^|[^\d,])1 ads/);
});

for (const [width, height, atLeast] of [
  [1440, 900, 6],
  [390, 844, 4],
] as const) {
  test(`${atLeast} ads or more fit on a ${width} by ${height} screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/jobs?sort=newest");
    await ready(page);
    // On a phone the count is taken after a short scroll, with the list at the top.
    if (width < 640) {
      await page.getByTestId("job-list").evaluate((list) => list.scrollIntoView());
    }
    const whole = await rows(page).evaluateAll(
      (items) =>
        items.filter((li) => {
          const box = li.getBoundingClientRect();
          return box.top >= -1 && box.bottom <= window.innerHeight + 1;
        }).length,
    );
    expect(whole).toBeGreaterThanOrEqual(atLeast);
    // Save stays a touch target, and the bar stays slim.
    const first = rows(page).first();
    const save = (await first.getByRole("button", { name: /^Saved?:/ }).boundingBox())!;
    expect(Math.min(save.width, save.height)).toBeGreaterThanOrEqual(44);
    const bar = (await page.locator("[data-testid=job-list] [data-bar]").first().boundingBox())!;
    expect(bar.height).toBeLessThanOrEqual(width >= 1024 ? 24 : 6);
  });
}

/** The ad with the most skills that the list can reach: the hardest one to label. */
async function adWithMostSkills(page: Page) {
  const res = await page.request.post("/api/graphql", {
    data: {
      query: `{ jobs(sort: NEWEST, first: 50) {
        edges { node { id skills { name } } } } }`,
    },
  });
  const { data } = await res.json();
  const nodes: { id: string; skills: { name: string }[] }[] = data.jobs.edges.map(
    (e: { node: unknown }) => e.node,
  );
  return nodes.sort((a, b) => b.skills.length - a.skills.length)[0]!;
}

test("on a phone every skill of a long ad is named in full, clear of the line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  const ad = await adWithMostSkills(page);
  expect(ad.skills.length).toBeGreaterThanOrEqual(11);
  await page.goto(`/jobs/${encodeURIComponent(ad.id)}`);
  const bar = page.locator("[data-bar]");
  await expect(bar.locator("[data-block]")).toHaveCount(ad.skills.length);
  const legend = page.locator("[data-legend]");
  await expect(legend.getByRole("listitem", { includeHidden: true })).toHaveCount(ad.skills.length);
  const faults = await legend.evaluate((list) => {
    const rule = document.querySelector("[data-bar] [data-rule]")!.getBoundingClientRect();
    return [...list.querySelectorAll("li > span:last-child")]
      .filter((e) => {
        // The line ends below the bar: names under it may use the full width.
        const box = e.getBoundingClientRect();
        const crossed = box.right > rule.x && box.left < rule.x && box.top < rule.bottom;
        return crossed || e.scrollWidth > e.clientWidth;
      })
      .map((e) => e.textContent);
  });
  expect(faults).toEqual([]);
  await expect(bar.getByText("70%")).toBeVisible();
});

test("every row has one format and a bar, full when nothing is missing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs");
  await ready(page);
  const full = rows(page)
    .filter({ has: page.locator('[data-figure] data[data-value="100"]') })
    .first();
  await expect(full.locator("[data-figure] > :first-child")).toHaveText("100%");
  await expect(full.locator("[data-figure]")).toContainText(/(\d+) of \1 skills/);
  await expect(full.locator("[data-bar]")).toHaveCount(1);
  await expect(full.locator('[data-bar] [data-block="missing"]')).toHaveCount(0);
  const at = async (row: Locator) =>
    (await row.locator("[data-figure] > :first-child").boundingBox())!.x;
  const x = await at(full);
  await page.goto("/jobs?sort=newest");
  await ready(page);
  const short = rows(page).filter({ hasText: "match, below the 70% line" }).first();
  await expect(short.locator("[data-bar]")).toHaveCount(1);
  expect(await at(short)).toBeCloseTo(x, 0);
});

/**
 * Faults of the labels on the ad's bar and in its legend: cut, off the middle of their block, or
 * touched by the line's marks, and blocks that show neither a name nor a number.
 */
function labelFaults(page: Page) {
  return page.locator("main").evaluate((main) => {
    const marks = [...main.querySelectorAll("[data-bar] [data-mark]")].map((mark) =>
      mark.getBoundingClientRect(),
    );
    const shown = (e: Element) => getComputedStyle(e).display !== "none";
    const faults: string[] = marks.length === 2 ? [] : [`${marks.length} marks of the line`];
    for (const e of main.querySelectorAll(
      "[data-block-name], [data-block-number], [data-legend] li > span",
    )) {
      if (!shown(e) || !e.textContent) continue;
      const box = e.getBoundingClientRect();
      const touched = marks.some(
        (mark) =>
          box.left < mark.right &&
          box.right > mark.left &&
          box.top < mark.bottom &&
          box.bottom > mark.top,
      );
      const block = e.closest("[data-block]")?.getBoundingClientRect();
      // The block's own gap to the next is not part of its middle.
      const off = block
        ? Math.abs(box.left + box.width / 2 - (block.left + block.width / 2)) > 1.5
        : false;
      if (touched || off || e.scrollWidth > e.clientWidth + 1) faults.push(e.textContent);
    }
    // One way for the whole bar: all names, or all numbers, or (thin blocks only) neither.
    const blocks = [...main.querySelectorAll("[data-bar] [data-block]")];
    const count = (selector: string) => [...main.querySelectorAll(selector)].filter(shown).length;
    const names = count("[data-bar] [data-block-name]");
    const numbers = count("[data-bar] [data-block-number]");
    const chips = count("[data-legend] [data-chip]");
    const headings = count("[data-legend] [data-group-name]");
    const thinnest = Math.min(...blocks.map((b) => b.getBoundingClientRect().width));
    const all = blocks.length;
    const is = (...want: number[]) => [names, numbers, chips, headings].join() === want.join();
    const groups = main.querySelectorAll("[data-legend] [data-group]").length;
    const way = is(all, 0, 0, 0)
      ? "names"
      : is(0, all, all, 0)
        ? "numbers"
        : is(0, 0, 0, groups) && thinnest < 16.5
          ? "groups"
          : `mixed: ${names} names, ${numbers} numbers, ${chips} chips, ${headings} headings`;
    if (way.startsWith("mixed")) faults.push(way);
    // Names in the blocks need no legend; numbers and groups do.
    if ((way === "names") === count("[data-legend]") > 0) faults.push(`legend beside ${way}`);
    if (way === "numbers" && thinnest < 15.5) faults.push(`numbers under ${thinnest} px blocks`);
    return faults;
  });
}

for (const width of [390, 768, 1440]) {
  test(`at ${width} every block of a long ad and a short one is labelled in its middle, clear of the line`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?sort=newest");
    await ready(page);
    const long = await adWithMostSkills(page);
    await page.goto(`/jobs/${encodeURIComponent(long.id)}`);
    expect(await labelFaults(page)).toEqual([]);
    await page.goto("/jobs");
    await ready(page);
    await titles(page).first().getByRole("link").click();
    await page.waitForURL(/\/jobs\/./);
    await expect(page.locator("[data-bar]")).toBeVisible();
    expect(await labelFaults(page)).toEqual([]);
    if (width >= 1440) await expect(page.locator("[data-block-name]").first()).toBeVisible();
  });
}

test("on a phone the line ends below the bar and the caption has the full width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  await ready(page);
  await titles(page).first().getByRole("link").click();
  await page.waitForURL(/\/jobs\/./);
  const rule = (await page.locator("[data-bar] [data-rule]").boundingBox())!;
  const caption = page.getByText(/^One block per skill/);
  const text = (await caption.boundingBox())!;
  expect(rule.y + rule.height).toBeLessThan(text.y);
  expect(text.width).toBeGreaterThan(300);
  // Nothing of the page's rule shows through behind the caption.
  const onTop = await caption.evaluate((p) => {
    const box = p.getBoundingClientRect();
    return (
      getComputedStyle(p.closest(".split")!).backgroundColor !== "rgba(0, 0, 0, 0)" && box.width
    );
  });
  expect(onTop).toBeTruthy();
});

test("an ad says whose skills it is matched against, and starting with yours lands in the field", async ({
  page,
}) => {
  await page.goto("/jobs");
  await ready(page);
  await titles(page).first().getByRole("link").click();
  await expect(page.getByText(/^Example stack:/)).toBeVisible();
  await page.getByRole("button", { name: "Start with mine" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("section[aria-labelledby=skills-heading] input")).toBeFocused();
  await expect(page.getByText("Add the skills you know.")).toBeVisible();
});

test("on a phone the over-the-line switch is one line, and an empty list has no line beside it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  await ready(page);
  const label = page.getByText("Only ads I match", { exact: true });
  expect((await label.boundingBox())!.height).toBeLessThan(30);
  for (const path of ["/jobs?q=zzqqxx-no-such-ad", "/jobs?view=saved"]) {
    await page.goto(path);
    const heading = page.getByRole("heading", { level: 2 });
    await expect(heading).toBeVisible();
    const rule = () =>
      page.evaluate(() => getComputedStyle(document.getElementById("main")!, "::before").display);
    expect(await rule()).toBe("none");
  }
});

for (const [query, side] of [
  ["sort=match", "over"],
  ["sort=newest", "short"],
] as const) {
  test(`at 1440 an ad ${side} of the line has its match and bar by the title`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/jobs?${query}`);
    await ready(page);
    const row = rows(page)
      .filter({ hasText: side === "over" ? "match, you match" : "match, below the" })
      .first();
    await row.getByRole("heading", { level: 2 }).getByRole("link").click();
    await expect(page.locator("[data-score]")).toBeVisible();
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    const score = (await page.locator("[data-score]").boundingBox())!;
    const bar = (await page.locator("[data-bar]").boundingBox())!;
    // The figure begins beside or directly under the title, and the bar follows it closely.
    expect(score.y - (title.y + title.height)).toBeLessThan(60);
    expect(bar.y - (score.y + score.height)).toBeLessThan(110);
    const line = (await page.locator("[data-bar] [data-rule]").boundingBox())!.x;
    expect(score.x > line).toBe(side === "over");
    await expect(page.getByText(/^Quoted from the ad(, in \w+)?\./)).toHaveCount(1);
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`the list stays readable while it loads again, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // A visitor with skills of their own. The server draws the example's list, and the list for
    // theirs is held back, so that the state in between can be looked at.
    await page.addInitScript(() =>
      localStorage.setItem(
        "stackgap:simulator:v1",
        JSON.stringify({ v: 1, skills: ["python", "linux"] }),
      ),
    );
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/graphql", async (route) => {
      await held;
      await route.continue();
    });
    // Not "load": WebKit may hold that event back while the request above is pending.
    await page.goto("/jobs", { waitUntil: "domcontentloaded" });
    const list = page.getByRole("region", { name: "Job ads" });
    await expect(list).toHaveAttribute("aria-busy", "true");
    await expect(list.getByText("Updating the list")).toBeVisible();
    await expect(titles(page).first()).toBeVisible();
    const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
    const found = await new AxeBuilder(options).withRules(["color-contrast"]).analyze();
    expect(found.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    release();
    await expect(list).toHaveAttribute("aria-busy", "false");
    await expect(list.getByText("Updating the list")).toHaveCount(0);
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`list and ad pass axe and do not scroll sideways, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/jobs?skills=python,linux");
      await ready(page);
      const ad = await titles(page).first().getByRole("link").getAttribute("href");
      for (const path of ["/jobs", ad!]) {
        if (path !== "/jobs") await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
        const found = await new AxeBuilder(options).analyze();
        const bad = found.violations.filter((v) => /serious|critical/.test(v.impact ?? ""));
        expect(bad.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
    }
  });
}

test("on a phone the list starts high and its controls end at one edge", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  await ready(page);
  const box = async (of: Locator) => (await of.boundingBox())!;
  const field = await box(page.getByRole("searchbox", { name: "Title or company" }));
  const search = await box(page.getByRole("button", { name: "Search" }));
  const over = await box(page.locator("label").filter({ hasText: "Only ads I match" }));
  const filters = await box(page.locator("label[for=more-filters]"));
  expect(search.y).toBe(field.y);
  expect(filters.y).toBe(over.y);
  expect(filters.height).toBe(over.height);
  for (const control of [search, filters]) expect(control.x + control.width).toBeCloseTo(374, 0);
  const start = await box(page.getByRole("button", { name: "Start with mine" }));
  const stack = await box(page.getByText(/^Example stack:/));
  expect(start.y + start.height / 2).toBeCloseTo(stack.y + stack.height / 2, -1);
  expect((await box(titles(page).first())).y).toBeLessThanOrEqual(340);
});

test("on a phone an ad reads title, company, score, actions, whose skills, bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of ["/jobs?sort=newest&min=70", "/jobs?sort=newest"]) {
    await page.goto(url);
    await ready(page);
    const row = rows(page)
      .filter({ has: page.locator("[data-bar]") })
      .first();
    await row.getByRole("heading").getByRole("link").click();
    await page.waitForURL(/\/jobs\/./);
    const tops: number[] = [];
    for (const part of [
      page.getByRole("heading", { level: 1 }),
      page.locator("article header p").first(),
      page.locator("[data-score]"),
      page.getByRole("button", { name: /^Saved?:/ }),
      page.getByText(/^Example stack:/),
      page.locator("[data-bar]"),
    ])
      tops.push((await part.boundingBox())!.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  }
});

test("an ad has its rule at the bar alone, not down the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs");
  await ready(page);
  await titles(page).first().getByRole("link").click();
  await page.waitForURL(/\/jobs\/./);
  await expect(page.locator("[data-bar] [data-rule]")).toBeVisible();
  expect(
    await page.locator("#main").evaluate((main) => getComputedStyle(main, "::before").display),
  ).toBe("none");
});

test("a row gives the count beside the percentage", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs");
    await ready(page);
    const figure = rows(page).first().locator("[data-figure]");
    const percent = (await figure.locator(":scope > :first-child").boundingBox())!;
    const count = (await figure.getByText(/^\d+ of \d+ skills$/).boundingBox())!;
    expect(count.x - (percent.x + percent.width)).toBeLessThan(24);
    expect(count.y).toBeLessThan(percent.y + percent.height);
    const save = (await rows(page).first().getByRole("button").boundingBox())!;
    expect(Math.min(save.width, save.height)).toBeGreaterThanOrEqual(44);
  }
});

const byRule = async (page: Page, mine: string[]) => {
  const res = await page.request.post("/api/graphql", {
    data: {
      query: `query ($mine: [String!]) {
        jobs(sort: MATCH, mySkills: $mine, first: 50) {
          edges { node { id title company skills { slug } } } } }`,
      variables: { mine },
    },
  });
  type Node = { id: string; title: string; company: string; skills: { slug: string }[] };
  return ((await res.json()).data.jobs.edges as { node: Node }[]).map((e) => e.node);
};

for (const mine of [
  ["agile", "ci-cd", "java", "linux", "python", "test-automation"],
  ["aws", "ci-cd", "docker", "git", "kubernetes", "react", "typescript"],
]) {
  // Real ads, ordered twice: by the database for the list, in the browser for the front page.
  test(`the list and the front page put the same ads first, with ${mine.join(", ")}`, async ({
    page,
  }) => {
    await page.addInitScript(
      (skills) => localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills })),
      mine,
    );
    const ranked = await byRule(page, mine);
    const overLine = await page.request.post("/api/graphql", {
      data: {
        query: `query ($mine: [String!]) {
          jobs(sort: MATCH, mySkills: $mine, filter: { over: true }, first: 1) { totalCount } }`,
        variables: { mine },
      },
    });
    const over: number = (await overLine.json()).data.jobs.totalCount;
    expect(over).toBeGreaterThan(1);
    // The front page's list holds only ads over the line.
    const seen = new Set<string>();
    const once = ranked.slice(0, over).filter((ad) => {
      const key = `${ad.company}\n${ad.title}`;
      return !seen.has(key) && seen.add(key);
    });
    await page.goto("/");
    await expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed");
    const best = page.getByRole("list", { name: "Best matches" }).locator("li");
    const hrefs = () =>
      best.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    await expect
      .poll(hrefs)
      .toEqual(once.slice(0, 3).map((ad) => `/jobs/${encodeURIComponent(ad.id)}`));
    // and behind them every match, in the same order
    await page.getByRole("button", { name: /^See all/ }).click();
    await expect
      .poll(async () =>
        (
          await page
            .getByRole("dialog")
            .locator('a[href^="/jobs/"]')
            .evaluateAll((links) => links.map((a) => a.getAttribute("href")))
        ).slice(0, 14),
      )
      .toEqual(once.slice(0, 14).map((ad) => `/jobs/${encodeURIComponent(ad.id)}`));
    await page.goto("/jobs");
    await ready(page);
    await expect(rows(page).first()).toHaveAttribute("data-job", ranked[0]!.id);
    const ids = await rows(page).evaluateAll((all) => all.map((li) => li.dataset.job));
    expect(ids).toEqual(ranked.slice(0, ids.length).map((ad) => ad.id));
    // Down the ads over the line, the percentage never rises.
    const percents = await rows(page)
      .locator("[data-figure] data")
      .evaluateAll((all) => all.map((data) => Number(data.getAttribute("data-value"))));
    const top = percents.slice(0, over);
    expect(top).toEqual([...top].sort((a, b) => b - a));
  });
}

test("a row says it names few skills where the ad names two, and nowhere else", async ({
  page,
}) => {
  for (const url of ["/jobs", "/jobs?sort=newest"]) {
    await page.goto(url);
    await ready(page);
    const figures = await rows(page).locator("[data-figure]").allTextContents();
    expect(figures.length).toBeGreaterThan(0);
    for (const text of figures)
      expect(text.includes("names few"), text).toBe(/of 2 skills/.test(text));
  }
});

test("the saved view's rule ends with its last row", async ({ page }) => {
  await page.goto("/jobs");
  await ready(page);
  // The count moves before the server has answered: leave the page only once it has.
  const answered = page.waitForResponse(
    (r) => r.request().postData()?.includes("mutation") === true,
  );
  await rows(page)
    .first()
    .getByRole("button", { name: /^Save:/ })
    .click();
  await answered;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?view=saved");
    await expect(rows(page)).toHaveCount(1);
    const drawn = await page.evaluate(() => ({
      page: getComputedStyle(document.querySelector("#main")!, "::before").display,
      list: getComputedStyle(document.querySelector("[data-testid=job-list]")!, "::before").width,
    }));
    expect(drawn).toEqual({ page: "none", list: "1.5px" });
  }
});

test("in the best order the percentages only fall, page after page", async ({ page }) => {
  const mine = ["agile", "ci-cd", "java", "linux", "python", "test-automation"];
  await page.goto(`/jobs?skills=${mine.join(",")}`);
  await ready(page);
  // Past the first page of 25 and the second.
  for (const shown of [25, 50]) {
    // The list may load by itself on the way to the button.
    await expect(async () => {
      if ((await rows(page).count()) <= shown) {
        await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
      }
      expect(await rows(page).count()).toBeGreaterThan(shown);
    }).toPass();
  }
  const figures = await rows(page).evaluateAll((all) =>
    all.map((li) => {
      const percent = Number(li.querySelector("[data-figure] data")!.getAttribute("data-value"));
      const [matched] = li.querySelector("[data-figure]")!.textContent!.match(/\d+(?= of \d)/)!;
      return { percent, matched: Number(matched), over: percent >= 70 };
    }),
  );
  expect(figures.length).toBeGreaterThan(50);
  const percents = figures.map((f) => f.percent);
  expect(figures).toEqual(
    [...figures].sort((a, b) => Number(b.over) - Number(a.over) || b.percent - a.percent),
  );
  // Full matches are equal to the last decimal: there the count of my skills falls.
  const full = figures.slice(0, percents.lastIndexOf(100) + 1).map((f) => f.matched);
  expect(full.length).toBeGreaterThan(1);
  expect(full).toEqual([...full].sort((a, b) => b - a));
  await expect(page.locator("[data-group-heading]")).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`the best matches lead with the percentage, in rows of one height, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const list = page.getByRole("list", { name: "Best matches" });
    await expect(list.locator("li strong").first()).toHaveText(/^\d+%$/);
    await expect(list.locator("li").first()).toContainText(/\d+ of \d+ skills/);
    const rows = await list.locator("li:visible").evaluateAll((all) =>
      all.map((li) => ({
        height: li.getBoundingClientRect().height,
        percent: parseInt(li.querySelector("a > span:last-child strong")!.textContent!, 10),
      })),
    );
    expect(new Set(rows.map((r) => r.height)).size).toBe(1);
    const percents = rows.map((r) => r.percent);
    expect(percents).toEqual([...percents].sort((a, b) => b - a));
  });
}

test("a wide row names its skills in the bar, in place of the text line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs?sort=newest");
  await ready(page);
  await expect(rows(page).locator("[data-block-name]:visible").first()).toBeVisible();
  const faults = await rows(page).evaluateAll((all) =>
    all.flatMap((li) => {
      const names = [...li.querySelectorAll<HTMLElement>("[data-block-name]")];
      if (names.length === 0) return [];
      const named = names.filter((n) => getComputedStyle(n).display !== "none").length;
      const line = li.querySelector("[data-skill-line]")!.getBoundingClientRect();
      // All names and no line to see, or the line and no names: never both, never half.
      const inBar = named === names.length && line.width <= 1;
      const inLine = named === 0 && line.width > 1;
      const cut = names.filter((n) => named > 0 && n.scrollWidth > n.clientWidth);
      return [
        ...(inBar || inLine ? [] : [`${named} of ${names.length} names, line ${line.width}`]),
        ...cut.map((n) => `cut: ${n.textContent}`),
      ];
    }),
  );
  expect(faults).toEqual([]);
});

test("on a phone a row keeps the text line, and a full match has no bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  await ready(page);
  await expect(rows(page).first().locator("[data-skill-line]")).toBeVisible();
  await expect(rows(page).locator("[data-block-name]:visible")).toHaveCount(0);
  const full = rows(page).filter({ has: page.locator('[data-figure] data[data-value="100"]') });
  await expect(full.first().locator("[data-bar]")).toBeHidden();
  await page.goto("/jobs?sort=newest");
  await ready(page);
  const short = rows(page).filter({ hasText: "match, below the 70% line" }).first();
  await expect(short.locator("[data-bar]")).toBeVisible();
});
