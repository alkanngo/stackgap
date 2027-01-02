import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { freshPage, inEveryContext } from "./pages";
import { EMBEDDED, embedded } from "./field-helpers";
import { EXAMPLE_SKILLS } from "../src/simulator/slice";
import { liveAds, searchable, searchHits } from "./live-ads";
import { compareBest, FULL_SKILLS } from "../src/lib/match/rank";

const rows = (page: Page) => page.getByTestId("job-list").getByRole("listitem");
/** The rows that draw a bar: those with a score. */
const barred = (page: Page) => rows(page).filter({ has: page.locator("[data-bar]") });
const titles = (page: Page) => rows(page).locator("article h2");

/** The company of the first row: a search that is sure to find something. */
async function firstCompany(page: Page) {
  const line = rows(page).first().locator("p[data-number-source=ad] span").first();
  await expect(line).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "No ads for “zzqqxx-no-such-ad”" })).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`at ${width} an empty search has no counts, a full heading and one way back`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?q=zzqqxx-no-such-ad&skills=python");
    await ready(page);
    const heading = page.getByRole("heading", { name: "No ads for “zzqqxx-no-such-ad”" });
    await expect(heading).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("70% line");
    expect((await heading.boundingBox())!.width).toBeGreaterThan(width === 390 ? 340 : 700);
    const empty = page.locator("[data-empty]");
    await expect(empty.getByRole("link")).toHaveText(["Clear search and filters"]);
    await empty.getByRole("link").click();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(rows(page).first()).toBeVisible();
  });
}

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
    // the title is the link's; a language tag may stand beside it in the heading
    await expect(
      titles(page)
        .nth(first + 2)
        .getByRole("link"),
    ).toHaveText(title);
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

  const add = page.getByRole("button", { name: "I have this: Java", exact: true });
  const remove = page.getByRole("button", { name: "I don't have this: Java", exact: true });
  await add.click();
  await expect(remove).toBeFocused();
  const list = page.getByRole("region", { name: "What it asks for" });
  const java = list.locator('[data-skill-row="held"]').filter({ has: remove });
  await expect(java.getByRole("heading", { level: 3, name: "Java", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo skill change" }).click();
  await expect(add).toBeVisible();
});
test("an unknown ad is a 404 with a way back", async ({ page }) => {
  const response = await page.goto("/jobs/greenhouse%3Ano-such-ad");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "No such job" })).toBeVisible();
  await expect(page.getByRole("link", { name: "See live ads" })).toBeVisible();
});

// A search engine should find the employer's own page, not our copy of it. The tag has to be in the
// HTML as it is served: a crawler need not run the page's scripts.
for (const source of ["greenhouse", "ashby", "lever", "platsbanken"] as const) {
  const kept = source === "platsbanken";
  test(`a live ${source} ad page ${kept ? "may" : "may not"} be indexed`, async ({ request }) => {
    const ad = (await liveAds(request)).find((a) => a.id.startsWith(`${source}:`));
    const response = await request.get(`/jobs/${encodeURIComponent(ad!.id)}`);
    const html = await response.text();
    expect(response.headers()["x-robots-tag"]).toBeUndefined();
    const robots = html.match(/<meta name="robots"[^>]*>/g) ?? [];
    expect(robots).toEqual(kept ? [] : [expect.stringContaining('content="noindex')]);
    // The link preview stays, and the tag can only be read if the page may be fetched.
    expect(html).toContain('property="og:title"');
    const rules = await (await request.get("/robots.txt")).text();
    expect(rules).not.toMatch(/Disallow: \/jobs/);
  });
}

