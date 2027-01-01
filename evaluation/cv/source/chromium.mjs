// Prints the HTML CVs with Chromium, the way a browser's "Save as PDF" does.
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

// Two of the templates draw their own footer; the others get it in the page margin.
const footers = {
  "cv-05": "Fictional CV, made for testing",
  "cv-12": "Fictional CV, made for testing",
};

const browser = await chromium.launch();
const page = await browser.newPage();
for (const id of ["cv-01", "cv-05", "cv-12"]) {
  await page.goto(`file://${here(`${id}.html`)}`);
  const footer = footers[id];
  await page.pdf({
    path: here(`../pdf/${id}.pdf`),
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: Boolean(footer),
    headerTemplate: "<span></span>",
    footerTemplate: `<div style="width:100%;text-align:center;font-size:7px;color:#888">${footer}</div>`,
  });
}
await browser.close();
