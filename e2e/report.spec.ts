import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext } from "@playwright/test";
import { EXAMPLE_SKILLS } from "../src/simulator/slice";
import { expect, test } from "./fixtures";

test("share as report: a frozen page with a copyable link that leads back", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("application")).toBeVisible();
  const over = await page.locator('main p [data-metric="stack.over"]').first().textContent();
  const skills = await page
    .getByRole("list", { name: "Skills counted as yours" })
    .getByRole("button")
    .count();

  await page.getByRole("button", { name: "Share this result" }).click();
  await expect(page).toHaveURL(/\/r\/[\w-]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Stack report" })).toBeVisible();
  await expect(page.getByText(/^Frozen on \d/)).toBeVisible();
  await expect(page.locator('main p [data-metric="report.count"]').first()).toHaveText(over!);
  // one hero, in words
  await expect(
    page.getByText(/^These \d+ skills match [\d,]+ of [\d,]+ scored ads\.$/),
  ).toBeVisible();
  // the figure and what it is out of stay together, on a phone too
  await page.setViewportSize({ width: 390, height: 844 });
  const figure = page.locator('[data-metric="report.count"]').first().locator("xpath=..");
  await expect(figure).toHaveText(/^[\d,]+ of [\d,]+$/);
  expect(await figure.evaluate((e) => e.getClientRects().length)).toBe(1);
  await expect(page.locator('[data-metric="report.skill.ads"]')).toHaveCount(skills);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /opengraph-image/,
  );

  // the ads are named, and the report is nobody's "current page" in the navigation
  await expect(page.locator('[data-metric="report.match.percent"]').first()).toBeVisible();
  // the picture: three groups short of the line, each with its number
  await expect(page.locator('[data-metric="report.reach"]').filter({ visible: true })).toHaveCount(
    3,
  );
  await expect(page.locator('nav[aria-label="Main"] [aria-current]')).toHaveCount(0);
  await expect(page).toHaveTitle(/ads? match/);

  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(
    page.getByText("Link copied.").or(page.getByText("Copy the address below.")),
  ).toBeVisible();

  await page.getByRole("link", { name: "Try these skills now" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('main p [data-metric="stack.over"]').first()).toHaveText(over!);
});

test("the report image is a PNG", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("application")).toBeVisible();
  await page.getByRole("button", { name: "Share this result" }).click();
  await expect(page).toHaveURL(/\/r\/[\w-]+$/);
  const image = await request.get(`${new URL(page.url()).pathname}/opengraph-image`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
});

test("an unknown report is a 404", async ({ page }) => {
  const response = await page.goto("/r/does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "There is no report at this address" }),
  ).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the report's picture is the front page's: the rings, and one left edge, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed");
    const offered = (await page.getByTestId("preview").textContent())!;
    const more = Number(/^([\d,]+) more if you learn /.exec(offered)![1]!.replaceAll(",", ""));
    await page.getByRole("button", { name: "Share this result" }).click();
    await expect(page).toHaveURL(/\/r\/[\w-]+$/);

    // the same words over the same rings, short of the line
    await expect(page.locator(".report-ring:visible")).toHaveText(offered);
    const short = page.locator('section[aria-label^="Ads short"] svg:visible');
    await expect(short.locator("circle[data-ring]")).toHaveCount(more);
    const pile = page.locator(".report-pile svg:visible");
    await expect(pile.locator('circle[fill="none"]')).toHaveCount(0);
    // and one filled dot for each match
    const over = page.locator('[data-metric="report.count"]').first();
    await expect(pile.locator('circle:not([fill="none"])')).toHaveCount(
      Number(await over.getAttribute("data-value")),
    );

    // the farthest dots start where the text does
    const left = await page
      .locator('section[aria-label^="Ads short"] :is(svg):visible')
      .evaluateAll((all) =>
        Math.min(
          ...all.flatMap((svg) => {
            const box = svg.getBoundingClientRect();
            const scale = box.width / (svg as SVGSVGElement).viewBox.baseVal.width;
            return [...svg.querySelectorAll("path")].map((path) => {
              const radius = Number(path.getAttribute("stroke-width")) / 2;
              return box.left + (path.getBBox().x - radius) * scale;
            });
          }),
        ),
      );
    const text = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(Math.abs(left - text.x)).toBeLessThanOrEqual(3);
  });
}