test("on a phone rows take the full width and nothing runs past the screen", async ({
  page: opened,
}) => {
  let page = opened;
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
  page = await freshPage(page);
  const withBar = rows(page).filter({ has: page.locator("[data-bar]") });
  await page.goto("/jobs?sort=newest");
  await ready(page);
  await expect(withBar.first().locator("[data-block]").first()).toBeVisible();
  page = await freshPage(page);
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

for (const width of [390, 1440]) {
  test(`at ${width} no rule runs down the list, the form or the saved jobs`, async ({
    page: opened,
  }) => {
    let page = opened;
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/jobs", "/jobs?sort=newest", "/jobs?view=saved"]) {
      page = await freshPage(page);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(
        await page.locator("#main").evaluate((main) => getComputedStyle(main, "::before").display),
      ).toBe("none");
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
  // Two or more ads of one employer, title and skills, few enough to stand on one page.
  const ads = await liveAds(page.request);
  const same = new Map<string, string[]>();
  for (const ad of ads) {
    const key = JSON.stringify([ad.company, ad.title, [...ad.skills].sort()]);
    same.set(key, [...(same.get(key) ?? []), ad.title]);
  }
  const title = [...same.values()]
    .filter((titles) => titles.length > 1)
    .map((titles) => titles[0]!)
    .find((words) => searchable(words) && searchHits(ads, words) <= 20);
  expect(title, `an ad posted twice among ${ads.length}`).toBeDefined();
  await page.goto(`/jobs?sort=newest&q=${encodeURIComponent(title!)}`);
  await ready(page);
  // Every ad is there: a row with several openings counts each of its own.
  const inRows = () =>
    rows(page).evaluateAll((items) =>
      items.reduce((sum, li) => sum + Number(li.getAttribute("data-openings")), 0),
    );
  await expect.poll(inRows).toBe(searchHits(ads, title!));
  const several = rows(page).getByText(/^\d+ openings:$/);
  const note = rows(page).getByText("Same employer, title and skills as an ad above.");
  await expect(several.or(note).first()).toBeVisible();
  if ((await several.count()) > 0) {
    const links = rows(page)
      .filter({ has: page.getByText(/^\d+ openings:$/) })
      .first()
      .getByRole("link", { name: /^Opening \d+:/ });
    expect(await links.count()).toBeGreaterThan(1);
    const to = (await links.nth(1).getAttribute("href"))!;
    await links.nth(1).click();
    await expect(page).toHaveURL(new RegExp(`${to}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("one ad is an ad, not ads", async ({ page }) => {
  const ads = await liveAds(page.request);
  const single = ads.find((ad) => searchable(ad.title) && searchHits(ads, ad.title) === 1)?.title;
  expect(single, `a title of its own among ${ads.length}`).toBeDefined();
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
    expect(bar.height).toBeLessThanOrEqual(6);
  });
}

/** The live ad with the most skills: the hardest one to label. */
async function adWithMostSkills(page: Page) {
  const ads = await liveAds(page.request);
  return ads.reduce((most, ad) => (ad.skills.length > most.skills.length ? ad : most));
}

test("on a phone every skill of a long ad is named in full in the list under its bar", async ({
  page: opened,
}) => {
  let page = opened;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  const ad = await adWithMostSkills(page);
  expect(ad.skills.length).toBeGreaterThanOrEqual(11);
  page = await freshPage(page);
  await page.goto(`/jobs/${encodeURIComponent(ad.id)}`);
  const bar = page.locator("[data-bar]");
  await expect(bar.locator("[data-block]")).toHaveCount(ad.skills.length);
  await expect(page.locator("[data-skill-row]")).toHaveCount(ad.skills.length);
  expect(await barFaults(page)).toEqual([]);
  await expect(bar.getByText("70%")).toBeVisible();
});

test("every kind of row has one format: a score column, and a bar where there is a score", async ({
  page: opened,
}) => {
  let page = opened;
  await page.setViewportSize({ width: 1440, height: 900 });
  const ads = await liveAds(page.request);
  const mine = new Set(EXAMPLE_SKILLS);
  const held = (ad: (typeof ads)[number]) =>
    ad.skills.filter((skill) => mine.has(skill.split(":")[0]!)).length;
  // Each kind is looked for among every live ad, so that none depends on what is newest today.
  const kinds = {
    "full match": (ad: (typeof ads)[number]) =>
      ad.skills.length >= 2 && held(ad) === ad.skills.length,
    "part matched": (ad: (typeof ads)[number]) => held(ad) > 0 && held(ad) < ad.skills.length,
    "nothing matched": (ad: (typeof ads)[number]) => ad.skills.length >= 2 && held(ad) === 0,
    "one skill": (ad: (typeof ads)[number]) => ad.skills.length === 1,
    "no skill": (ad: (typeof ads)[number]) => ad.skills.length === 0,
  };
  const columns = new Set<string>();
  const bars = new Set<string>();
  for (const [kind, is] of Object.entries(kinds)) {
    // A title that few ads share, so that its row is on the first page.
    const ad = ads.find((a) => is(a) && searchable(a.title) && searchHits(ads, a.title) <= 20);
    expect(ad, `${kind} among ${ads.length}`).toBeDefined();
    page = await freshPage(page);
    await page.goto(`/jobs?sort=newest&q=${encodeURIComponent(ad!.title)}`);
    await ready(page);
    // Its own row, or the row that holds it among other openings of the same job.
    const row = rows(page).filter({
      has: page.locator(`a[href="/jobs/${encodeURIComponent(ad!.id)}"]`),
    });
    await expect(row, kind).toHaveCount(1);
    const figure = row.locator("[data-figure]");
    await expect(row.getByRole("button", { name: /^Saved?:/ }), kind).toHaveCount(1);
    columns.add((await figure.boundingBox())!.x.toFixed(0));
    if (ad!.skills.length < 2) {
      await expect(figure, kind).toContainText("No score");
      await expect(row.locator("[data-bar]"), kind).toHaveCount(0);
      continue;
    }
    await expect(figure, kind).toContainText(
      new RegExp(`${held(ad!)} of ${ad!.skills.length} skills`),
    );
    await expect(row.locator('[data-bar] [data-block="missing"]'), kind).toHaveCount(
      ad!.skills.length - held(ad!),
    );
    const bar = (await row.locator("[data-bar]").boundingBox())!;
    bars.add(`${bar.x.toFixed(0)} ${bar.width.toFixed(0)}`);
    const percent = (await figure.locator("data").boundingBox())!;
    // Nothing matched is told by the count alone; every other share stands in big figures.
    if (held(ad!) === 0) expect(percent.width, kind).toBeLessThan(2);
    else expect(percent.height, kind).toBeGreaterThan(15);
    if (kind === "full match") await expect(figure.locator("data")).toHaveText("100%");
  }
  // Several openings of one job: the same column, the same bar.
  const same = new Map<string, typeof ads>();
  for (const ad of ads) {
    const key = JSON.stringify([ad.company, ad.title, [...ad.skills].sort()]);
    same.set(key, [...(same.get(key) ?? []), ad]);
  }
  const joined = () => rows(page).filter({ has: page.getByText(/^\d+ openings:$/) });
  let found = false;
  for (const [ad, ...others] of same.values()) {
    if (!others.length || ad!.skills.length < 2 || !searchable(ad!.title)) continue;
    if (searchHits(ads, ad!.title) > 20) continue;
    page = await freshPage(page);
    await page.goto(`/jobs?sort=newest&q=${encodeURIComponent(ad!.title)}`);
    await ready(page);
    // Only openings that are neighbours share a row.
    found = (await joined().count()) > 0;
    if (found) break;
  }
  expect(found, "a row of several openings").toBe(true);
  const row = joined().first();
  columns.add((await row.locator("[data-figure]").boundingBox())!.x.toFixed(0));
  const bar = (await row.locator("[data-bar]").boundingBox())!;
  bars.add(`${bar.x.toFixed(0)} ${bar.width.toFixed(0)}`);
  expect([...columns], "one score column").toHaveLength(1);
  expect([...bars], "one bar column").toHaveLength(1);
});

/**
 * Faults of the ad's bar and the list under it. One bar: every segment on one row, as wide as its
 * weight, under one solid mark. A name stands in a segment only whole and clear of the mark. The
 * list names every segment, in the bar's order and filled or outlined as it is, close under the bar.
 */
function barFaults(page: Page) {
  return page.locator("main").evaluate((main) => {
    const faults: string[] = [];
    const bar = main.querySelector("[data-bar]")!.getBoundingClientRect();
    const marks = [...main.querySelectorAll("[data-bar] [data-mark]")];
    if (marks.length !== 1) faults.push(`${marks.length} marks of the line`);
    const mark = marks[0]!.getBoundingClientRect();
    if (mark.top >= bar.top || mark.bottom <= bar.bottom) faults.push("mark is not through");
    const blocks = [...main.querySelectorAll<HTMLElement>("[data-bar] [data-block]")];
    const boxes = blocks.map((b) => b.getBoundingClientRect());
    if (new Set(boxes.map((b) => Math.round(b.top))).size > 1) faults.push("not one bar");
    const named = blocks.map((b) => b.textContent).join("");
    if (named) faults.push(`names in the bar: ${named}`);
    const rows = [...main.querySelectorAll<HTMLElement>("[data-skill-row]")];
    const listed = rows.map((r) => r.dataset.skillRow);
    const drawn = blocks.map((b) => b.dataset.block);
    if (listed.join() !== drawn.join()) faults.push(`list ${listed} is not bar ${drawn}`);
    const gap = rows[0]!.getBoundingClientRect().top - bar.bottom;
    if (gap > 90) faults.push(`${gap} px of blank under the bar`);
    for (const row of rows) {
      const h3 = row.querySelector("h3")!;
      if (h3.scrollWidth > h3.clientWidth + 1) faults.push(`cut ${h3.textContent}`);
    }
    return faults;
  });
}

for (const width of [390, 768, 1440]) {
  test(`at ${width} a long ad and a short one have one bar and the list that names it`, async ({
    page: opened,
  }) => {
    let page = opened;
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?sort=newest");
    await ready(page);
    const long = await adWithMostSkills(page);
    page = await freshPage(page);
    await page.goto(`/jobs/${encodeURIComponent(long.id)}`);
    expect(await barFaults(page)).toEqual([]);
    page = await freshPage(page);
    await page.goto("/jobs");
    await ready(page);
    await titles(page).first().getByRole("link").click();
    await page.waitForURL(/\/jobs\/./);
    await expect(page.locator("[data-bar]")).toBeVisible();
    expect(await barFaults(page)).toEqual([]);
  });
}

test("must-have, nice to have and not marked are the words, on the ad page and on methods", async ({
  page,
}) => {
  await page.goto("/jobs");
  await ready(page);
  await titles(page).first().getByRole("link").click();
  await page.waitForURL(/\/jobs\/./);
  const ad = page.url();
  for (const url of [ad, "/methods"]) {
    await page.goto(url);
    await expect(page.getByText(/A must-have weighs|a must-have weighs/i).first()).toBeAttached();
    // the page's own words: not the ad's title or what is quoted from it
    const own = await page.locator("main").evaluate((main) => {
      const copy = main.cloneNode(true) as HTMLElement;
      for (const quoted of copy.querySelectorAll(
        "h1, blockquote, pre, code, [data-number-source^=ad]",
      ))
        quoted.remove();
      return copy.textContent!;
    });
    expect(own.match(/(?<![\w-])(Required|Preferred|Named, not marked)(?![\w-])/g)).toBeNull();
  }
});

test("on a phone the line ends below the bar and the caption has the full width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  await ready(page);
  await titles(page).first().getByRole("link").click();
  await page.waitForURL(/\/jobs\/./);
  const rule = (await page.locator("[data-bar] [data-rule]").boundingBox())!;
  const caption = page.getByText(/^One segment per skill/);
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
  // the list says whose skills too: wait for the ad's own page
  await page.waitForURL(/\/jobs\/./);
  await expect(page.getByText(/^Example stack:/)).toBeVisible();
  // the dots' data held back: the front page must not show the example's figures meanwhile
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/field", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Start with mine" }).click();
  await expect(page).toHaveURL(/\/$/);
  const box = page.locator("section[aria-labelledby=starter-heading] input");
  await expect(box).toBeFocused();
  await expect(page.locator("#skills-heading")).toBeHidden();
  // nobody's ads are matched yet: a total, if said at all, is nought
  for (const total of await page.locator('[data-metric="stack.over"]').all()) {
    await expect(total).toHaveAttribute("data-value", "0");
  }
  release();
  // the same box when the data is in, with what to choose from and the focus still in it
  await expect(
    page.getByRole("list", { name: "Most asked for" }).getByRole("button"),
  ).not.toHaveCount(0);
  await expect(box).toBeFocused();
});

test("on a phone the over-the-line switch is one line, and an empty list has no line beside it", async ({
  page: opened,
}) => {
  let page = opened;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs");
  await ready(page);
  const label = page.getByText("Only ads I match", { exact: true });
  expect((await label.boundingBox())!.height).toBeLessThan(30);
  for (const path of ["/jobs?q=zzqqxx-no-such-ad", "/jobs?view=saved"]) {
    page = await freshPage(page);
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
  test(`at 1440 an ad ${side} of the line has its score right of the title`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/jobs?${query}`);
    await ready(page);
    const row = rows(page)
      .filter({ hasText: side === "over" ? "match, a match" : "match, below the" })
      .first();
    await row.getByRole("heading", { level: 2 }).getByRole("link").click();
    await expectScoreBesideTitle(page);
    const score = (await page.locator("[data-score]").boundingBox())!;
    const bar = (await page.locator("[data-bar]").boundingBox())!;
    expect(bar.y - (score.y + score.height)).toBeLessThan(110);
    await expect(page.getByText(/^Quoted from the ad(, in \w+)?$/)).toHaveCount(1);
  });
}

test("at 1440 an ad without a score says so in the same place", async ({ page: opened }) => {
  let page = opened;
  await page.setViewportSize({ width: 1440, height: 900 });
  const ad = (await liveAds(page.request)).find((a) => a.skills.length < 2)!;
  page = await freshPage(page);
  await page.goto(`/jobs/${encodeURIComponent(ad.id)}`);
  await expectScoreBesideTitle(page);
  await expect(page.locator("[data-score]")).toContainText("No score");
  await expect(page.locator("[data-bar]")).toHaveCount(0);
});

/** The score's one place: the column right of the title, level with it. */
async function expectScoreBesideTitle(page: Page) {
  await expect(page.locator("[data-score]")).toBeVisible();
  const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  const score = (await page.locator("[data-score]").boundingBox())!;
  expect(score.x).toBeGreaterThanOrEqual(title.x + title.width);
  expect(score.y).toBeLessThan(title.y + title.height);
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
  test(`list and ad pass axe and do not scroll sideways, ${scheme}`, async ({ page: opened }) => {
    let page = opened;
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      page = await freshPage(page);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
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
  // the region selector (SPEC 11.3) stands above the filters; the rest keeps the old budget
  const region = await box(page.locator("[data-region-select]"));
  expect(region.height).toBeLessThanOrEqual(80);
  expect((await box(titles(page).first())).y - region.height).toBeLessThanOrEqual(340);
});

test("on a phone an ad reads title, company, score, actions, whose skills, bar", async ({
  page: opened,
}) => {
  let page = opened;
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of ["/jobs?sort=newest&min=70", "/jobs?sort=newest"]) {
    page = await freshPage(page);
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

test("a row gives the count beside the percentage", async ({ page: opened }) => {
  let page = opened;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Newest first, where every scored row has its share: the best order's full matches do not.
    page = await freshPage(page);
    await page.goto("/jobs?sort=newest");
    await ready(page);
    // A row with a share to show: a match of zero is told by its count alone.
    const figure = barred(page)
      .filter({ has: page.locator('data[data-metric="job.match"]:not([data-value="0"])') })
      .first()
      .locator("[data-figure]");
    const percent = (await figure.locator(":scope > :first-child").boundingBox())!;
    const count = (await figure.getByText(/^\d+ of \d+ skills$/).boundingBox())!;
    // Side by side from `md`; on a phone the bar runs between the two.
    if (width >= 768) expect(count.x - (percent.x + percent.width)).toBeLessThan(24);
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
  // no two neighbours of its first page are one job, so that every ad there has its own row
  [...EMBEDDED].sort(),
  ["aws", "ci-cd", "docker", "git", "kubernetes", "react", "typescript"],
]) {
  // Real ads, ordered twice: by the database for the list, in the browser for the front page.
  test(`the list and the front page put the same ads first, with ${mine.join(", ")}`, async ({
    page: opened,
  }) => {
    let page = opened;
    await inEveryContext(page.context(), (context) =>
      context.addInitScript(
        (skills) => localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills })),
        mine,
      ),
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
      .toEqual(once.slice(0, 5).map((ad) => `/jobs/${encodeURIComponent(ad.id)}`));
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
    page = await freshPage(page);
    await page.goto("/jobs");
    await ready(page);
    await expect(rows(page).first()).toHaveAttribute("data-job", ranked[0]!.id);
    const ids = await rows(page).evaluateAll((all) => all.map((li) => li.dataset.job));
    expect(ids).toEqual(ranked.slice(0, ids.length).map((ad) => ad.id));
  });
}

test("a row says once how many skills it rests on", async ({ page: opened }) => {
  let page = opened;
  for (const url of ["/jobs", "/jobs?sort=newest"]) {
    page = await freshPage(page);
    await page.goto(url);
    await ready(page);
    const figures = await rows(page).locator("[data-figure]").allTextContents();
    expect(figures.length).toBeGreaterThan(0);
    for (const text of figures) expect(text).not.toContain("asks for only");
  }
});

test("without skills the list is just the newest ads, with a way to a match", async ({ page }) => {
  await page.goto("/jobs");
  await ready(page);
  await page.evaluate(() =>
    localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills: [] })),
  );
  await page.goto("/jobs");
  await expect(page.getByText("Add your skills to see your match")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Add a skill" })).toBeVisible();
  await expect(rows(page).locator("[data-skill-line]").first()).toContainText("Asks for");
  await expect(page.locator("main [data-metric='job.match']")).toHaveCount(0);
  await expect(page.locator("[data-bar], [data-line-divider]")).toHaveCount(0);
  await expect(page.locator("select[name=sort]")).toBeDisabled();
  await expect(page.locator("select[name=sort]")).toHaveValue("newest");
  await expect(page.getByLabel("Only ads I match")).toBeDisabled();
  await page.getByRole("button", { name: "Use the example" }).click();
  await expect(page.getByText(/^Example stack:/)).toBeVisible();
  await expect(rows(page).locator("[data-bar]").first()).toBeVisible();
});

test("a match of zero is told by the count, not in big type", async ({ page }) => {
  await page.goto("/jobs?sort=newest&skills=cobol");
  await ready(page);
  const zero = rows(page)
    .filter({ has: page.locator('data[data-metric="job.match"][data-value="0"]') })
    .first();
  await expect(zero.locator("[data-figure]")).toContainText(/0 of \d+ skills/);
  const figure = await zero.locator("data[data-metric='job.match']").boundingBox();
  expect(figure!.width).toBeLessThan(2);
});

test("at 1440 the filters are one row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs");
  await ready(page);
  const bottoms = await page.evaluate(() =>
    [...document.querySelectorAll("form[role=search] :is(input[type=search], button, select)")]
      .concat(document.querySelector("input[name=over]")!.closest("label")!)
      .map((e) => Math.round(e.getBoundingClientRect().bottom)),
  );
  expect(bottoms.length).toBeGreaterThanOrEqual(9);
  expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(1);
});

test("with little room have and missing take a line each, their words whole", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs?country=BE");
  await ready(page);
  const cut = await rows(page).evaluateAll((items) =>
    items.flatMap((li) =>
      [...li.querySelectorAll<HTMLElement>("[data-skill-line] > span")].flatMap((half) => {
        const word = half.firstElementChild!.getBoundingClientRect();
        const box = half.getBoundingClientRect();
        const line = half.parentElement!.getBoundingClientRect();
        // a half is only cut when it has a whole line to itself
        const squeezed = half.scrollWidth > half.clientWidth && box.width < line.width - 1;
        return word.right > box.right || squeezed ? [half.textContent] : [];
      }),
    ),
  );
  expect(cut).toEqual([]);
});

