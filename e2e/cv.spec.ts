/** A CV as the way in: chosen, dropped or pasted, confirmed, and only then counted. */
import type { Page } from "@playwright/test";
import {
  choose,
  chooseButton,
  chooseThrough,
  confirmBox,
  cvBytes,
  cvFile,
  drop,
  found,
  IN_CV,
  importCv,
  pasteBox,
  problem,
  seeMatches,
  stored,
  storedSkills,
} from "./cv-helpers";
import { chips, count, landed, open, over, search, whose } from "./field-helpers";
import { expect, test } from "./fixtures";
import { wideFallback } from "./pages";

const pdf = (name: string) => ({
  name: `${name}.pdf`,
  type: "application/pdf",
  bytes: cvBytes(name),
});
const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true });

/** Nothing has been taken: the example as it was, and nothing saved. */
async function untouched(page: Page, before: number) {
  await expect(confirmBox(page)).toHaveCount(0);
  await expect(whose(page)).toHaveText("Example: a frontend developer");
  await expect(over(page)).toHaveAttribute("data-value", String(before));
  expect(await stored(page)).toBeNull();
}

test("a PDF is chosen, confirmed and counted as one step that Undo takes back", async ({
  page,
}) => {
  await open(page);
  const before = await count(page);
  await choose(page, cvFile("cv"));
  await expect(confirmBox(page)).toBeVisible();
  await expect(found(page)).toHaveCount(IN_CV.length);
  await expect(confirmBox(page)).toContainText(`${IN_CV.length} skills found in your CV.`);
  // the line of the CV, with the word marked in it
  const react = found(page).filter({ has: page.getByRole("button", { name: "Remove React" }) });
  await expect(react).toContainText("Built the booking pages in React and TypeScript");
  await expect(react.locator("mark")).toHaveText("React");
  // nothing counts yet
  await expect(over(page)).toHaveAttribute("data-value", String(before));
  expect(await stored(page)).toBeNull();

  await seeMatches(page).click();
  await expect(confirmBox(page)).toHaveCount(0);
  await expect(whose(page)).toHaveText("My skills");
  await expect(whose(page)).toBeFocused();
  await expect(whose(page)).toBeInViewport();
  await expect(over(page)).toBeInViewport({ ratio: 1 });
  await landed(page);
  expect(await count(page)).not.toBe(before);
  expect(await storedSkills(page)).toEqual(IN_CV);
  // only the skills are kept
  expect(Object.keys((await stored(page))!)).toEqual(["v", "skills"]);
  await expect(
    page.getByRole("status").filter({
      hasText: `${IN_CV.length} skills from your CV. You match ${(await count(page)).toLocaleString("en-US")} ad`,
    }),
  ).toBeAttached();
  // the large way in has folded to one button
  await expect(chooseButton(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Replace with a CV" })).toBeVisible();

  await undo(page).click();
  await untouched(page, before);
  await expect(undo(page)).toHaveAttribute("aria-disabled", "true");
});

test("a file dropped anywhere is the CV, and the browser stays on the page", async ({ page }) => {
  await open(page);
  const address = page.url();
  const other = { name: "photo.txt", type: "text/plain", bytes: Buffer.from("not a CV") };
  // on the footer, far from the box, and with another file before the PDF
  const kept = await drop(page, [other, pdf("cv")], {
    target: "footer",
    during: async () => {
      await expect(page.getByText("Drop your CV (PDF) to read it here")).toBeVisible();
    },
  });
  expect(kept).toBe(true);
  await expect(page.getByText("Drop your CV (PDF) to read it here")).toHaveCount(0);
  await expect(confirmBox(page)).toBeVisible();
  await expect(found(page)).toHaveCount(IN_CV.length);
  expect(page.url()).toBe(address);
  await seeMatches(page).click();
  await expect(whose(page)).toHaveText("My skills");
  // and again, where the box has folded away
  expect(await drop(page, [pdf("cv")])).toBe(true);
  await expect(confirmBox(page)).toBeVisible();
  // under the dialog a drop takes nothing, and still leads nowhere
  expect(await drop(page, [pdf("no-skills")])).toBe(true);
  await expect(confirmBox(page)).toBeVisible();
  expect(page.url()).toBe(address);
});

test("pasted text: an empty box says what to do, and Ctrl+Enter sends", async ({ page }) => {
  await open(page);
  const before = await count(page);
  await page.getByRole("button", { name: "Paste text instead" }).click();
  await expect(pasteBox(page)).toBeFocused();
  await expect(pasteBox(page)).toHaveAttribute("spellcheck", "false");
  await expect(pasteBox(page)).toHaveAttribute("autocomplete", "off");
  await page.getByRole("button", { name: "Find my skills" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Paste the text" })).toBeVisible();
  await expect(confirmBox(page)).toHaveCount(0);
  await expect(pasteBox(page)).toBeFocused();
  await pasteBox(page).fill("Five years of Python and Django, with PostgreSQL and Docker.");
  await pasteBox(page).press("Control+Enter");
  await expect(found(page)).toHaveCount(4);
  await seeMatches(page).click();
  await expect(whose(page)).toHaveText("My skills");
  expect(await storedSkills(page)).toEqual(["django", "docker", "postgresql", "python"]);
  // the words have gone with the box
  await expect(pasteBox(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Replace with a CV" }).click();
  await page.getByRole("button", { name: "Paste text instead" }).click();
  await expect(pasteBox(page)).toHaveValue("");
  await expect(over(page)).not.toHaveAttribute("data-value", String(before));
});

/** The names a CV may give each skill of `cv.pdf`. */
const WORDS = [
  ["React"],
  ["TypeScript"],
  ["Next.js"],
  ["Node.js"],
  ["PostgreSQL"],
  ["Docker"],
  ["Kubernetes"],
  ["AWS"],
  ["JavaScript"],
  ["HTML"],
  ["CSS"],
  ["Git"],
];

for (const width of [390, 1440]) {
  test(`every row shows its own word, marked, in its line, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    // a line far longer than is shown, with the words at its start, middle and end
    const filler = "and then some more words about the work ".repeat(6);
    await page.getByRole("button", { name: "Paste text instead" }).click();
    await pasteBox(page).fill(
      `Built it with React ${filler}and TypeScript ${filler}with Node.js and PostgreSQL.`,
    );
    await page.getByRole("button", { name: "Find my skills" }).click();
    await expect(found(page)).toHaveCount(4);
    await expect(found(page).locator("mark")).toHaveText([
      "React",
      "TypeScript",
      "Node.js",
      "PostgreSQL",
    ]);
    for (const mark of await found(page).locator("mark").all()) await expect(mark).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(confirmBox(page)).toHaveCount(0);
    await expect(pasteBox(page)).toBeFocused();
    // the pasted words are still there: closing their box brings the file button back
    await page.getByRole("button", { name: "Close" }).click();
    await choose(page, cvFile("cv"));
    await expect(found(page)).toHaveCount(WORDS.length);
    const marked = await found(page).locator("mark").allTextContents();
    expect(marked.sort()).toEqual(WORDS.flat().sort());
  });
}

test("skills are removed, put back and added before they count", async ({ page }) => {
  await open(page);
  await choose(page, cvFile("cv"));
  const dialog = confirmBox(page);
  const remove = dialog.getByRole("button", { name: "Remove React" });
  await remove.click();
  const back = dialog.getByRole("button", { name: "Put back React" });
  await expect(back).toBeFocused();
  // its row stays where it was, struck through
  await expect(found(page)).toHaveCount(IN_CV.length);
  await expect(
    found(page)
      .filter({ has: page.getByRole("button", { name: "Put back React" }) })
      .locator("s"),
  ).toHaveText("React");
  await expect(confirmBox(page)).toContainText(`${IN_CV.length - 1} skills kept`);
  await back.click();
  await expect(confirmBox(page)).toContainText(`${IN_CV.length} skills kept`);
  await dialog.getByRole("button", { name: "Remove Git" }).click();

  const add = dialog.getByRole("combobox", { name: "Add a skill" });
  await add.fill("kot");
  // the list of skills takes the first Escape, the dialog stays
  await add.press("Escape");
  await expect(dialog).toBeVisible();
  await add.fill("kotl");
  await add.press("Enter");
  await expect(found(page).first()).toContainText("Kotlin");
  await expect(found(page).first()).toContainText("Added by you");
  await seeMatches(page).click();
  await expect(whose(page)).toHaveText("My skills");
  expect(await storedSkills(page)).toEqual([...IN_CV.filter((s) => s !== "git"), "kotlin"].sort());
});

test("with none kept there is nothing to see, and it says why", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Paste text instead" }).click();
  await pasteBox(page).fill("I write Python.");
  await page.getByRole("button", { name: "Find my skills" }).click();
  await confirmBox(page).getByRole("button", { name: "Remove Python" }).click();
  await expect(seeMatches(page)).toHaveAttribute("aria-disabled", "true");
  await expect(confirmBox(page)).toContainText("Keep at least one skill to see your matches.");
  await seeMatches(page).click({ force: true });
  await expect(confirmBox(page)).toBeVisible();
});

test("Cancel, Close, Escape and Back leave everything as it was", async ({ page }) => {
  await open(page);
  const before = await count(page);
  const address = page.url();
  const ways = [
    () => confirmBox(page).getByRole("button", { name: "Cancel" }).click(),
    () => confirmBox(page).getByRole("button", { name: "Close" }).click(),
    () => page.keyboard.press("Escape"),
    () => page.goBack().then(() => {}),
  ];
  for (const leave of ways) {
    // the same file again: it can be chosen as often as one likes
    await choose(page, cvFile("cv"));
    await confirmBox(page).getByRole("button", { name: "Remove React" }).click();
    await leave();
    await untouched(page, before);
    expect(page.url()).toBe(address);
    await expect(chooseButton(page)).toBeFocused();
  }
  // nothing was remembered of the last one
  await choose(page, cvFile("cv"));
  await expect(confirmBox(page)).toContainText(`${IN_CV.length} skills kept`);
});

test("skills of one's own are replaced, said beforehand, and Undo brings them back", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("stackgap:simulator:v1"))
      localStorage.setItem("stackgap:simulator:v1", '{"v":1,"skills":["rust","go"]}');
  });
  await open(page);
  await expect(whose(page)).toHaveText("My skills");
  await expect(chooseButton(page)).toHaveCount(0);
  const fold = page.getByRole("button", { name: "Replace with a CV" });
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  // opened from its button the box does not offer to empty the stack
  await expect(page.getByRole("button", { name: "Type my skills" })).toHaveCount(0);
  await choose(page, cvFile("cv"));
  await expect(confirmBox(page)).toContainText(
    "These replace your 2 skills. Undo brings them back.",
  );
  await seeMatches(page).click();
  await expect(chips(page)).toHaveCount(IN_CV.length);
  await undo(page).click();
  await expect(chips(page)).toHaveCount(2);
  expect(await storedSkills(page)).toEqual(["go", "rust"]);
});

test("with no skills the way in is there, quietly", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Type my skills" }).click();
  await expect(search(page)).toBeFocused();
  await expect(page.getByRole("heading", { name: "Add the skills you know" })).toBeVisible();
  await expect(chooseButton(page)).toHaveCount(0);
  const quiet = page.getByRole("button", { name: "Import a CV" });
  await expect(quiet).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await quiet.click();
  await importCv(page);
  await expect(chips(page)).toHaveCount(IN_CV.length);
});

test("a long CV says how much of it was read", async ({ page }) => {
  await open(page);
  await choose(page, cvFile("long"));
  await expect(confirmBox(page)).toContainText("Only the first 30 of 32 pages were read.");
});

test("the example is kept only once it has been edited", async ({ page }) => {
  await open(page);
  const keep = page.getByRole("button", { name: "Keep this example" });
  await expect(keep).toHaveCount(0);
  await chips(page).first().click();
  await expect(whose(page)).toHaveText("Example, edited");
  await expect(keep).toBeVisible();
  // still someone else's skills: the way in keeps its size
  await expect(chooseButton(page)).toBeVisible();
});

test("without scripts there is no way in that would not work", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "See which tech jobs your CV matches, and what to learn next.",
  );
  await expect(page.locator(".cv-box")).toBeHidden();
  await context.close();
});

test("a visitor with skills of their own is never painted the large way in", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("stackgap:simulator:v1", '{"v":1,"skills":["python"]}');
    const seen = { shown: false };
    Object.assign(window, { seen });
    const look = () => {
      if (document.querySelector(".cv-box")?.checkVisibility()) seen.shown = true;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((done) => setTimeout(done, 800));
    await route.continue();
  });
  await open(page);
  expect(
    await page.evaluate(() => (window as unknown as { seen: { shown: boolean } }).seen),
  ).toEqual({ shown: false });
});

/** What a stranger is shown before scrolling: what it is, what to do, and the result explained. */
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`a first visit says what this is, what to do and what is shown, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const phone = width < 1024;
    const whole = [
      page.getByRole("heading", { level: 1 }),
      chooseButton(page),
      page.getByText("Your CV never leaves your browser."),
      page.getByRole("button", { name: "Paste text instead" }),
      page.getByRole("button", { name: "Type my skills" }),
      whose(page),
      page.getByRole("list", { name: "Skills counted as yours" }),
      over(page),
      page.getByText("ads match this example"),
      // what a dot is, and what the line means, at the dots
      page.locator(phone ? ".phone-key" : ".field-lede"),
      page.locator(".line-label"),
      ...(phone
        ? [
            page.locator('[data-dots="over"]'),
            page.locator('[data-dots="one"]'),
            // a first visit's phone has room for two of the nearest
            page.getByRole("list", { name: "Best matches" }).locator("li").nth(1),
          ]
        : [page.getByRole("list", { name: "Best matches" }).locator("li").first()]),
    ];
    for (const part of whole) await expect(part).toBeInViewport({ ratio: 1 });
    // the markup kept for a browser without JavaScript is not on show
    await expect(page.locator(".field-top > noscript")).toBeHidden();
    await expect(page.locator(phone ? ".phone-key" : ".field-lede")).toContainText(
      /Each dot is one of [\d,]+ live/,
    );
    // a good part of the field on a wide screen
    if (!phone) await expect(page.locator('[data-dots="mass"]')).toBeInViewport({ ratio: 0.8 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    for (const control of [
      chooseButton(page),
      page.getByRole("button", { name: "Paste text instead" }),
      page.getByRole("button", { name: "Type my skills" }),
    ])
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // one button stands out
    const solid = await page.locator("main button").evaluateAll((all) =>
      all
        .filter(
          (b) => b.checkVisibility() && getComputedStyle(b).backgroundColor !== "rgba(0, 0, 0, 0)",
        )
        .filter((b) => b.matches(".bg-ink"))
        .map((b) => b.textContent),
    );
    expect(solid).toEqual(["Choose your CV (PDF)"]);
  });
}

test.describe("by touch alone on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("from the file to the matches", async ({ page }) => {
    await open(page);
    // there is nothing to drag with a finger
    if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches))
      await expect(page.getByText("or drop it here")).toBeHidden();
    const chooser = page.waitForEvent("filechooser");
    await chooseButton(page).tap();
    await (await chooser).setFiles(cvFile("cv"));
    const dialog = confirmBox(page);
    // what decides stays in sight while the rows are many
    await expect(seeMatches(page)).toBeInViewport({ ratio: 1 });
    const remove = dialog.getByRole("button", { name: "Remove TypeScript" });
    expect((await remove.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await remove.tap();
    await dialog.getByRole("button", { name: "Put back TypeScript" }).tap();
    await dialog.getByRole("button", { name: "Remove AWS" }).tap();
    await seeMatches(page).tap();
    await expect(dialog).toHaveCount(0);
    await expect(whose(page)).toHaveText("My skills");
    // brought to the result: whose skills, the chips and the count, none cut at the top
    for (const part of [whose(page), page.locator(".chips"), over(page)])
      await expect(part).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(
      page.getByRole("list", { name: "Best matches" }).locator("li").first(),
    ).toBeInViewport();
    expect(await storedSkills(page)).toEqual(IN_CV.filter((s) => s !== "aws"));
    // and back again by finger, from the one button
    await page.getByRole("button", { name: "Replace with a CV" }).tap();
    await page.getByRole("button", { name: "Paste text instead" }).tap();
    await expect(pasteBox(page)).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).tap();
    await page.getByRole("button", { name: "Replace with a CV" }).tap();
    await expect(chooseButton(page)).toHaveCount(0);
  });
});

test("the keyboard alone: choose, remove, see, and Escape gives the focus back", async ({
  page,
  browserName,
}) => {
  // listened for from the start: a listener added with the key press can come too late for it
  page.on("filechooser", () => {});
  await open(page);
  // WebKit keeps Tab to form fields unless Option is held, as Safari does
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  const tabTo = async (target: ReturnType<typeof chooseButton>) => {
    for (let i = 0; i < 60; i++) {
      if (await target.evaluate((e) => e === document.activeElement)) return;
      await page.keyboard.press(tab);
    }
    throw new Error("never reached by Tab");
  };
  await tabTo(chooseButton(page));
  const byEnter = async () => {
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Enter");
    await (await chooser).setFiles(cvFile("cv"));
    await expect(confirmBox(page)).toBeVisible();
  };
  await byEnter();
  await page.keyboard.press("Escape");
  await expect(confirmBox(page)).toHaveCount(0);
  await expect(chooseButton(page)).toBeFocused();
  await byEnter();
  const remove = confirmBox(page).getByRole("button", { name: "Remove React" });
  await tabTo(remove);
  await page.keyboard.press("Space");
  await expect(confirmBox(page).getByRole("button", { name: "Put back React" })).toBeFocused();
  await tabTo(seeMatches(page));
  await page.keyboard.press("Enter");
  await expect(whose(page)).toBeFocused();
  expect(await storedSkills(page)).toEqual(IN_CV.filter((s) => s !== "react"));

  // the way to pasting, and out of it again
  await tabTo(page.getByRole("button", { name: "Replace with a CV" }));
  await page.keyboard.press("Enter");
  const paste = page.getByRole("button", { name: "Paste text instead" });
  await expect(chooseButton(page)).toBeFocused();
  await tabTo(paste);
  await page.keyboard.press("Enter");
  await expect(pasteBox(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(pasteBox(page)).toHaveCount(0);
  await expect(paste).toBeFocused();
  // and once more folds the box away
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Replace with a CV" })).toBeFocused();
});

test("the same file chosen from another button", async ({ page }) => {
  await open(page);
  await choose(page, { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("words") });
  const again = page.getByRole("button", { name: "Choose another file" });
  await expect(again).toBeFocused();
  await chooseThrough(page, again, cvFile("cv"));
  await expect(confirmBox(page)).toBeVisible();
});

const said = (page: Page) => page.getByRole("status").filter({ hasText: "from your CV" });

test("what an import brought is said once, and not again after a later change", async ({
  page,
}) => {
  await open(page);
  await importCv(page);
  await expect(said(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(said(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await landed(page);
  await expect(said(page)).toHaveCount(0);
});

test("no shortcut acts behind the list of found skills", async ({ page }) => {
  await open(page);
  await importCv(page);
  const before = await storedSkills(page);
  await page.getByRole("button", { name: "Replace with a CV" }).click();
  await choose(page, cvFile("cv"));
  await confirmBox(page).getByRole("button", { name: "Remove React" }).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(confirmBox(page)).toBeVisible();
  expect(await storedSkills(page)).toEqual(before);
});

test("Escape in Add a skill clears the words before it closes anything", async ({ page }) => {
  await open(page);
  await choose(page, cvFile("cv"));
  const box = confirmBox(page).getByRole("combobox", { name: "Add a skill" });
  await confirmBox(page).getByRole("button", { name: "Remove React" }).click();
  await expect(confirmBox(page).getByRole("button", { name: "Put back React" })).toBeFocused();
  // words that match no skill
  await box.fill("zzzz");
  await page.keyboard.press("Escape");
  await expect(box).toHaveValue("");
  await expect(confirmBox(page)).toBeVisible();
  // words that match, whose list is closed first
  await box.fill("Pyth");
  await page.keyboard.press("Escape");
  await expect(box).toHaveValue("Pyth");
  await page.keyboard.press("Escape");
  await expect(box).toHaveValue("");
  await expect(confirmBox(page).getByRole("button", { name: "Put back React" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmBox(page)).toHaveCount(0);
});

for (const [name, leave] of [
  ["Cancel", (page: Page) => confirmBox(page).getByRole("button", { name: "Cancel" }).click()],
  ["Escape", (page: Page) => page.keyboard.press("Escape")],
] as const) {
  test(`a CV dropped on a folded way in: ${name} gives the focus to the button`, async ({
    page,
  }) => {
    await open(page);
    await importCv(page);
    await drop(page, [pdf("cv")]);
    await expect(confirmBox(page)).toBeVisible();
    await leave(page);
    await expect(confirmBox(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Replace with a CV" })).toBeFocused();
  });
}

test("a problem from a dropped file is seen from far down, and closing keeps the focus", async ({
  page,
}) => {
  await open(page);
  await importCv(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await drop(page, [pdf("scan")]);
  await expect(problem(page)).toBeInViewport({ ratio: 1 });
  await expect(problem(page).getByRole("button", { name: "Paste text instead" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(problem(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Replace with a CV" })).toBeFocused();
});

test("the docked list of ads takes nothing from a drop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await page.getByRole("button", { name: "See which ads" }).click();
  await expect(page.locator("dialog.ad-docked")).toBeVisible();
  await drop(page, [pdf("cv")]);
  await expect(confirmBox(page)).toBeVisible();
});

test("no form for the CV is in the page before its scripts", async ({ page }) => {
  const html = await (await page.request.get("/")).text();
  expect(html).not.toContain("<textarea");
  await open(page);
  await page.getByRole("button", { name: "Paste text instead" }).click();
  // without a name, nothing of it could be sent by a form
  expect(await pasteBox(page).getAttribute("name")).toBeNull();
});

for (const name of ["Replace with a CV", "Import a CV"] as const) {
  test(`${name} by keyboard leads into the box, and Escape back`, async ({ page }) => {
    await open(page);
    if (name === "Replace with a CV") await importCv(page);
    else {
      await page.getByRole("button", { name: "Type my skills" }).click();
      await expect(search(page)).toBeFocused();
    }
    const button = page.getByRole("button", { name });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(chooseButton(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(chooseButton(page)).toHaveCount(0);
    await expect(button).toBeFocused();
  });
}

for (const leave of ["Cancel", "Close", "Escape"] as const) {
  test(`pasted words are still there after ${leave} in the list of skills`, async ({ page }) => {
    const words = "Five years of Python with PostgreSQL.";
    await open(page);
    await page.getByRole("button", { name: "Paste text instead" }).click();
    await pasteBox(page).fill(words);
    await page.getByRole("button", { name: "Find my skills" }).click();
    await expect(confirmBox(page)).toBeVisible();
    if (leave === "Escape") await page.keyboard.press("Escape");
    else await confirmBox(page).getByRole("button", { name: leave, exact: true }).click();
    await expect(confirmBox(page)).toHaveCount(0);
    await expect(pasteBox(page)).toHaveValue(words);
    await expect(pasteBox(page)).toBeFocused();
    // taken, they are dropped
    await page.getByRole("button", { name: "Find my skills" }).click();
    await seeMatches(page).click();
    await page.getByRole("button", { name: "Replace with a CV" }).click();
    await page.getByRole("button", { name: "Paste text instead" }).click();
    await expect(pasteBox(page)).toHaveValue("");
  });
}

test("the very skills one has replace nothing, and leave Undo as it was", async ({ page }) => {
  await open(page);
  await importCv(page);
  // one change of one's own, which Undo is to take back afterwards
  await page.getByRole("button", { name: "Remove React" }).click();
  const without = await storedSkills(page);
  await page.getByRole("button", { name: "Replace with a CV" }).click();
  await choose(page, cvFile("cv"));
  await expect(confirmBox(page)).toContainText("These replace your");
  await confirmBox(page).getByRole("button", { name: "Remove React" }).click();
  await expect(confirmBox(page)).not.toContainText("These replace your");
  await seeMatches(page).click();
  expect(await storedSkills(page)).toEqual(without);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  expect(await storedSkills(page)).toContain("react");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("one line says a CV needs it, and leads to the ads", async ({ page }) => {
    // Playwright stops scripts from running, yet its parser still skips <noscript>: the tags
    // are taken off, which leaves the page as a browser with JavaScript off reads it
    await page.route(
      (url) => url.pathname === "/",
      async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        expect(html).toContain('<noscript><p class="cv-noscript">');
        const body = html.replace(/<noscript>(<p class="cv-noscript">.*?<\/p>)<\/noscript>/s, "$1");
        await route.fulfill({ response, body });
      },
    );
    await page.goto("/");
    await expect(page.getByText("Reading a CV needs JavaScript.")).toBeInViewport();
    await expect(chooseButton(page)).toBeHidden();
    await page.getByRole("link", { name: "browse the job ads" }).click();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(page.getByTestId("job-list").getByRole("listitem").first()).toBeVisible();
  });
});

test("with skills of one's own, the region never lies over the way to replace them", async ({
  page,
}) => {
  // in the widest font the page has to stand, where the line ran under the select
  await wideFallback(page);
  await open(page);
  await importCv(page);
  for (const width of [320, 360, 375, 390, 412, 430, 639]) {
    await page.setViewportSize({ width, height: 844 });
    const button = (await page.getByRole("button", { name: "Replace with a CV" }).boundingBox())!;
    const select = (await page.getByRole("combobox", { name: "Region" }).boundingBox())!;
    const apart =
      button.x + button.width <= select.x ||
      button.y >= select.y + select.height ||
      button.y + button.height <= select.y;
    expect(apart, `at ${width}: ${JSON.stringify({ button, select })}`).toBe(true);
    expect(button.x + button.width).toBeLessThanOrEqual(width);
  }
});