/** A report made through the API, and how many ads it says match. */
async function reportOf(request: APIRequestContext, skills: string[]) {
  const response = await request.post("/api/graphql", {
    data: {
      query: "mutation($s: [String!]!) { createReport(skills: $s) { id } }",
      variables: { s: skills },
    },
  });
  const { data } = (await response.json()) as { data: { createReport: { id: string } } };
  return `/r/${data.createReport.id}`;
}

// One skill matches nothing (an ad needs two to be scored, and one of two is under the line);
// two cloud platforms match a handful.
const STACKS = { many: [...EXAMPLE_SKILLS], few: ["aws", "azure"], none: ["python"] };
// One skill whose next steps are two together.
const PAIRED = ["android"];

for (const [name, skills] of Object.entries(STACKS)) {
  test(`at 1440 the report of ${name} matches is the front page's picture, with the tint beside the mass`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(await reportOf(request, skills));
    await expect(page.locator(".report-mass")).toBeVisible();
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    const [title, mass, band, matches, next, notes] = await Promise.all(
      ["title", "mass", "band", "matches", "next", "notes"].map((part) => box(`.report-${part}`)),
    );
    // the headline and skills, then the field: the mass left of the line, the tint past it
    expect(title!.y + title!.height).toBeLessThanOrEqual(mass!.y + 1);
    expect(band!.x).toBeGreaterThan(mass!.x + mass!.width - 1);
    expect(matches!.x).toBeCloseTo(band!.x, 0);
    expect(matches!.y).toBeCloseTo(band!.y + band!.height, 0);
    expect(next!.y).toBeGreaterThanOrEqual(mass!.y + mass!.height - 1);
    expect(notes!.y).toBeGreaterThanOrEqual(next!.y + next!.height - 1);
    const heading = page.locator(".report-matches h2");
    if (name === "none") {
      await expect(heading).toHaveText("Closest ads");
      await expect(page.locator(".report-matches li")).not.toHaveCount(0);
      await expect(page.locator(".report-matches li").first()).toContainText("Missing ");
      // the headline has said that nothing matches: the column begins with what is near
      await expect(page.locator(".report-band")).toContainText("1 skill away");
      await expect(page.locator(".report-band")).not.toContainText("No match yet");
    } else {
      await expect(heading).toHaveText("Best matches");
      const over = Number(
        await page.locator('[data-metric="report.count"]').first().getAttribute("data-value"),
      );
      await expect(page.locator(".report-matches li")).toHaveCount(Math.min(4, over));
    }
  });

  test(`at 390 the report of ${name} matches reads in the front page's order`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(await reportOf(request, skills));
    await expect(page.locator(".report-mass")).toBeVisible();
    const tops: number[] = [];
    for (const part of ["title", "next", "band", "mass", "matches", "notes"])
      tops.push((await page.locator(`.report-${part}`).boundingBox())!.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width} a report says what Stackgap is and offers its link at once`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto(await reportOf(request, STACKS.many));
    await expect(page.getByRole("button", { name: "Copy link" })).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByText("Stackgap reads live tech job ads and shows which ones"),
    ).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("link", { name: "Try your own." })).toHaveAttribute("href", "/");
  });
}

test("one list to learn next, the ringed step first and a pair said to be two", async ({
  page,
  request,
}) => {
  for (const skills of [["excel"], PAIRED, STACKS.many]) {
    await page.goto(await reportOf(request, skills));
    const list = page.getByRole("region", { name: "Learn next" });
    await expect(page.getByRole("heading", { name: /^Learn/ })).toHaveText(["Learn next"]);
    const first = list.getByRole("listitem").first();
    const shown = page.locator(".report-ring").filter({ visible: true });
    await expect(shown).toHaveText(/more\s*if\s*you\s*learn/);
    const ring = await shown.innerText();
    const [, count, name] = ring.replace(/\s+/g, " ").match(/^([\d,]+) more if you learn (.+)$/)!;
    await expect(first).toContainText(name!);
    await expect(first).toContainText(`+${count}`);
    await expect(first.getByText("Two together")).toHaveCount(name!.includes(" and ") ? 1 : 0);
  }
});

test("a report with no step to offer says which ads it looked at", async ({ page, request }) => {
  await page.goto(await reportOf(request, ["cobol"]));
  await expect(page.getByRole("main")).toContainText(
    "No ad with four skills or more that names COBOL is within two skills of a match.",
  );
  await expect(page.getByRole("region", { name: "Learn next" }).getByRole("listitem")).toHaveCount(
    0,
  );
});

for (const [head, stack] of [
  ["a skill", STACKS.many],
  ["two together", PAIRED],
] as const) {
  test(`the row of ${head} opens the front page with those skills added`, async ({
    page,
    request,
  }) => {
    await page.goto(await reportOf(request, stack));
    const rows = page
      .getByRole("region", { name: "Learn next" })
      .getByRole("listitem")
      .filter({ has: page.getByText("Two together"), visible: true });
    const single = page.getByRole("region", { name: "Learn next" }).getByRole("listitem").first();
    const link = (head === "two together" ? rows.first() : single).getByRole("link", {
      name: /^Try with .+ \+\d+ more ads?( Two together)?$/,
    });
    const added = new URL((await link.getAttribute("href"))!, page.url()).searchParams
      .get("skills")!
      .split(",");
    expect(added.slice(0, stack.length)).toEqual(stack);
    expect(added).toHaveLength(stack.length + (head === "two together" ? 2 : 1));
    await link.click();
    await expect(page).toHaveURL(/\/$/);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("stackgap:simulator:v1")))
      .toBe(JSON.stringify({ v: 1, skills: added }));
  });
}

for (const [name, skills] of Object.entries(STACKS)) {
  test(`a report of ${name} matches speaks of nobody`, async ({ page, request }) => {
    await page.goto(await reportOf(request, skills));
    const main = page.getByRole("main");
    await expect(main).toContainText("An ad matches when the skills are 70% of those it asks for.");
    await expect(main).not.toContainText(/you match|you cover|your skills/i);
    if (name !== "none")
      await expect(page.locator(".report-title")).toContainText(
        /These \d+ skills match [\d,]+ of [\d,]+ scored ads\./,
      );
  });
}

for (const [name, skills] of [
  ["many", STACKS.many],
  ["no", STACKS.none],
] as const) {
  for (const width of [1024, 1280, 1440, 1920]) {
    test(`at ${width} the tint is as tall as the picture, with ${name} matches`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(await reportOf(request, skills));
      await expect(page.locator(".report-mass")).toBeVisible();
      const box = async (part: string) => (await page.locator(`.report-${part}`).boundingBox())!;
      const mass = await box("mass");
      // under 1280 px the names stand below the picture, and the tint beside the mass is the band's
      const tint = await box(width < 1280 ? "band" : "matches");
      expect(Math.abs(tint.y + tint.height - (mass.y + mass.height))).toBeLessThanOrEqual(1);
    });
  }
}

test("at 1440 the headline is one line, with what to do about the report right of it", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(await reportOf(request, STACKS.many));
  const hero = page.locator(".report-title p.wide");
  await expect(hero).toBeVisible();
  expect((await hero.boundingBox())!.height).toBeLessThan(100);
  const words = (await hero.boundingBox())!;
  for (const action of [
    page.getByRole("button", { name: "Copy link" }),
    page.getByRole("link", { name: "Try these skills now" }),
  ]) {
    await expect(action).toBeInViewport({ ratio: 1 });
    const at = (await action.boundingBox())!;
    expect(at.y).toBeLessThan(words.y + words.height + 60);
    expect(at.x).toBeGreaterThan(720);
  }
});

for (const scheme of ["light", "dark"] as const) {
  test(`a report with no match passes axe, ${scheme}`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(await reportOf(request, STACKS.none));
    const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
    const found = await new AxeBuilder(options).analyze();
    const bad = found.violations.filter((v) => /serious|critical/.test(v.impact ?? ""));
    expect(bad.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });
}

// Stacks that match no ad, one, a few, dozens and hundreds on the live data.
const AMOUNTS = [
  ["react"],
  ["c", "linux", "git"],
  ["aws", "azure"],
  [...EXAMPLE_SKILLS],
  [...EXAMPLE_SKILLS, "cpp", "java", "kubernetes", "docker", "sql", "aws", "test-automation"],
];

test("no words of a report's picture print over other words or over its dots", async ({
  page,
  request,
}) => {
  for (const skills of AMOUNTS) {
    const path = await reportOf(request, skills);
    for (const width of [390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const hits = await page.evaluate(() => {
        // words by the ink of their lines, not by the box with its padding
        const boxes = (el: Element) => {
          if (el.matches("svg")) return [el.getBoundingClientRect()];
          const range = document.createRange();
          range.selectNodeContents(el);
          return [...range.getClientRects()];
        };
        const parts = [
          ".report-line .line-name",
          ".report-rule",
          ".report-none p",
          ".ring-label",
          ".report-head-match",
          ".report-pile svg",
          ".report-matches h2",
          ".report-matches li",
          ".report-mass svg",
        ].flatMap((selector) =>
          [...document.querySelectorAll(selector)].flatMap((el, n) =>
            boxes(el)
              .filter((box) => box.width > 1 && box.height > 1)
              .map((box) => ({ selector, n, box })),
          ),
        );
        return parts.flatMap((a, k) =>
          parts
            .slice(k + 1)
            .filter(
              (b) =>
                (a.selector !== b.selector || a.n !== b.n) &&
                Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
                Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1,
            )
            .map((b) => `${a.selector} over ${b.selector}`),
        );
      });
      expect(hits, `${skills.join(",")} at ${width}`).toEqual([]);
    }
  }
});

for (const width of [768, 1024, 1280]) {
  test(`at ${width} every ad a report names keeps a readable width`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const skills of [["cobol"], ["react"], ...AMOUNTS]) {
      await page.goto(await reportOf(request, skills));
      await expect(page.locator(".report-title")).toBeVisible();
      const widths = await page
        .locator(".report-matches li > div")
        .evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().width)));
      for (const found of widths) expect(found, `${skills}`).toBeGreaterThanOrEqual(150);
    }
  });
}

// The frozen best step is the front page's: a skill or a pair, the same number and the same rings.
const BEST_STEPS = [
  ["html"],
  ["react"],
  ["cobol"],
  ["android"],
  ["python"],
  ["aws", "azure"],
  ["c", "linux", "git"],
  ["kubeflow"],
  ["css"],
  ["javascript"],
  ["java"],
  ["sql"],
  ["docker"],
  ["php"],
  ["swift"],
  ["figma"],
  ["sap"],
  ["excel"],
  ["html", "css"],
  [...EXAMPLE_SKILLS],
];

for (const skills of BEST_STEPS) {
  test(`/ and the report ring the same step for ${skills.join(", ")}`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(await reportOf(request, skills));
    await expect(page.locator(".report-title")).toBeVisible();
    const ring = page.locator(".report-ring").filter({ visible: true });
    const said = (await ring.count()) ? (await ring.innerText()).replace(/\s+/g, " ").trim() : "";
    const promised = Number(said.match(/^([\d,]+)/)?.[1]?.replaceAll(",", "") ?? 0);
    const rings = page.locator(".report-mass [data-ring]").filter({ visible: true });
    await expect(rings).toHaveCount(promised);
    await page.goto(`/?skills=${skills.join(",")}`);
    await expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed");
    const offered = page
      .locator('[data-testid="preview"]')
      .filter({ hasText: "more if you learn" });
    if (said) await expect(offered.first()).toHaveText(said);
    else await expect(offered).toHaveCount(0);
  });
}

/* The longest names the taxonomy has, as a pair: today's ads may offer no such step, so it is set. */
const LONG_PAIR = "Microsoft Configuration Manager and Model-based systems engineering";
const PAIR_PLACES = [
  { path: null, name: ".report-step-name" },
  { path: "/", name: ".next .next-name" },
  { path: "/methods", name: "section#next p.wide" },
  { path: "/jobs?skills=excel&over=1", name: "[data-empty] button" },
];

for (const width of [320, 360]) {
  test(`a long pair's name stays within ${width} px wherever a step is named`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const report = await reportOf(request, [...EXAMPLE_SKILLS]);
    for (const place of PAIR_PLACES) {
      await page.goto(place.path ?? report);
      const name = page.locator(place.name).first();
      await expect(name).toBeAttached();
      await page.waitForLoadState("networkidle");
      const right = await name.evaluate((element, long) => {
        element.textContent = element.tagName === "BUTTON" ? `Add ${long}` : long;
        return element.getBoundingClientRect().right;
      }, LONG_PAIR);
      // on / the steps are a row that scrolls sideways, a name to a line: the page stays as wide
      if (place.path !== "/") expect(right, place.name).toBeLessThanOrEqual(width);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, place.name).toBeLessThanOrEqual(width);
    }
  });
}

