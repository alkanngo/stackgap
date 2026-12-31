import { describe, expect, it } from "vitest";
import { extract } from "../lib/extract";
import { companyTexts, describesTheJob, namesPerson, skillsOf } from "./company-text";
import { hasPerson } from "./verify";

const ad = (title: string, ...lines: string[]) => ({
  company: "Acme",
  title,
  text: lines.join("\n"),
});

const MISSION = "Acme accelerates change so that customers can be more agile and resilient.";
const PRODUCT = "Our platform turns business rules into data that AI agents can act upon.";
const STACK = "We use Kubernetes, Terraform and PostgreSQL in production.";
const ASK = "Experience with AI agents is a strong plus.";

const TITLES = ["Backend Engineer", "Data Engineer", "Test Engineer", "Sales Engineer", "SRE"];

/** Five ads of one company, each with the same sentences. */
const board = (...lines: string[]) =>
  TITLES.map((title) => ad(title, ...lines, `The work of a ${title.toLowerCase()} is here.`));

const slugs = (ads: ReturnType<typeof board>, at = 0) =>
  skillsOf(ads[at]!, companyTexts(ads)).map((skill) => skill.slug);

describe("a company's own text", () => {
  it("is not a skill of the job when it stands in ads with different titles", () => {
    const ads = board(MISSION, PRODUCT);
    expect(extract(ads[0]!).map((s) => s.slug)).toEqual(["agile", "ai-agents"]);
    expect(slugs(ads)).toEqual([]);
  });

  it("is still counted when only a few titles share it, or one title in many places", () => {
    expect(slugs(board(PRODUCT).slice(0, 2))).toContain("ai-agents");
    const same = ["", " (Berlin)", " (Paris)", " (Oslo)", " (Rome)"].map((place) =>
      ad(`Senior Backend Engineer${place}`, PRODUCT),
    );
    const others = TITLES.slice(1).map((title) => ad(title, "The work is here."));
    expect(slugs([...same, ...others])).toContain("ai-agents");
  });

  it("is told apart company by company", () => {
    const ads = TITLES.map((title, at) => ({ ...ad(title, PRODUCT), company: `Company ${at}` }));
    expect(slugs(ads)).toContain("ai-agents");
  });

  it("keeps a repeated sentence that names the tools of the work", () => {
    expect(slugs(board(MISSION, STACK))).toEqual(["kubernetes", "terraform", "postgresql"]);
  });

  it("takes the evidence and the mark from another sentence of the ad", () => {
    const ads = board(PRODUCT);
    ads[0] = ad("Backend Engineer", PRODUCT, "Requirements:", `- ${ASK}`);
    const [skill] = skillsOf(ads[0], companyTexts(ads));
    expect(skill).toMatchObject({ slug: "ai-agents", snippet: ASK });
  });

  it.each([
    ["Experience with AI agents is a strong plus.", "other", false, true],
    ["Our stack is Ruby on Rails and React.", "other", false, true],
    ["Familiarity with the tools that power AI agents", "required", true, true],
    ["AI agents are changing how the world works.", "other", false, false],
    ["The user experience of AI agents keeps getting better.", "other", false, false],
    [
      "Acme is the leading observability platform across the technology stack.",
      "other",
      false,
      false,
    ],
    ["We collaborate every day over email, GitHub and Slack.", "other", false, true],
    ["Notable customers include Nvidia, Cloudflare and Salesforce.", "other", false, false],
    ["Our engineers share a passion for AI.", "self", false, false],
    ["Applications are screened with AI and machine learning.", "required", true, false],
    ["- Our work takes us to generative AI and reinforcement learning.", "other", true, false],
  ])("reads %s under %s", (value, section, item, expected) => {
    expect(describesTheJob({ value, section, item }, "Acme")).toBe(expected);
  });
});

describe("the employer's name", () => {
  it("is no mention of its product as the subject of its own sentence", () => {
    const text = ["Requirements:", "- Datadog values people from all walks of life."].join("\n");
    const one = { company: "Datadog", title: "Engineer", text };
    expect(extract(one).map((s) => s.slug)).toEqual(["datadog"]);
    expect(skillsOf(one, new Set())).toEqual([]);
  });

  it("leaves a demand for the product in another sentence", () => {
    const text = [
      "Requirements:",
      "- Datadog values people from all walks of life.",
      "- Experience with Datadog dashboards.",
    ].join("\n");
    const [skill] = skillsOf({ company: "Datadog", title: "Engineer", text }, new Set());
    expect(skill).toMatchObject({
      slug: "datadog",
      requirement: "required",
      snippet: "Experience with Datadog dashboards.",
    });
  });
});

