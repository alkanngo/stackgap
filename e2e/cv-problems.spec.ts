/** Every way an import can fail says so in place, in plain words, with a way forward. */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  choose,
  chooseThrough,
  confirmBox,
  cvFile,
  pasteBox,
  problem,
  stored,
  type Chosen,
} from "./cv-helpers";
import { open, search, whose } from "./field-helpers";
import { expect, test } from "./fixtures";

const another = (page: Page) => page.getByRole("button", { name: "Choose another file" });

const FILES: [string, () => Chosen, RegExp][] = [
  [
    "not a PDF",
    () => ({ name: "cv.docx", mimeType: "application/msword", buffer: Buffer.from("PK words") }),
    /not a PDF\. Save your CV as a PDF, or paste its text\./,
  ],
  [
    "over 10 MB",
    () => ({
      name: "big.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(10 * 1024 * 1024)]),
    }),
    /over 10 MB/,
  ],
  ["locked", () => cvFile("locked"), /locked with a password/],
  ["broken", () => cvFile("broken"), /could not be read: it may be damaged/],
  ["a scan", () => cvFile("scan"), /no text in that file, so it is probably a scan/],
  ["without skills", () => cvFile("no-skills"), /found no skills that job ads ask for/],
];

for (const [name, file, words] of FILES) {
  test(`a file that is ${name}`, async ({ page }) => {
    await open(page);
    await choose(page, file());
    await expect(page.getByRole("alert").filter({ hasText: words })).toBeVisible();
    await expect(confirmBox(page)).toHaveCount(0);
    await expect(whose(page)).toHaveText("Example: a frontend developer");
    expect(await stored(page)).toBeNull();
    // the ways forward are real buttons, and the first has the focus
    const ways = problem(page).getByRole("button");
    await expect(ways.first()).toBeFocused();
    expect(await ways.count()).toBeGreaterThanOrEqual(2);
    for (const way of await ways.all())
      expect((await way.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // the same file once more is read once more, and a good one after it
    await chooseThrough(page, another(page), file());
    await expect(page.getByRole("alert").filter({ hasText: words })).toBeVisible();
    await chooseThrough(page, another(page), cvFile("cv"));
    await expect(confirmBox(page)).toBeVisible();
  });
}

test("from a problem to pasting, and to typing", async ({ page }) => {
  await open(page);
  await choose(page, cvFile("scan"));
  await problem(page).getByRole("button", { name: "Paste text instead" }).click();
  await expect(pasteBox(page)).toBeFocused();
  await pasteBox(page).fill("Nothing here that an ad would ask for.");
  await page.getByRole("button", { name: "Find my skills" }).click();
  await expect(problem(page)).toContainText("found no skills");
  // the words are still there, to be changed
  await expect(pasteBox(page)).toHaveValue("Nothing here that an ad would ask for.");
  await problem(page).getByRole("button", { name: "Type my skills" }).click();
  await expect(search(page)).toBeFocused();
  await expect(page.getByRole("heading", { name: "Add the skills you know" })).toBeVisible();
  await expect(problem(page)).toHaveCount(0);
});

test("Type my skills after a problem does not empty a stack of one's own", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("stackgap:simulator:v1", '{"v":1,"skills":["rust"]}'),
  );
  await open(page);
  await page.getByRole("button", { name: "Replace with a CV" }).click();
  await choose(page, cvFile("no-skills"));
  await problem(page).getByRole("button", { name: "Type my skills" }).click();
  await expect(problem(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove Rust" })).toBeVisible();
});

for (const way of ["file", "paste"] as const) {
  test(`a reader that cannot be loaded reads the same ${way} when tried again`, async ({
    page,
    context,
  }) => {
    await open(page);
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    if (way === "file") await choose(page, cvFile("cv"));
    else {
      await page.getByRole("button", { name: "Paste text instead" }).click();
      await pasteBox(page).fill("Five years of Python with PostgreSQL.");
      await page.getByRole("button", { name: "Find my skills" }).click();
    }
    await expect(page.getByRole("alert").filter({ hasText: "could not be loaded" })).toBeVisible();
    await expect(problem(page).getByRole("button", { name: "Type my skills" })).toBeVisible();
    await context.setOffline(false);
    // no file chooser and no reload: what was handed over is still here
    await problem(page).getByRole("button", { name: "Try again" }).click();
    await expect(confirmBox(page)).toBeVisible();
  });
}

test("a read under way can be cancelled, and comes to nothing", async ({ page }) => {
  await open(page);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/_next/static/**", async (route) => {
    await held;
    await route.continue();
  });
  await choose(page, cvFile("cv"));
  await expect(page.getByRole("status").filter({ hasText: "Reading your CV…" })).toBeVisible();
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(page.getByRole("button", { name: "Choose your CV (PDF)" })).toBeFocused();
  release();
  await page.waitForTimeout(1500);
  await expect(confirmBox(page)).toHaveCount(0);
  expect(await stored(page)).toBeNull();
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in the ${colorScheme} scheme`, () => {
    test.use({ colorScheme, reducedMotion: "reduce" });

    test("axe finds nothing serious in the problem, the paste box or the list", async ({
      page,
    }) => {
      const serious = async () =>
        (await new AxeBuilder({ page }).analyze()).violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
      await open(page);
      await choose(page, cvFile("no-skills"));
      await expect(problem(page)).toBeVisible();
      expect(await serious()).toEqual([]);
      await problem(page).getByRole("button", { name: "Paste text instead" }).click();
      expect(await serious()).toEqual([]);
      await pasteBox(page).fill("Python and React.");
      await page.getByRole("button", { name: "Find my skills" }).click();
      await confirmBox(page).getByRole("button", { name: "Remove React" }).click();
      expect(await serious()).toEqual([]);
    });
  });
}
