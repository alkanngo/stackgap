import type { BrowserContext, Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";
import type { FieldPayload } from "../src/contract";
import { fieldModel } from "../src/field/summary";
import { FULL_SKILLS } from "../src/lib/match";

export const dots = (page: Page) => page.getByRole("application");
export const over = (page: Page) => page.locator('main p [data-metric="stack.over"]');
export const count = async (page: Page) => Number(await over(page).getAttribute("data-value"));
export const pill = (page: Page, slot: number) =>
  page.locator(`.field-row[data-slot="${slot}"] .field-pill`);
export const pills = (page: Page) => page.locator(".field-row .field-pill");
export const steps = (page: Page) =>
  page
    .getByRole("list", { name: "Skills that move ads over the 70% line" })
    .getByRole("button", { name: /^Add / });
export const chips = (page: Page) =>
  page.getByRole("list", { name: "Skills counted as yours" }).locator("li[data-chip] button");
export const done = (page: Page) => page.getByTestId("done");
export const delta = (page: Page) => page.getByTestId("delta");
/** The sentence that says whose the skills are. */
export const note = (page: Page) => page.locator(".tools-note");
/** What the chips are said to be: the example, an edited one, or my own. */
export const whose = (page: Page) => page.locator("#skills-heading");
export const seeAds = (page: Page) => page.getByRole("button", { name: "See which ads" });
export const search = (page: Page) => page.getByRole("combobox", { name: "Add a skill" });
/** The box to type a skill in: on a phone, behind the chip that opens it. */
export async function adding(page: Page) {
  const open = page.getByRole("button", { name: "Add a skill", exact: true });
  if (await open.isVisible()) await open.click();
  return search(page);
}
/** The buttons of the empty state. */
export const asked = (page: Page) =>
  page.getByRole("list", { name: "Most asked for" }).getByRole("button");
export const landed = (page: Page) => expect(dots(page)).toHaveAttribute("data-flight", "landed");

/** The page with its dots drawn and the saved skills read. */
export async function open(page: Page, path = "/") {
  await page.goto(path);
  await landed(page);
}

/** The count the first step promises, read before choosing it. */
export const promised = async (page: Page, slot = 0) =>
  Number(
    await page
      .locator(`.field-row[data-slot="${slot}"] .field-pill [data-metric]`)
      .getAttribute("data-value"),
  );

/** The numbers over the groups short of the line, far to near. */
export const groups = (page: Page) =>
  page
    // the groups short of the line: those without a score are no distance from it
    .locator('.group-label:not([data-group="unscored"]) .group-count:visible')
    .allTextContents()
    .then((all) => all.map((text) => Number(text.replaceAll(",", ""))));

export async function startWithMine(page: Page) {
  await page.getByRole("button", { name: "Enter my skills" }).click();
  await expect(chips(page)).toHaveCount(0);
  await landed(page);
}

/**
 * Where the dots of the matches are drawn, in the viewport: on a phone their own box under the line;
 * on a wide screen the panel past the line, on the rows of the mass.
 */
export const pileBox = (page: Page) =>
  page.evaluate(() => {
    const turned = window.matchMedia("(max-width: 1023.98px)").matches;
    if (turned) {
      const { x, y, width, height } = document
        .querySelector('[data-dots="over"]')!
        .getBoundingClientRect();
      return { x, y, width, height };
    }
    const line = document.querySelector("[data-line]")!.getBoundingClientRect();
    const mass = document.querySelector('[data-dots="mass"]')!.getBoundingClientRect();
    // as wide as its columns, which the page is told
    const goal = document.querySelector(".goal")!;
    const width = Number.parseFloat(getComputedStyle(goal).getPropertyValue("--h-match"));
    return { x: line.right, y: mass.top, width, height: mass.height };
  });

/** The box of the group one skill away (beside the line, the whole mass): where its rings are. */
export const nearBox = (page: Page) =>
  page.evaluate(() => {
    const turned = window.matchMedia("(max-width: 1023.98px)").matches;
    const { x, y, width, height } = document
      .querySelector(`[data-dots="${turned ? "one" : "mass"}"]`)!
      .getBoundingClientRect();
    return { x, y, width, height };
  });

/**
 * The dots of the pile as they are painted (in the light scheme): how many filled dots its box
 * holds, how many rings, and how many of its pixels are in the accent. Or so of another box.
 */
export const painted = async (page: Page, at = pileBox) =>
  page.evaluate(
    (box) => {
      const canvas = document.querySelector<HTMLCanvasElement>("[data-field] canvas")!;
      const from = canvas.getBoundingClientRect();
      const scale = canvas.width / from.width;
      const { data, width, height } = canvas
        .getContext("2d")!
        .getImageData(
          Math.round((box.x - from.left) * scale) - 2,
          Math.round((box.y - from.top) * scale) - 2,
          Math.round(box.width * scale) + 4,
          Math.round(box.height * scale) + 4,
        );
      // any trace of the accent, so that a thin ring stays whole
      const accent = new Uint8Array(width * height);
      const solid = new Uint8Array(width * height);
      let area = 0;
      for (let k = 0; k < accent.length; k++) {
        const [r, g, , a] = [0, 1, 2, 3].map((c) => data[k * 4 + c]!) as number[];
        if (a! < 48 || r! <= 150 || r! - g! <= 40) continue;
        // two thin rings side by side share only the faintest of their edges
        if (a! >= 96) accent[k] = 1;
        if (a! < 128) continue;
        solid[k] = 1;
        area++;
      }
      // a ring is a dot not yet there: nowhere is its line as thick as the core of a dot
      const reach = Math.ceil(scale);
      const core = (k: number) => {
        for (let y = -reach; y <= reach; y++) {
          for (let x = -reach; x <= reach; x++) if (!solid[k + y * width + x]) return false;
        }
        return true;
      };
      // dots a pixel apart smear into each other: the filled ones are told apart by their cores
      const cores = new Uint8Array(width * height);
      for (let k = 0; k < cores.length; k++) if (solid[k] && core(k)) cores[k] = 1;
      /** How many pieces `mask` falls into, and whether each holds a core. Clears it. */
      const pieces = (mask: Uint8Array, seen: (cored: boolean) => void) => {
        for (let k = 0; k < mask.length; k++) {
          if (!mask[k]) continue;
          let cored = false;
          const open = [k];
          mask[k] = 0;
          while (open.length) {
            const at = open.pop()!;
            cored ||= core(at);
            for (const next of [at - 1, at + 1, at - width, at + width]) {
              if (mask[next]) {
                mask[next] = 0;
                open.push(next);
              }
            }
          }
          seen(cored);
        }
      };
      let blobs = 0;
      let rings = 0;
      pieces(cores, () => blobs++);
      pieces(accent, (cored) => !cored && rings++);
      return { blobs, rings, area };
    },
    await at(page),
  );

/**
 * Presses `button` and looks at every frame while the newly moved dots of one box stand out, which
 * the canvas says with `data-standing`: the most ink and accent that the box held then, what it
 * holds once they have settled, and the accent it held in any frame.
 */
export const standOut = (button: Locator, box: "mass" | "over") =>
  button.evaluate(
    (element, box) =>
      new Promise<{
        most: { accent: number; ink: number };
        rest: { accent: number; ink: number };
        everAccent: number;
      }>((finish) => {
        const canvas = document.querySelector<HTMLCanvasElement>('[role="application"] canvas')!;
        const read = () => {
          const from = canvas.getBoundingClientRect();
          const at = document.querySelector(`[data-dots="${box}"]`)!.getBoundingClientRect();
          const scale = canvas.width / from.width;
          const { data } = canvas
            .getContext("2d")!
            .getImageData(
              (at.left - from.left) * scale,
              (at.top - from.top) * scale,
              at.width * scale,
              at.height * scale,
            );
          let accent = 0;
          let ink = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3]! < 128) continue;
            if (data[i]! > 150 && data[i]! - data[i + 1]! > 60) accent++;
            else if (data[i]! < 80 && data[i + 1]! < 80 && data[i + 2]! < 80) ink++;
          }
          return { accent, ink };
        };
        const most = { accent: 0, ink: 0 };
        let everAccent = 0;
        let stood = false;
        const look = () => {
          const seen = read();
          everAccent += seen.accent;
          if (canvas.dataset.standing !== undefined) {
            stood = true;
            most.accent = Math.max(most.accent, seen.accent);
            most.ink = Math.max(most.ink, seen.ink);
          } else if (stood) return finish({ most, rest: seen, everAccent });
          requestAnimationFrame(look);
        };
        (element as HTMLElement).click();
        requestAnimationFrame(look);
      }),
    box,
  );

