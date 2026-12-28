/**
 * Proof that verify:layout sees what it claims to: small pages with one fault each, and one page
 * of things that look like faults and are not. Run before the real pages, every time.
 */
import type { Browser } from "@playwright/test";
import { findFaults, type Fault } from "./verify-layout-check";

const page = (body: string) =>
  `<!doctype html><style>body{margin:0;font:16px/20px sans-serif;width:100%}
  div,p{margin:0}.at{position:absolute;white-space:nowrap}</style><body>${body}</body>`;

const DOT = `<canvas width="300" height="100" style="position:absolute;top:0;left:0"></canvas>
  <script>const c=document.querySelector("canvas").getContext("2d");c.fillRect(20,15,8,8)</script>`;

interface Case {
  name: string;
  html: string;
  expect: Partial<Record<Fault["kind"], number>>;
}

const CASES: Case[] = [
  {
    name: "two texts that overlap",
    html: `<div class="at" style="top:10px;left:10px">One more skill</div>
      <div class="at" style="top:18px;left:40px">ads short of the line</div>`,
    // the later one also paints over the earlier one
    expect: { overlap: 1, covered: 1 },
  },
  {
    name: "text under an opaque box that lets clicks through",
    html: `<p class="at" style="top:10px;left:10px">score.</p>
      <div class="at" style="top:0;left:0;width:200px;height:50px;background:#fff;pointer-events:none"></div>`,
    expect: { covered: 1 },
  },
  {
    name: "a canvas dot on text",
    html: `${DOT}<p class="at" style="top:10px;left:10px">score.</p>`,
    expect: { covered: 1 },
  },
  {
    name: "text cut with no ellipsis",
    html: `<div style="width:60px;overflow:hidden;white-space:nowrap">a sentence too long</div>`,
    expect: { cut: 1 },
  },
  {
    name: "a line cut off at the bottom",
    html: `<div style="height:28px;overflow:hidden">first<br>second</div>`,
    expect: { cut: 1 },
  },
  {
    name: "a page wider than its window",
    html: `<div style="width:2000px">wide</div>`,
    expect: { overflow: 1 },
  },
  {
    name: "nothing wrong",
    html: `${DOT}
      <p class="at" style="top:40px;left:10px">clear of the dot</p>
      <p class="at" style="top:10px;left:10px;background:#fff">on its own ground</p>
      <p style="padding-top:70px;width:90px;font-size:64px;line-height:48px">12 34</p>
      <div style="width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">a sentence too long</div>
      <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">for screen readers</span>
      <p style="pointer-events:none">not clickable</p>
      <p style="position:relative">under a clear box<span style="position:absolute;inset:0"></span></p>
      <p>Words <b>and bold ones</b> in a line.</p>
      <div style="width:80px;overflow:auto;white-space:nowrap">this one scrolls sideways</div>
      <div style="visibility:hidden;margin-top:-20px">hidden</div>
      <div style="height:21px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1">clamped<br>away</div>
      <p style="margin-top:-1px">right below the clamp</p>
      <p>a line above a tight figure</p>
      <p style="font-size:48px;line-height:40px">10.5%</p>`,
    expect: {},
  },
];

/** The failures of the self-test itself; none when every case is judged right. */
export async function selfTest(browser: Browser): Promise<string[]> {
  const wrong: string[] = [];
  const tab = await browser.newPage({ viewport: { width: 400, height: 600 } });
  try {
    for (const { name, html, expect } of CASES) {
      await tab.setContent(page(html));
      const faults = await findFaults(tab);
      const count: Record<string, number> = {};
      for (const { kind } of faults) count[kind] = (count[kind] ?? 0) + 1;
      const same = Object.keys({ ...count, ...expect }).every(
        (kind) => count[kind] === expect[kind as Fault["kind"]],
      );
      if (!same) {
        const details = faults.map((f) => `${f.kind} ${f.detail}`).join(" | ");
        wrong.push(`${name}: wanted ${JSON.stringify(expect)}, found ${details || "nothing"}`);
      }
    }
  } finally {
    await tab.close();
  }
  return wrong;
}
