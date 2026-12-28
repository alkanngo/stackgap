/**
 * Proof that verify:layout sees what it claims to: small pages with one fault each, and one page
 * of things that look like faults and are not. Run before the real pages, every time.
 */
import type { Browser } from "@playwright/test";
import { findFaults, prepare, type Fault } from "./verify-layout-check";

const page = (body: string) =>
  `<!doctype html><style>body{margin:0;font:16px/20px sans-serif;width:100%}
  div,p{margin:0}.at{position:absolute;white-space:nowrap}</style><body>${body}</body>`;

const DOT = `<canvas width="300" height="100" style="position:absolute;top:0;left:0"></canvas>
  <script>const c=document.querySelector("canvas").getContext("2d");c.fillRect(20,15,8,8)</script>`;

/**
 * Rows go in above the footer in the middle of a measurement, between reading the boxes and hit
 * testing them (the canvas check is what lies between), so that the old boxes hold other text.
 */
const GROWS = (times: string) => `<div class="at" style="top:10px;left:10px">One more skill</div>
  <div class="at" style="top:18px;left:40px">ads short of the line</div>
  <ul style="margin:60px 0 0;padding:0;list-style:none"><li>a row</li></ul>
  <footer>the footer</footer>
  <script>
    let left = ${times};
    const query = document.querySelectorAll.bind(document);
    document.querySelectorAll = (selector) => {
      if (selector === "canvas" && left-- > 0) {
        const row = document.createElement("li");
        row.textContent = "another row of the list";
        document.querySelector("ul").append(row);
      }
      return query(selector);
    };
  </script>`;

/** A list that loads another row whenever its end comes into view, as /jobs does. */
const ENDLESS = `<div class="at" style="top:10px;left:10px">One more skill</div>
  <div class="at" style="top:18px;left:40px">ads short of the line</div>
  <ul style="margin:60px 0 0;padding:0;list-style:none"></ul><p id="end">end</p>
  <footer style="padding-top:400px">the footer</footer>
  <script>
    const list = document.querySelector("ul");
    const add = () => list.insertAdjacentHTML("beforeend", "<li>a row of the list</li>");
    for (let i = 0; i < 60; i++) add();
    new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting) return;
      add();
      observer.unobserve(entry.target);
      observer.observe(entry.target);
    }).observe(document.getElementById("end"));
  </script>`;

interface Case {
  name: string;
  html: string;
  expect: Partial<Record<Fault["kind"], number>>;
  /** The error it must end in instead. */
  fails?: RegExp;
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
    name: "a list that grows during the measurement, over an overlap",
    html: GROWS("2"),
    expect: { overlap: 1, covered: 1 },
  },
  {
    name: "a list that loads as its end is scrolled to, over an overlap",
    html: ENDLESS,
    expect: { overlap: 1, covered: 1 },
  },
  {
    name: "a page that never stops changing",
    html: GROWS("Infinity"),
    expect: {},
    fails: /page never settled/,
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
    await prepare(tab);
    let body = "";
    // served, not set, so that the init script runs on it
    await tab.route("http://selftest.invalid/", (route) =>
      route.fulfill({ contentType: "text/html", body: page(body) }),
    );
    for (const { name, html, expect, fails } of CASES) {
      body = html;
      await tab.goto("http://selftest.invalid/");
      let faults: Fault[];
      try {
        faults = await findFaults(tab);
      } catch (error) {
        if (!fails?.test((error as Error).message)) throw error;
        continue;
      }
      if (fails) wrong.push(`${name}: passed, but it should have failed with ${fails}`);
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