/**
 * The boxes of the ads short of the line: one mass where the line stands upright, else one block for
 * each group, nearest first.
 */
export const short = (page: Page) =>
  page.locator(
    ["mass", "one", "two", "more", "unscored"]
      .map((key) => `[data-dots="${key}"]:visible`)
      .join(", "),
  );

/**
 * A stack for the tests that need a state the example does not give: a skill to take away whose
 * going moves many ads, a long name to offer back, more ads one skill away than a row holds.
 */
export const EMBEDDED = ["c", "python", "linux", "git", "agile", "ci-cd", "embedded-systems"];

/** Start from that stack, saved as this visitor's example; what the test then does is kept. */
export const embedded = (on: Page | BrowserContext) =>
  on.addInitScript((skills) => {
    const key = "stackgap:simulator:v1";
    if (!sessionStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({ v: 1, skills, example: true }));
      sessionStorage.setItem(key, "set");
    }
  }, EMBEDDED);

/** The four of the data profile (SPEC 11.4), saved as the visitor's own: one step moves many ads. */
export const dataStack = (page: Page) =>
  page.addInitScript(() => {
    const skills = ["python", "sql", "pandas", "airflow", "git"];
    if (!localStorage.getItem("stackgap:simulator:v1"))
      localStorage.setItem("stackgap:simulator:v1", JSON.stringify({ v: 1, skills }));
  });

