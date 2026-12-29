import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext } from "@playwright/test";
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
  await expect(page.getByText(/^These \d+ skills match [\d,]+ ads?\.$/)).toBeVisible();
  // the figure and its word stay together, on a phone too
  await page.setViewportSize({ width: 390, height: 844 });
  const figure = page.locator('[data-metric="report.count"]').first().locator("xpath=..");
  await expect(figure).toHaveText(/^[\d,]+ ads?\.$/);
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
    const more = Number(/^\+([\d,]+) with /.exec(offered)![1]!.replaceAll(",", ""));
    await page.getByRole("button", { name: "Share this result" }).click();
    await expect(page).toHaveURL(/\/r\/[\w-]+$/);

    // the same words beside the same rings
    await expect(page.locator(".report-pile .ring-label")).toHaveText(offered);
    const pile = page.locator(".report-pile svg:visible");
    await expect(pile.locator("circle")).toHaveCount(more);
    // and one filled dot for each match: each run of a row draws its length and one
    const filled = await pile
      .locator("path")
      .evaluate((path) =>
        [...path.getAttribute("d")!.matchAll(/h([\d.]+)/g)].reduce(
          (sum, run) => sum + Math.round(Number(run[1])) + 1,
          0,
        ),
      );
    const over = page.locator('[data-metric="report.count"]').first();
    expect(filled).toBe(Number(await over.getAttribute("data-value")));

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

const EXAMPLE = ["python", "linux", "java", "ci-cd", "agile", "test-automation"];
// One skill matches nothing (an ad needs two to be scored, and one of two is under the line);
// two cloud platforms match a handful.
const STACKS = { many: EXAMPLE, few: ["aws", "azure"], none: ["python"] };

for (const [name, skills] of Object.entries(STACKS)) {
  test(`at 1440 the report of ${name} matches is the front page's picture, with no blank tint`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(await reportOf(request, skills));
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
    // the tint ends with what it holds
    const last = (await page.locator(".report-matches section > :last-child").boundingBox())!;
    expect(matches!.y + matches!.height - (last.y + last.height)).toBeLessThan(16);
    const heading = page.locator(".report-matches h2");
    if (name === "none") {
      await expect(heading).toHaveText("Closest ads");
      await expect(page.locator(".report-matches li")).not.toHaveCount(0);
      await expect(page.locator(".report-matches li").first()).toContainText("Missing ");
      await expect(page.locator(".report-band")).toContainText("No match yet");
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
    const tops: number[] = [];
    for (const part of ["title", "next", "band", "mass", "matches", "notes"])
      tops.push((await page.locator(`.report-${part}`).boundingBox())!.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
}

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