describe("a sentence that names a person", () => {
  it.each([
    "Our CEO, Jane Example, founded and led the Vertex AI platform.",
    "The company was founded by Jane Example in 2012.",
    "You will join a team led by Jan van Example, building Kubernetes tools.",
    "Jane Example, co-founder of Acme, wrote the first Python service.",
    "A note from our CTO, Jane Example, on Rust.",
    "Hiring Manager: Jane Example",
    "Hi, I'm Jane, Acme's Co-Founder and CTO.",
    "- Technical interview with Jane, our VP of Engineering",
    "A paper on AI agents, mentored by Jane Example.",
    "You have read “Python for Data Analysis” by Jane Example.",
  ])("is found: %s", (sentence) => {
    expect(namesPerson(sentence)).toBe(true);
  });

  it.each([
    "You will report to the CTO, Head of Data and other directors.",
    "- Conversion Rate Optimization (CRO)",
    "- Competency Interviews (Hiring manager interview)",
    "The services are run by Core Platform.",
    "We are looking for a Founder Associate who knows SQL.",
    "Experience as a CTO or VP Engineering is a plus.",
  ])("is not seen in: %s", (sentence) => {
    expect(namesPerson(sentence)).toBe(false);
  });

  it("never becomes evidence, even as the only mention", () => {
    const text = "Our CEO, Jane Example, founded and led the Vertex AI platform.";
    const one = { company: "Acme", title: "Engineer", text };
    expect(extract(one).map((s) => s.slug)).toContain("vertex-ai");
    expect(skillsOf(one, new Set())).toEqual([]);
  });
});

describe("the scan of stored quotes for persons", () => {
  it.each([
    "Our CEO, Jane Example, founded and led the platform.",
    "Jane Example, co-founder of Acme, wrote the first service.",
    "The company was founded by Jane Example.",
    "Hiring Manager: Jane Example",
  ])("catches: %s", (value) => {
    expect(hasPerson(value)).toBe(true);
  });

  it.each([
    "You will report to the CTO, Head of Data.",
    "Experience as a CTO or VP Engineering is a plus.",
    "Founder Associate, working with Kubernetes",
    "Competency Interviews (Hiring manager screen on role fit)",
  ])("passes: %s", (value) => {
    expect(hasPerson(value)).toBe(false);
  });
});

describe("PDM", () => {
  const read = (line: string) =>
    skillsOf({ company: "Acme", title: "Engineer", text: line }, new Set()).map((s) => s.slug);

  it("is no system when it is a partner manager", () => {
    const line = "The PDM will enable partners and build joint sales plans with the PDM team.";
    expect(extract({ title: "Engineer", text: line }).map((s) => s.slug)).toContain(
      "solidworks-pdm",
    );
    expect(read(line)).not.toContain("solidworks-pdm");
  });

  it.each(["Experience with PLM/PDM.", "Several years of CAD, with PDM experience desirable."])(
    "is one among product-data words: %s",
    (line) => {
      expect(read(line)).toContain("solidworks-pdm");
    },
  );
});

describe("a repeated sentence that asks for nothing", () => {
  const kept = (value: string, item = false) =>
    describesTheJob({ value, section: "self", item }, "Acme");

  it.each([
    "If you are a motivated individual with a passion for machine learning, we would love to hear from you.",
    "If you're excited about Kubernetes, come join us.",
    "We use customer context and machine learning to transform how businesses grow.",
    "Unlike others, Acme offers a developer-first experience with observability built in.",
    "Examples include Cisco, eBay and NBC News.",
  ])("is the company's own: %s", (value) => {
    expect(kept(value)).toBe(false);
  });

  it.each([
    "If you have experience with Kubernetes, we would love to hear from you.",
    "We are looking for people who use tools like Claude and ChatGPT.",
    "We use Python, Go and Kubernetes.",
    "- A passion for agentic AI, and an understanding of where LLMs deliver value.",
  ])("still speaks of the job: %s", (value) => {
    expect(kept(value, value.startsWith("-"))).toBe(true);
  });
});