/** What the words by the total say of the newly matched ads with only two or three skills. */
export const thinSaid = async (page: Page) => {
  const said = page.getByTestId("thin").locator("[data-value], [data-number-source]").first();
  if (!(await page.getByTestId("thin").count())) return 0;
  return Number(
    (await said.getAttribute("data-value")) ?? (await said.textContent())!.replaceAll(",", ""),
  );
};

/**
 * The matches that the last `added` of the saved skills brought, worked out from the payload: those
 * that name four skills or more, which an offer counts, and those that name fewer.
 */
export async function brought(page: Page, added: number) {
  const owned = await page.evaluate(
    () => JSON.parse(localStorage.getItem("stackgap:simulator:v1")!).skills as string[],
  );
  const payload = (await (await page.request.get("/api/field")).json()) as FieldPayload;
  const had = new Set(fieldModel(payload, owned.slice(0, -added)).over);
  const fresh = [...fieldModel(payload, owned).over].filter((ad) => !had.has(ad));
  const full = fresh.filter((ad) => payload.offsets[ad + 1]! - payload.offsets[ad]! >= FULL_SKILLS);
  return { full: full.length, thin: fresh.length - full.length };
}

/**
 * After a step is taken: the matches the offer promised are exactly those of four skills or more,
 * those with fewer are said beside them, and the total holds both. Returns how many came in all.
 */
export async function expectMoved(page: Page, before: number, promised: number, added = 1) {
  await expect(done(page)).toBeVisible();
  const moved = await brought(page, added);
  expect(moved.full).toBe(promised);
  expect(await thinSaid(page)).toBe(moved.thin);
  await expect(over(page)).toHaveAttribute("data-value", String(before + promised + moved.thin));
  return promised + moved.thin;
}