test("a saved job stands as a row of the list, with its bar and no rule", async ({ page }) => {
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
  await page.goto("/jobs?view=saved");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator("[data-bar]")).toBeVisible();
  await expect(rows(page).locator("[data-skill-line]")).toBeVisible();
  expect(
    await page
      .getByTestId("job-list")
      .evaluate((list) => getComputedStyle(list, "::before").content),
  ).toBe("none");
});

test("the best order: matches by the weight held, the rest by match, page after page", async ({
  page: opened,
}) => {
  let page = opened;
  const mine = new Set<string>(EXAMPLE_SKILLS);
  const ads = new Map((await liveAds(page.request)).map((ad) => [ad.id, ad]));
  page = await freshPage(page);
  await page.goto("/jobs");
  await ready(page);
  // Past the first page and the second.
  for (const shown of [25, 50]) {
    // The list may load by itself on the way to the button.
    await expect(async () => {
      if ((await rows(page).count()) <= shown) {
        await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
      }
      expect(await rows(page).count()).toBeGreaterThan(shown);
    }).toPass();
  }
  const ids = await rows(page).evaluateAll((all) => all.map((li) => li.getAttribute("data-job")!));
  expect(new Set(ids).size, "no ad twice").toBe(ids.length);
  const standings = ids.map((id) => {
    let have = 0;
    let total = 0;
    for (const skill of ads.get(id)!.skills) {
      const [slug, weight] = skill.split(":");
      total += Number(weight);
      if (mine.has(slug!)) have += Number(weight);
    }
    const skillCount = ads.get(id)!.skills.length;
    return { id, have, total, skillCount, scored: skillCount >= 2 };
  });
  expect(standings.map((s) => s.id)).toEqual([...standings].sort(compareBest).map((s) => s.id));
  // One head each, however many pages were read.
  await expect(page.locator("[data-group-heading] h2")).toHaveText(["70% or more"]);
  const thin = standings.findIndex(
    (s) => s.skillCount < FULL_SKILLS && s.scored && 10 * s.have >= 7 * s.total,
  );
  expect(thin, "a match naming two or three skills in the first pages").toBeGreaterThan(0);
  const head = page.locator("[data-thin-heading]");
  await expect(head).toHaveCount(1);
  await expect(head).toContainText(/Too few skills to judge\d[\d,]* of the \d[\d,]* ads?/);
  await expect(head).toContainText(
    "They name only two or three skills, so they rank after the rest.",
  );
  await expect(head.getByRole("heading", { level: 2 })).toHaveCSS("font-size", "16px");
  await expect(rows(page).nth(thin).locator("[data-thin-heading]")).toBeVisible();
  page = await freshPage(page);
  await page.goto("/jobs?sort=newest");
  await ready(page);
  await expect(rows(page).first()).toBeVisible();
  await expect(page.locator("[data-thin-heading]")).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`the best matches lead with the percentage, in rows of one height, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    // a stack whose first five have no thin ad: those rank after the rest, whatever their share
    await embedded(page);
    await page.goto("/");
    await expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed");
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

for (const width of [390, 768, 1440]) {
  test(`at ${width} every row with a bar has one thin unlabelled one and names as text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?sort=newest");
    await ready(page);
    const all = await barred(page).evaluateAll((items) =>
      items.map((li) => {
        const bar = li.querySelector<HTMLElement>("[data-bar]")!;
        const percent = Number(li.querySelector("[data-figure] data")!.getAttribute("data-value"));
        const blocks = [...bar.querySelectorAll("[data-block]")];
        return {
          height: bar.getBoundingClientRect().height,
          text: bar.textContent,
          full: percent === 100,
          missing: blocks.filter((b) => b.getAttribute("data-block") === "missing").length,
          line: li.querySelector("[data-skill-line]")!.getBoundingClientRect().height,
        };
      }),
    );
    expect(new Set(all.map((row) => row.height))).toEqual(new Set([6]));
    for (const row of all) {
      expect(row.text).toBe("");
      expect(row.line).toBeGreaterThan(10);
      expect(row.missing === 0).toBe(row.full);
    }
  });
}

