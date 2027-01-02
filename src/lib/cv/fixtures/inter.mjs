/**
 * Writes inter.pdf: node inter.mjs, with the Inter font installed. Chromium gives the signs beside
 * capitals private-use code points, as in many CVs. All invented.
 */
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<body style="font-family:Inter;font-size:14px">
<p>Testina Exempelsson
<h3>Skills</h3>
<p>C++, C#, T-SQL, CI/CD, (AWS)
<p>OBJECTIVE-C, SQL (MS) 2016-2018`);
await page.pdf({ path: fileURLToPath(new URL("inter.pdf", import.meta.url)) });
await browser.close();
