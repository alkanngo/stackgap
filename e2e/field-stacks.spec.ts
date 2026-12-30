/**
 * The page with each likely stack, at four widths: nothing overlaps, no text is cut, and every
 * button under the field keeps its shape.
 */
import { noAdvice } from "../src/lib/match/advice";
import { findFaults, prepare } from "../scripts/verify-layout-check";
import { expect, test } from "./fixtures";
import { freshPage } from "./pages";
import { crowdedButtons, misshapenButtons, SWEEP_WIDTHS, sweptStacks } from "./stacks";

const PARTS = 12;

for (const width of SWEEP_WIDTHS) {
  for (let part = 0; part < PARTS; part++) {
    test(`the likely stacks keep the page whole at ${width} px, part ${part + 1}`, async ({
      page: first,
      baseURL,
    }) => {
      const stacks = (await sweptStacks(baseURL!)).filter((_, i) => i % PARTS === part);
      let page = first;
      await page.setViewportSize({ width, height: 900 });
      const wrong: string[] = [];
      for (const [i, stack] of stacks.entries()) {
        if (i > 0) page = await freshPage(page);
        await prepare(page);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(stack.length ? `/?skills=${stack.join(",")}` : "/");
        await expect(page.getByRole("application")).toHaveAttribute("data-flight", "landed");
        if (!stack.length) await page.getByRole("button", { name: "Enter my skills" }).click();
        // with no skills the way in is the panel of the most asked, else the row of next steps
        // an offer, or the words for a stack that no one or two skills take to a match
        await page
          .locator(".field-pill, .starter-skill")
          .or(page.getByText(noAdvice(["x"]).split(" names ")[0]!))
          .first()
          .waitFor();
        const faults = (await findFaults(page)).map((f) => `${f.kind}: ${f.detail}`);
        const name = stack.join(" + ") || "no skills";
        for (const fault of [
          ...faults,
          ...(await misshapenButtons(page)),
          ...(await crowdedButtons(page)),
        ]) {
          wrong.push(`${name}: ${fault}`);
        }
      }
      expect(wrong).toEqual([]);
    });
  }
}