test("in the best order one divider marks the 70% line, across pages; other sorts have none", async ({
  page: opened,
}) => {
  let page = opened;
  await page.goto("/jobs");
  await ready(page);
  const over = Number(
    await page.locator('main [data-metric="jobs.count"]').first().getAttribute("data-value"),
  );
  let divider = page.locator("[data-line-divider]");
  await expect(async () => {
    if ((await divider.count()) === 0) {
      await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
    }
    await expect(divider).toHaveCount(1, { timeout: 1000 });
  }).toPass();
  await expect(divider).toContainText(`${over} ads match above`);
  const sides = await rows(page).evaluateAll((items) =>
    items.map((li) => ({
      openings: Number(li.getAttribute("data-openings")),
      at: !!li.querySelector("[data-line-divider]"),
      match: Number(li.querySelector("[data-figure] data")!.getAttribute("data-value")) >= 70,
    })),
  );
  const cut = sides.findIndex((row) => row.at);
  expect(sides.slice(0, cut).reduce((sum, row) => sum + row.openings, 0)).toBe(over);
  expect(sides.map((row) => row.match)).toEqual(sides.map((_, i) => i < cut));
  // A further page adds no second one.
  const shown = sides.length;
  await expect(async () => {
    if ((await rows(page).count()) <= shown) {
      await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
    }
    expect(await rows(page).count()).toBeGreaterThan(shown);
  }).toPass();
  await expect(divider).toHaveCount(1);
  page = await freshPage(page);
  await page.goto("/jobs?sort=newest");
  await ready(page);
  await expect(rows(page).first()).toBeVisible();
  divider = page.locator("[data-line-divider]");
  await expect(divider).toHaveCount(0);
});