for (const saved of [null, ["cobol", "docker"]]) {
  const which = saved ? "over saved skills, saying so" : "with nothing saved";
  test(`"Try these skills now" opens the shared stack ${which}`, async ({ page, request }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const report = await reportOf(request, ["react", "git"]);
    const stored = () => page.evaluate(() => localStorage.getItem("stackgap:simulator:v1"));
    await page.goto(report);
    if (saved) {
      await page.evaluate(
        (skills) => localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills })),
        saved,
      );
      await page.reload();
    }
    const before = await stored();
    const name = saved ? "Try these skills now (replaces yours)" : "Try these skills now";
    const link = page.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    await page.reload();
    await expect(link).toBeVisible();
    // the next steps' links say the same, under their heading
    const next = page.locator('section[aria-labelledby="next"]');
    await expect(next.locator("li a").first()).toBeVisible();
    const note = next.getByText("Opening one replaces your saved skills.");
    await expect(note).toHaveCount(saved ? 1 : 0);
    // reading a report changes nothing of the visitor's
    expect(await stored()).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );

    await link.click();
    await expect(page).toHaveURL(/\/$/);
    const shared = async () => JSON.parse((await stored()) ?? "null")?.skills;
    await expect.poll(shared).toEqual(["react", "git"]);
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await shared()).toEqual(["react", "git"]);
    // the saved stack is now the report's: the button has nothing to replace
    await page.goto(report);
    await expect(
      page.getByRole("link", { name: "Try these skills now", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Opening one replaces your saved skills.")).toHaveCount(0);
  });
}

// the match rule is long: on one line it pushed the page wider than the window
test("no window from 1024px up scrolls sideways for the words at the line", async ({
  page,
  request,
}) => {
  const paths = ["/", await reportOf(request, STACKS.many), await reportOf(request, STACKS.none)];
  for (const width of [1024, 1100, 1180, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of paths) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const spare = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(spare, `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});
