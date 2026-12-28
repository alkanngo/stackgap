import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const rows = (page: Page) => page.getByTestId("job-list").getByRole("listitem");
const savedTab = (page: Page) => page.getByRole("link", { name: /^Saved/ });

/** Resolves when the server has answered a save or unsave. */
const answered = (page: Page) =>
  page.waitForResponse((r) => r.request().postData()?.includes("mutation") === true);

async function firstRow(page: Page) {
  await page.goto("/jobs?sort=newest");
  await expect(page.getByRole("status").filter({ hasText: /ads match|ad matches/ })).toBeAttached();
  const row = rows(page).first();
  return {
    title: await row.getByRole("heading", { level: 2 }).innerText(),
    button: row.getByRole("button", { name: /^Saved?:/ }),
  };
}

test("saving from the list survives a reload, and can be undone", async ({ page, context }) => {
  const { title, button } = await firstRow(page);
  expect((await context.cookies()).filter((c) => c.name === "sg_visitor")).toEqual([]);

  const done = answered(page);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await done;
  const [cookie] = (await context.cookies()).filter((c) => c.name === "sg_visitor");
  expect(cookie?.httpOnly).toBe(true);

  await savedTab(page).click();
  await expect(page).toHaveURL(/view=saved/);
  await expect(rows(page)).toContainText([title]);
  await page.reload();
  await expect(rows(page)).toContainText([title]);

  const kept = rows(page)
    .first()
    .getByRole("button", { name: /^Saved?:/ });
  const removed = answered(page);
  await kept.click();
  await expect(kept).toHaveAttribute("aria-pressed", "false");
  await removed;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Nothing saved yet" })).toBeVisible();
});

test("saving from the ad shows in the list", async ({ page }) => {
  const { title } = await firstRow(page);
  await page.getByRole("link", { name: title, exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByText(/one anonymous cookie/)).toBeVisible();
  const button = page.getByRole("button", { name: /^Saved?:/ });
  const done = answered(page);
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await done;
  await page.getByRole("link", { name: "Jobs" }).last().click();
  await expect(
    rows(page)
      .first()
      .getByRole("button", { name: /^Saved?:/ }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("a failed save is taken back and explained", async ({ page }) => {
  const { button } = await firstRow(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/graphql", async (route) => {
    if (!route.request().postData()?.includes("mutation SaveJob")) return route.continue();
    await held;
    await route.fulfill({ status: 500, body: "{}" });
  });
  await button.click();
  // Shown as saved before the server has answered.
  await expect(button).toHaveAttribute("aria-pressed", "true");
  release();
  await expect(rows(page).first().getByRole("alert")).toHaveText(
    "Not saved. The server did not answer. Try again.",
  );
  await expect(button).toHaveAttribute("aria-pressed", "false");
});