for (const width of [768, 1024, 1440, 1920]) {
  test(`at ${width} the bars form one column, the ticks above each other`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?sort=newest");
    await ready(page);
    const placed = await barred(page).evaluateAll((items) =>
      items.map((li) => {
        const box = (selector: string) => li.querySelector(selector)!.getBoundingClientRect();
        const [bar, tick] = [box("[data-bar]"), box("[data-bar] [data-rule]")];
        const [words, percent] = [box("h2"), box("[data-figure] data")];
        return {
          column: [bar.left, bar.width, tick.left].map(Math.round).join(" "),
          beside: percent.left >= words.right && percent.top < bar.top,
          width: bar.width,
        };
      }),
    );
    expect(new Set(placed.map((row) => row.column)).size).toBe(1);
    expect(placed.every((row) => row.beside)).toBe(true);
    expect(placed[0]!.width).toBeGreaterThanOrEqual(240);
  });
}

test("on a phone the percentage and the bar share a line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/jobs?sort=newest");
  await ready(page);
  const apart = await barred(page).evaluateAll((items) =>
    items.map((li) => {
      const middle = (selector: string) => {
        const box = li.querySelector(selector)!.getBoundingClientRect();
        return box.top + box.height / 2;
      };
      return Math.abs(middle("[data-figure] data") - middle("[data-bar]"));
    }),
  );
  expect(Math.max(...apart)).toBeLessThan(6);
});

test("at 1440 the longest titles and skill lists keep a row low", async ({ page: opened }) => {
  let page = opened;
  await page.setViewportSize({ width: 1440, height: 900 });
  const ads = await liveAds(page.request);
  const longest = (of: (ad: (typeof ads)[number]) => number) =>
    [...ads]
      .sort((a, b) => of(b) - of(a))
      .filter((ad) => searchable(ad.title))
      .slice(0, 4);
  for (const ad of [...longest((a) => a.title.length), ...longest((a) => a.skills.length)]) {
    page = await freshPage(page);
    await page.goto(`/jobs?sort=newest&q=${encodeURIComponent(ad.title)}`);
    await ready(page);
    const row = page.locator(`li[data-job="${ad.id}"]`);
    await expect(async () => {
      if ((await row.count()) === 0) {
        await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
      }
      await expect(row).toHaveCount(1, { timeout: 1000 });
    }).toPass();
    // Six of these fit under the form: a note that the ad repeats another takes one line more.
    const note = await row.getByText("as an ad above").count();
    expect((await row.boundingBox())!.height, ad.title).toBeLessThanOrEqual(104 + (note ? 20 : 0));
    // the whole title is there to read, on as many lines as it takes
    await expect(row.getByRole("heading").getByRole("link")).toHaveText(ad.title);
  }
});

test("every row of the best order says its match, its count and its bar the same way", async ({
  page: opened,
}) => {
  let page = opened;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs");
  await ready(page);
  const over = Number(
    await page.locator('main [data-metric="jobs.count"]').first().getAttribute("data-value"),
  );
  await expect(page.locator("[data-group-heading]")).toContainText(
    `70% or more${over.toLocaleString("en-US")} ad`,
  );
  const all = await rows(page).evaluateAll((items) =>
    items.map((li) => {
      const figure = li.querySelector("[data-figure]")!;
      const data = figure.querySelector("data")!;
      return {
        text: figure.textContent!,
        width: Math.round(data.getBoundingClientRect().width),
        size: getComputedStyle(data).fontSize,
      };
    }),
  );
  for (const row of all) expect(row.text).toMatch(/^\d+% match, .+, \d+ of \d+ skills$/);
  // Full matches too show their percentage, large, in one size.
  expect(new Set(all.map((row) => row.size)).size).toBe(1);
  expect(Math.min(...all.map((row) => row.width))).toBeGreaterThan(20);
  page = await freshPage(page);
  await page.goto("/jobs?sort=newest");
  await ready(page);
  await expect(rows(page).first()).toBeVisible();
  await expect(page.locator("[data-group-heading]")).toHaveCount(0);
});

