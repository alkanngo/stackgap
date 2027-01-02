import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

/** An invented CV of e2e/cv (e2e/cv/make.py writes them). */
export const cvFile = (name: string) => `e2e/cv/${name}.pdf`;
export const cvBytes = (name: string) => readFileSync(cvFile(name));

/** What the reader finds in `cv.pdf`. */
export const IN_CV = [
  "aws",
  "css",
  "docker",
  "git",
  "html",
  "javascript",
  "kubernetes",
  "nextjs",
  "nodejs",
  "postgresql",
  "react",
  "typescript",
];

export const chooseButton = (page: Page) =>
  page.getByRole("button", { name: "Choose your CV (PDF)" });
export const confirmBox = (page: Page) =>
  page.getByRole("dialog", { name: "We found these skills" });
export const found = (page: Page) =>
  confirmBox(page).getByRole("list", { name: "Skills found" }).getByRole("listitem");
export const seeMatches = (page: Page) =>
  confirmBox(page).getByRole("button", { name: /^See my matches/ });
export const problem = (page: Page) => page.locator(".cv-problem");
export const pasteBox = (page: Page) =>
  page.getByRole("textbox", { name: "Paste the text of your CV" });

export type Chosen = string | { name: string; mimeType: string; buffer: Buffer };

/** Presses what opens the file chooser and hands it `file`. */
export async function chooseThrough(page: Page, button: Locator, file: Chosen) {
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles(file);
}
export const choose = (page: Page, file: Chosen) => chooseThrough(page, chooseButton(page), file);

/** What the browser keeps of the skills: null where nothing was ever changed. */
export const stored = (page: Page) =>
  page.evaluate(() => {
    const saved = localStorage.getItem("stackgap:simulator:v1");
    return saved === null ? null : (JSON.parse(saved) as { skills: string[]; example?: boolean });
  });

export const storedSkills = async (page: Page) => [...((await stored(page))?.skills ?? [])].sort();

export async function importCv(page: Page) {
  await choose(page, cvFile("cv"));
  await expect(confirmBox(page)).toBeVisible();
  await seeMatches(page).click();
  await expect(confirmBox(page)).toHaveCount(0);
  // the dialog's last word comes two frames later: the focus on the skills, and the page's top
  await expect(page.locator("#skills-heading")).toBeFocused();
}

/**
 * Drags real files over the page and drops them on `target`, as a pointer from the desktop would.
 * Returns whether the drop was kept from the browser, which would else leave the page for the file.
 */
export async function drop(
  page: Page,
  files: { name: string; type: string; bytes: Buffer }[],
  { target = "body", during = async () => {} } = {},
) {
  const transfer = await page.evaluateHandle(
    (files) => {
      const data = new DataTransfer();
      for (const { name, type, base64 } of files) {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], name, { type }));
      }
      return data;
    },
    files.map(({ bytes, ...file }) => ({ ...file, base64: bytes.toString("base64") })),
  );
  await page.dispatchEvent(target, "dragenter", { dataTransfer: transfer });
  await page.dispatchEvent(target, "dragover", { dataTransfer: transfer });
  await during();
  return page.evaluate(
    ([target, data]) => {
      const event = new DragEvent("drop", {
        dataTransfer: data as DataTransfer,
        bubbles: true,
        cancelable: true,
      });
      document.querySelector(target as string)!.dispatchEvent(event);
      return event.defaultPrevented;
    },
    [target, transfer] as const,
  );
}
