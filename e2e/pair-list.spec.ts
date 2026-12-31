/** Where the best offer is two skills together, its ads can be seen: as many as it says. */
import { expect, test } from "./fixtures";

/** Stacks whose best step is a pair in the snapshot. */
for (const skills of ["android", "html"]) {
  test(`the best step of ${skills} lists exactly the ads behind its number`, async ({ page }) => {
    await page.goto(`/?skills=${skills}`);
    await expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed");
    const best = page.locator(".field-row").filter({ has: page.locator(".next-best") });
    await expect(best.locator(".next-count")).toHaveAttribute("data-pair", "true");
    const promised = Number(await best.locator("[data-metric]").getAttribute("data-value"));
    const name = (await best.locator(".next-name").textContent())!;

    await page.getByRole("button", { name: "See which ads" }).click();
    const list = page.getByRole("dialog", {
      name: new RegExp(`${name} together move over the 70% line$`),
    });
    await expect(list.getByRole("link").first()).toBeVisible();
    await expect(list.getByRole("button", { name: `${name} +${promised}` })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const more = list.getByRole("button", { name: "Show more" });
    while (await more.count()) await more.click();
    // one row may stand for several openings of one title at one company
    const rows = await list.getByRole("link").allTextContents();
    const ads = rows.reduce((sum, row) => sum + Number(/(\d+) openings/.exec(row)?.[1] ?? 1), 0);
    expect(ads).toBe(promised);
    for (const row of rows) expect(row).toContain(`with ${name}`);
  });
}