test("at 390 no missing skill is cut: the names wrap, and a long list is counted", async ({
  page: opened,
}) => {
  let page = opened;
  await page.setViewportSize({ width: 390, height: 844 });
  const ad = await adWithMostSkills(page);
  page = await freshPage(page);
  await page.goto(`/jobs?sort=newest&q=${encodeURIComponent(ad.title)}&skills=cobol`);
  await ready(page);
  const line = page.locator(`li[data-job="${ad.id}"] [data-skill-line]`);
  await expect(async () => {
    if ((await line.count()) === 0) {
      await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
    }
    await expect(line).toHaveCount(1, { timeout: 1000 });
  }).toPass();
  await expect(line).toContainText(/\+\d+ more/);
  const faults = await rows(page)
    .locator("[data-skill-line] > span")
    .evaluateAll((all) =>
      all.flatMap((half) => {
        const cut =
          half.scrollWidth > half.clientWidth + 1 || half.scrollHeight > half.clientHeight + 1;
        const lines = Math.round(
          half.getBoundingClientRect().height / parseFloat(getComputedStyle(half).lineHeight),
        );
        return cut || lines > 2 ? [`${lines} lines: ${half.textContent}`] : [];
      }),
    );
  expect(faults).toEqual([]);
});

test("the example's matches are nobody's: \"you\" is said of one's own skills only", async ({
  page: opened,
}) => {
  let page = opened;
  await page.goto("/jobs");
  await ready(page);
  const main = page.getByRole("main");
  await expect(main).toContainText(/ads match/);
  await expect(main).not.toContainText(/you match this ad|ads you match|You have/);
  await rows(page).first().getByRole("heading").getByRole("link").click();
  await expect(page.locator("[data-score]")).toContainText("Matches");
  await expect(page.locator("[data-score]")).not.toContainText("You match");
  page = await freshPage(page);
  await page.goto("/jobs?skills=python,linux,kubernetes");
  await ready(page);
  await expect(page.getByRole("main")).toContainText("ads you match");
});

test("at 1440 the company, place and date of a row are no smaller than 14px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/jobs");
  await ready(page);
  const sizes = await rows(page).evaluateAll((items) =>
    items.flatMap((li) =>
      [...li.querySelectorAll("article p, article p *")].map((e) =>
        parseFloat(getComputedStyle(e).fontSize),
      ),
    ),
  );
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
});

test("only a nice-to-have carries a word, and the 70% group says why", async ({ page }) => {
  await page.goto("/jobs");
  await ready(page);
  const lines = rows(page).locator("[data-skill-line]");
  await expect(lines.filter({ hasText: /\(nice\s+to\s+have\)/ }).first()).toBeVisible();
  await expect(lines.filter({ hasText: "(must)" })).toHaveCount(0);
  const head = page.locator("[data-group-heading]").filter({ hasText: "70% or more" });
  await expect(async () => {
    if ((await head.count()) === 0) {
      await page.getByRole("button", { name: "Show more" }).click({ timeout: 1000 });
    }
    await expect(head).toHaveCount(1, { timeout: 1000 });
  }).toPass();
  await expect(head).toContainText("Nice-to-haves count less.");
  await expect(head.getByRole("link")).toHaveAttribute("href", "/methods");
});

for (const width of [320, 390, 600]) {
  test(`at ${width} the opened filters stand in two equal columns`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/jobs");
    await ready(page);
    await page.getByText("Filters and sorting").click();
    await expect(page.locator("form[aria-label='Filter jobs'] select").first()).toBeVisible();
    const boxes = await page.locator("form[aria-label='Filter jobs'] select").evaluateAll((all) =>
      all.map((e) => {
        const box = e.getBoundingClientRect();
        return [Math.round(box.left), Math.round(box.width)] as const;
      }),
    );
    expect(boxes).toHaveLength(6);
    expect(new Set(boxes.map(([left]) => left)).size, "two left edges").toBe(2);
    const widths = boxes.map(([, w]) => w);
    expect(Math.max(...widths) - Math.min(...widths), "one width").toBeLessThanOrEqual(1);
  });
}

for (const [language, name] of [
  ["sv", "Swedish"],
  ["en", "English"],
] as const) {
  test(`a ${name} ad says so before its quotes, and marks them`, async ({ page: opened }) => {
    let page = opened;
    const response = await page.request.post("/api/graphql", {
      data: { query: "{ jobs(first: 50) { edges { node { id language skills { slug } } } } }" },
    });
    const { data } = (await response.json()) as {
      data: { jobs: { edges: { node: { id: string; language: string; skills: unknown[] } }[] } };
    };
    const ad = data.jobs.edges
      .map((e) => e.node)
      .find((n) => n.language === language && n.skills.length > 0)!;
    page = await freshPage(page);
    await page.goto(`/jobs/${encodeURIComponent(ad.id)}`);
    const note = page.locator("[data-quoted]");
    await expect(note).toHaveText(`Quoted from the ad, in ${name}`);
    const quotes = page.locator("blockquote");
    await expect(quotes.first()).toHaveAttribute("lang", language);
    expect((await note.boundingBox())!.y).toBeLessThan((await quotes.first().boundingBox())!.y);
  });
}

for (const path of ["/jobs", "/methods"]) {
  test(`${path} states the match rule in the one sentence`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main")).toContainText(
      "You match an ad when you have 70% of the skills it asks for. Must-haves weigh most.",
    );
  });
}

test("orange is for 70 % or more: below the line a bar is filled in ink, on the list and the ad", async ({
  page: opened,
}) => {
  let page = opened;
  await page.goto("/jobs?sort=newest");
  await ready(page);
  const accent = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "var(--over)";
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  const fills = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((all) => [...new Set(all.map((el) => getComputedStyle(el).backgroundColor))]);
  const below = rows(page)
    .filter({ hasText: "below the" })
    .filter({ has: page.locator("[data-block=held]") })
    .first();
  const href = await below.getByRole("heading").getByRole("link").getAttribute("href");
  const id = await below.getAttribute("data-job");
  const inList = await fills(`li[data-job="${id}"] [data-block=held]`);
  expect(inList).toHaveLength(1);
  expect(inList).not.toContain(accent);
  page = await freshPage(page);
  await page.goto(href!);
  expect(await fills("[data-bar] [data-block=held]")).toEqual(inList);
});

test("the head counts your matches large and the ads below the line small", async ({ page }) => {
  await page.goto("/jobs");
  await ready(page);
  const sizes = await page
    .locator('main [data-metric="jobs.count"]')
    .evaluateAll((all) => all.slice(0, 2).map((el) => parseFloat(getComputedStyle(el).fontSize)));
  expect(sizes[1]).toBeLessThanOrEqual(14);
  expect(sizes[0]).toBeGreaterThanOrEqual(sizes[1]! * 1.4);
});

for (const path of ["/jobs", "/jobs?sort=newest"]) {
  test(`on a phone every bar on ${path} starts at the row's left edge, all one width`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await ready(page);
    const placed = await barred(page).evaluateAll((items) =>
      items.map((li) => {
        const box = (selector: string) => li.querySelector(selector)!.getBoundingClientRect();
        const [bar, title] = [box("[data-bar]"), box("h2")];
        return { off: Math.round(bar.left - title.left), width: Math.round(bar.width) };
      }),
    );
    expect(placed.length).toBeGreaterThan(5);
    expect(new Set(placed.map((row) => row.off))).toEqual(new Set([0]));
    expect(new Set(placed.map((row) => row.width)).size).toBe(1);
  });
}

