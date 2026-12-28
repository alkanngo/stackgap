import { describe, expect, it } from "vitest";
import { cleanSnippet } from "./snippet";

describe("cleanSnippet", () => {
  it.each([
    [
      "…review bots, build agents**, **Agentic ops**), with a view of limits",
      "…review bots, build agents, Agentic ops), with a view of limits",
    ],
    ["__Requirements:__ Python and `kubectl`", "Requirements: Python and kubectl"],
    ["* Experience with pipelines.", "Experience with pipelines."],
    ["- Good grasp of Git.", "Good grasp of Git."],
    ["…* Good grasp of Git.", "…Good grasp of Git."],
    ["## What you bring", "What you bring"],
    ["(degree) * Good Java * Testing", "(degree) · Good Java · Testing"],
    ["…#DeepLearning #PyTorch #Python", "…DeepLearning PyTorch Python"],
    ["Design &amp; build APIs&nbsp;daily &#8211; really", "Design & build APIs daily – really"],
    ["Python  and   Go", "Python and Go"],
  ])("cleans %j", (dirty, clean) => {
    expect(cleanSnippet(dirty)).toBe(clean);
    expect(cleanSnippet(clean)).toBe(clean);
  });

  it.each([
    "C#, F# and C++ on *nix systems",
    "snake_case names such as __init__ and __main__",
    "Pass *args and **kwargs, or 2**8 values",
    "R&D work, issue #12, .NET and Node.js",
    "Front-end - and back-end too",
    "AT&T; Q&A sessions",
  ])("leaves %j alone", (text) => {
    expect(cleanSnippet(text)).toBe(text);
  });
});
