/** A skill typed before the page has come alive, as on a slow phone, is taken over. */
import { expect, test } from "./fixtures";

// the pages whose skill box is in the server's HTML
const PATHS = ["/", "/trends", "/trends?data=sweden"];

for (const path of PATHS) {
  test(`takes over what was typed before the page came alive on ${path}`, async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/_next\/static\/.*\.js/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(path, { waitUntil: "commit" });
    const box = page.getByRole("combobox", { name: /skill/i }).first();
    await box.fill("Kotlin");
    await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(0);
    release();
    await page
      .getByRole("option", { name: /^Kotlin\b/ })
      .first()
      .click();
    await expect(box).toHaveValue("");
    await expect(page.getByRole("button", { name: /^Remove Kotlin/ }).first()).toBeAttached();
  });
}