for (const width of [390, 768, 1024, 1440]) {
  test(`at ${width} without skills there is no verdict, and the box to add one is there`, async ({
    page: opened,
  }) => {
    let page = opened;
    await page.setViewportSize({ width, height: 900 });
    const ad = (await liveAds(page.request)).find((a) => a.skills.length >= 3)!;
    await inEveryContext(page.context(), (context) =>
      context.addInitScript(() => {
        const key = "stackgap:simulator:v1";
        if (!localStorage.getItem(key)) localStorage.setItem(key, '{"v":1,"skills":[]}');
      }),
    );
    for (const path of ["/jobs", "/jobs?view=saved", `/jobs/${encodeURIComponent(ad.id)}`]) {
      page = await freshPage(page);
      await page.goto(path);
      await expect(page.getByText("Add your skills to see your match")).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Add a skill" })).toBeInViewport();
      await expect(page.getByRole("main")).not.toContainText(/(^|\D)0%|Below the/);
      await expect(page.locator("main [data-metric='job.match']")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    // no empty bar; one strip across the head with the five most asked, Save up by the title
    await expect(page.locator("[data-bar]")).toHaveCount(0);
    const strip = page.locator("[data-add]");
    await expect(
      strip.getByRole("list", { name: "Most asked for" }).getByRole("button"),
    ).toHaveCount(5);
    const box2 = (await strip.boundingBox())!;
    expect(box2.width).toBeGreaterThan(Math.min(width, 1280) * 0.85);
    const save = (await page.getByRole("button", { name: /^Save/ }).first().boundingBox())!;
    expect(save.y).toBeLessThan(box2.y);
    // a skill typed there is the visitor's everywhere
    const box = page.getByRole("combobox", { name: "Add a skill" });
    await box.click();
    await box.fill("Python");
    await page.getByRole("option", { name: /^Python/ }).click();
    await expect(page.locator("main [data-metric='job.match']")).toHaveCount(1);
    await expect(page.getByText(/^Your skills: /)).toContainText("Python");
  });
}

test("a list emptied by one's skills says so, offers the next step and the closest ads", async ({
  page: opened,
}) => {
  let page = opened;
  await page.goto("/jobs?skills=excel");
  await ready(page);
  await page.getByRole("checkbox", { name: "Only ads I match" }).check();
  await expect(page.getByRole("heading", { name: "You match none yet" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("fewer filters");
  await expect(page.getByRole("main")).toContainText(/\d[\d,]* ads? would match\./);
  await page.getByRole("link", { name: "Show the closest ads" }).click();
  await expect(page).not.toHaveURL(/over=/);
  await expect(rows(page).first()).toContainText("1 of");
  await page.getByRole("checkbox", { name: "Only ads I match" }).check();
  await page.getByRole("button", { name: /^Add (?!a skill)/ }).click();
  await expect(rows(page).first()).toContainText("you match this ad");
  // where the filters are the reason, they are still named
  page = await freshPage(page);
  await page.goto("/jobs?q=zzqqxx-no-such-ad&over=1");
  await ready(page);
  await expect(page.getByRole("heading", { name: "No ads for “zzqqxx-no-such-ad”" })).toBeVisible();
});

test("at 390 every skill's button stands in one column at the right", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ad = (await liveAds(page.request)).find(
    (a) => a.skills.length >= 3 && a.skills.some((s) => s.startsWith("embedded-systems:")),
  )!;
  await page.goto(`/jobs/${encodeURIComponent(ad.id)}?skills=python`);
  const rows_ = page.locator("[data-skill-row]");
  await expect(rows_).toHaveCount(ad.skills.length);
  await expect(rows_.first()).toBeVisible();
  for (let i = 0; i < ad.skills.length; i++) {
    const row = rows_.nth(i);
    const name = (await row.locator("h3").boundingBox())!;
    const button = (await row.getByRole("button").boundingBox())!;
    expect(button.x + button.width).toBeCloseTo(390 - 16, -1);
    expect(button.y).toBeLessThan(name.y + name.height);
  }
});

// No ad with four skills or more that names COBOL is near: nothing is offered (SPEC 11.4).
test("an empty list with no step to offer says so, and offers no skill", async ({ page }) => {
  await page.goto("/jobs?skills=cobol&over=1");
  await ready(page);
  const empty = page.locator("[data-empty]");
  await expect(empty).toContainText(
    "No ad with four skills or more that names COBOL is within two skills of a match.",
  );
  await expect(empty.getByRole("button", { name: /^Add / })).toHaveCount(0);
  await expect(empty.getByRole("link", { name: "Show the closest ads" })).toBeVisible();
});

// The step offered where a list is empty is taken within the filters, and keeps its number.
for (const filters of [
  "country=se&skills=excel",
  "source=platsbanken&skills=android",
  "source=greenhouse&skills=excel",
  "country=se&skills=android",
  "q=engineer&skills=excel",
]) {
  test(`an empty list under ${filters} promises what the list then gains`, async ({ page }) => {
    await page.goto(`/jobs?${filters}&over=1`);
    await ready(page);
    await expect(page.getByRole("heading", { name: "You match none yet" })).toBeVisible();
    const offer = page.locator("[data-empty] [data-metric='jobs.count']");
    await expect(offer).toBeVisible();
    await expect(page.locator("[data-empty]")).toContainText(
      "The step is chosen by ads naming four skills or more.",
    );
    const promised = Number(await offer.getAttribute("data-value"));
    expect(promised).toBeGreaterThan(0);
    await page.getByRole("button", { name: /^Add (?!a skill)/ }).click();
    await expect(page.getByRole("status").filter({ hasText: /ads? pass/ })).toContainText(
      `You match ${promised.toLocaleString("en-US")}`,
    );
  });
}

test("a row of an ad says its own weight: a segment as wide as it, filled when held", async ({
  page,
}) => {
  const ad = (await liveAds(page.request)).find(
    (a) => new Set(a.skills.map((s) => s.split(":")[1])).size > 1,
  )!;
  await page.goto(`/jobs/${encodeURIComponent(ad.id)}?skills=${ad.skills[0]!.split(":")[0]}`);
  const rows_ = page.locator("[data-skill-row]");
  await expect(rows_).toHaveCount(ad.skills.length);
  // rows are in the page but hidden until the visitor's own skills are read
  await expect(rows_.first()).toBeVisible();
  await expect(page.locator('[data-skill-row="held"]')).toHaveCount(1);
  for (let i = 0; i < ad.skills.length; i++) {
    const row = rows_.nth(i);
    await expect(row).toBeVisible();
    const said = row.locator("[data-number-source^='SPEC']");
    await expect(said).toHaveText(/^(1|1\.5|2)$/);
    const weight = Number(await said.textContent());
    const segment = row.locator("[data-swatch]");
    expect((await segment.boundingBox())!.width).toBeCloseTo(weight * 24, 0);
    const filled = await segment.evaluate(
      (e) => getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)",
    );
    expect(filled).toBe((await row.getAttribute("data-skill-row")) === "held");
  }
});

test("at 390 a row's words wrap in their own column, never under the segment", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // the longest name that some ad marks nice to have
  const nice = (a: { skills: string[] }) =>
    Math.max(0, ...a.skills.filter((s) => s.endsWith(":2")).map((s) => s.indexOf(":")));
  const ad = (await liveAds(page.request)).sort((a, b) => nice(b) - nice(a))[0]!;
  expect(nice(ad)).toBeGreaterThan(10);
  await page.goto(`/jobs/${encodeURIComponent(ad.id)}?skills=python`);
  const marked = page.locator("[data-skill-row]").filter({ hasText: "nice to have" });
  await expect(marked.first()).toBeVisible();
  for (const row of await marked.all()) {
    const slot = (await row.locator("[data-swatch]").locator("xpath=..").boundingBox())!;
    for (const words of await row.locator("h3, h3 ~ span:not(.sr-only)").all())
      expect((await words.boundingBox())!.x).toBeGreaterThanOrEqual(slot.x + slot.width);
  }
});

// The snapshot's made-up ads and the one whose line ran out in WebKit.
const AWKWARD = [1, 2, 3, 4, 5].map((n) => `platsbanken:edge-${n}`).concat("platsbanken:31911685");

/** Words cut short or running out of their line or the window, anywhere in the page. */
const faults = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const wide = document.documentElement.clientWidth;
    const found: string[] = [];
    if (document.documentElement.scrollWidth > wide) found.push("the page scrolls sideways");
    for (const e of document.querySelectorAll<HTMLElement>("main *")) {
      const words = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!words.length || e.closest("select, svg")) continue;
      // words for a screen reader only are clipped to a point on purpose
      let hidden: HTMLElement | null = e;
      while (hidden && getComputedStyle(hidden).clipPath !== "inset(50%)")
        hidden = hidden.parentElement;
      if (hidden) continue;
      let block = e;
      while (getComputedStyle(block).display === "inline") block = block.parentElement!;
      const range = document.createRange();
      const out = words.some((n) => {
        range.selectNodeContents(n);
        const edge = block.getBoundingClientRect().right;
        return [...range.getClientRects()].some(
          (r) => r.width > 0 && (r.right > edge + 0.5 || r.right > wide + 0.5),
        );
      });
      const cut =
        getComputedStyle(block).textOverflow === "ellipsis" ||
        (block.clientWidth > 0 && block.scrollWidth > block.clientWidth);
      if (out || cut)
        found.push(`${e.tagName}.${e.className}: ${e.textContent!.trim().slice(0, 60)}`);
    }
    return found;
  });

/** Every row's title and line at every width down to a phone's: a fault can need one exact width. */
const squeezed = (page: Page) =>
  rows(page).evaluateAll((items) =>
    items.flatMap((li) =>
      [...li.querySelectorAll<HTMLElement>("h2, h2 + p, [data-skill-line]")].flatMap((e) => {
        const out: string[] = [];
        for (let w = Math.ceil(e.getBoundingClientRect().width); w >= 200; w--) {
          e.style.width = `${w}px`;
          if (e.scrollWidth > e.clientWidth) out.push(`${w}px: ${e.textContent!.slice(0, 60)}`);
        }
        e.style.width = "";
        return out.slice(0, 3);
      }),
    ),
  );

for (const width of [320, 390, 768, 1024, 1440, 1920]) {
  test(`at ${width} no row's title or the line under it is cut`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const search of ["", "&q=Sigma+Technology+Software", "&q=Test+case&skills=python"]) {
      await page.goto(`/jobs?sort=newest${search}`);
      await ready(page);
      await expect(rows(page).first()).toBeVisible();
      await expect(rows(page).locator("h2").first()).toBeVisible();
      expect(await faults(page), search).toEqual([]);
      expect(await squeezed(page), search).toEqual([]);
    }
  });

  test(`at ${width} awkward names run out of no ad page and no saved row`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const id of AWKWARD) {
      await page.goto(`/jobs/${encodeURIComponent(id)}?skills=python`);
      await expect(page.locator("[data-skill-row]").first()).toBeVisible();
      expect(await faults(page), id).toEqual([]);
      const save = page.getByRole("button", { name: /^Saved?($|:)/ }).first();
      const answered = page.waitForResponse((r) => r.url().endsWith("/api/graphql"));
      await save.click();
      await answered;
      await expect(save).toHaveAttribute("aria-pressed", "true");
    }
    await page.goto("/jobs?view=saved&skills=python");
    await expect(rows(page)).toHaveCount(AWKWARD.length);
    await expect(rows(page).locator("[data-skill-line]").first()).toBeVisible();
    expect(await faults(page)).toEqual([]);
    expect(await squeezed(page)).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`at ${width} the thin matches are told as a part of all that match`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs");
    await ready(page);
    const all = page.locator("[data-group-heading]");
    const part = page.locator("[data-thin-heading]");
    await expect(part).toBeVisible();
    const total = (await all.locator("[data-metric='jobs.count']").getAttribute("data-value"))!;
    const some = Number((await part.locator("[data-number-source]").first().textContent())!);
    await expect(part).toContainText(`Too few skills to judge${some} of the ${total} ads`);
    await expect(part.locator("[data-metric='jobs.count']")).toHaveAttribute("data-value", total);
    expect(some).toBeLessThan(Number(total));
    // both heads have rows of their own
    await expect(rows(page).nth(0).locator("[data-thin-heading]")).toHaveCount(0);
    await expect(
      rows(page)
        .nth(Number(total) - some)
        .locator("[data-thin-heading]"),
    ).toBeVisible();
  });

  test(`at ${width} matches that are all thin stand under one head that says both`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/jobs?skills=java,spring,sql,docker,kubernetes");
    await ready(page);
    const head = page.locator("[data-group-heading]");
    await expect(head).toBeVisible();
    await expect(head).toContainText("70% or more");
    await expect(head).toContainText("Too few skills to judge");
    await expect(head).toContainText("only two or three");
    await expect(page.getByRole("heading", { name: /Too few skills|70% or more/ })).toHaveCount(1);
    await expect(rows(page).first().locator("[data-group-heading]")).toBeVisible();
    await expect(page.locator("[data-thin-heading]")).toHaveCount(1);
    const total = await head.locator("[data-metric='jobs.count']").getAttribute("data-value");
    // every ad it counts stands under it, before the line
    await expect(rows(page).nth(Number(total)).locator("[data-line-divider]")).toBeVisible();
  });
}
