import { describe, expect, test } from "vitest";
import { SNIPPET_MAX_LENGTH, extractedSkillSchema, type ExtractorModule } from "../../contract";
import { SKILLS_BY_SLUG, TAXONOMY } from "../skills/taxonomy";
import { ALIASES, COMBINED } from "./aliases";
import * as module from "./index";
import { extract } from "./index";

// Every sentence here is written for these tests; none is a real ad.
const slugs = (text: string, title = "Test role", company?: string) =>
  extract({ title, text, company })
    .map((s) => s.slug)
    .sort();
const requirements = (text: string) =>
  Object.fromEntries(extract({ title: "Test role", text }).map((s) => [s.slug, s.requirement]));

describe("extractor", () => {
  test("satisfies the contract module", () => {
    const contract: ExtractorModule = module;
    expect(contract.EXTRACTOR_VERSION).toBeGreaterThan(0);
  });

  test("aliases cover exactly the taxonomy", () => {
    expect(Object.keys(ALIASES).sort()).toEqual(TAXONOMY.map((s) => s.slug).sort());
    for (const list of Object.values(COMBINED)) {
      for (const slug of list) expect(SKILLS_BY_SLUG.has(slug)).toBe(true);
    }
  });

  test.each([
    ["We use C++, C#, .NET and Node.js with CI/CD.", "c-sharp ci-cd cpp dotnet nodejs"],
    ["Erfarenhet av Java och JavaScript krävs.", "java javascript"],
    ["Vi söker en Javautvecklare med vana av Linuxmiljö.", "java linux"],
    ["Du arbetar i .NET-miljö och ASP.NET Core.", "aspnet dotnet"],
    ["Experience with Azure DevOps and Azure.", "azure azure-devops"],
    ["SQL, MySQL, NoSQL and SQL Server.", "mysql nosql sql sql-server"],
    ["Git, GitHub and GitLab CI/CD.", "ci-cd git github gitlab-ci"],
    ["Services written in Go.", "go"],
    ["Backend in Python, Go and Rust.", "go python rust"],
    ["We are hiring Golang engineers.", "go"],
    ["Statistics in R or Python.", "python r"],
    ["Firmware in C/C++.", "c cpp"],
    ["Mjukvara i C och/eller C++.", "c cpp"],
    ["Apps in Swift and Kotlin for iOS.", "ios kotlin swift"],
    ["Java, Spring and Hibernate.", "hibernate java spring"],
    ["Built with Spring Boot.", "spring"],
    ["Frontend in React and TypeScript.", "react typescript"],
    ["Node, Express and MongoDB with JavaScript.", "express javascript mongodb nodejs"],
    ["Flutter apps written in Dart.", "dart flutter"],
    ["Oracle, PostgreSQL and SQL.", "oracle-database postgresql sql"],
    ["Konsult inom SAP och S/4HANA.", "sap sap-s4hana"],
    ["Ansible, Chef and Puppet.", "ansible chef puppet"],
    ["Ruby on Rails.", "rails"],
  ])("finds %s", (text, expected) => {
    expect(slugs(text)).toEqual(expected.split(" "));
  });

  test.each([
    "Ready to go the extra mile? Go to our website and apply on the go.",
    "You own our go-to-market plan. Let us go!",
    "You join the R&D department led by J. R. Tolkien.",
    "You meet C-level stakeholders, hold a B, C driving licence and take vitamin C.",
    "We react quickly to incidents and help you react when needed.",
    "A swift response to SWIFT payment messages is expected.",
    "Rust protection is applied to the steel.",
    "We start in spring 2027 and express our views.",
    "You excel at teamwork, with access to Teams and Word.",
    "Du rapporterar till vår chef och är flink och noggrann.",
    "Each node in the cluster has an elastic capacity, said the oracle.",
    "The rest of the team sits near the rail station in Phoenix.",
    "Contact Julia or Ruby at the front desk.",
    "We spark joy and bootstrap a new office.",
    "Visit example.net for more.",
    "Read https://example.org/jobs/index.html today.",
    "Family health support through Maven.",
    "You need a category C/CE licence.",
    "Customers, including Salesforce, rely on us.",
    "We are backed by leading investors such as Vercel.",
  ])("ignores ordinary words: %s", (text) => {
    expect(slugs(text)).toEqual([]);
  });

  test("Java is not JavaScript and Azure DevOps is not Azure", () => {
    expect(slugs("JavaScript only.")).toEqual(["javascript"]);
    expect(slugs("Azure DevOps only.")).toEqual(["azure-devops"]);
    expect(slugs("MySQL only.")).toEqual(["mysql"]);
  });

  test("reads Swedish and English section headings", () => {
    const text = [
      "Om rollen",
      "Vi använder Jira.",
      "Kvalifikationer",
      "- Python",
      "- PostgreSQL",
      "Meriterande",
      "- Docker",
      "Arbetsuppgifter",
      "Drift av Kubernetes.",
      "Vi erbjuder",
      "Kurser i Terraform.",
    ].join("\n");
    expect(requirements(text)).toEqual({
      jira: "unknown",
      python: "required",
      postgresql: "required",
      docker: "preferred",
      kubernetes: "unknown",
    });
    expect(
      requirements("## Must have\nTypeScript\n## Nice to have\nGraphQL\n## Our stack\nRedis"),
    ).toEqual({ typescript: "required", graphql: "preferred", redis: "unknown" });
  });

  test("inline cues beat the absence of a heading, clause by clause", () => {
    expect(requirements("Det är meriterande med Docker.")).toEqual({ docker: "preferred" });
    expect(requirements("Docker is a plus.")).toEqual({ docker: "preferred" });
    expect(requirements("Java is required, Kotlin is a plus.")).toEqual({
      java: "required",
      kotlin: "preferred",
    });
    expect(requirements("Du har goda kunskaper i Python.")).toEqual({ python: "required" });
  });

  test("the strongest mention wins: required, then preferred, then unknown", () => {
    const text = "We use Python daily.\nRequirements\n- Python\nBonus\n- Python\n- Linux\nLinux.";
    expect(requirements(text)).toEqual({ python: "required", linux: "preferred" });
  });

  test("an employer's own product needs a requirement section", () => {
    const boilerplate = "Grafana is our open source project.";
    expect(slugs(boilerplate, "Engineer", "Grafana Labs")).toEqual([]);
    expect(slugs(boilerplate, "Engineer", "Test AB")).toEqual(["grafana"]);
    expect(slugs(`${boilerplate}\nRequirements\n- Grafana`, "Engineer", "Grafana Labs")).toEqual([
      "grafana",
    ]);
  });

  test.each([
    "Testco has 35,000+ GitHub stars and a busy community.",
    "Follow us on GitHub.",
    "We raised a Series B to grow our Kubernetes offering.",
    "We may use machine learning to review applications.",
    "You work with teams in Product, Compliance, Machine Learning, and Support.",
    "Testco is the Postgres platform for everyone.",
    "The Testco Zero Trust Exchange platform protects companies.",
    "We are an IT consulting company delivering Java solutions.",
    "A platform that helps businesses run AI/ML workloads.",
    "Behind the iOS and Android apps is a great crew.",
    "Our database is the only one available across AWS and Azure.",
    "Testco är ett konsultbolag med fokus på Java.",
    "About Testco\nKubernetes is part of the story.",
    "Our full-stack platform that supports every team runs Kubernetes.",
    "Our models are live on Hugging Face.",
    "Many of our engineers switched from Swift.",
    "Benefits\nA course in Python every year.",
  ])("a company fact is not a skill: %s", (text) => {
    expect(slugs(text, "Engineer", "Testco")).toEqual([]);
  });

  test.each([
    ["Our tech stack is Python and Postgres.", "postgresql python"],
    ["We are a platform company and you will write Go services.", "go"],
    ["About us\nWe use Terraform daily.", "terraform"],
    ["About the role\nMaintain our Kafka clusters.", "kafka"],
    [
      "Requirements\n- Git\n- Experience with platforms used by millions of users on AWS",
      "aws git",
    ],
    ["Coding within the Testco platform (SQL and Python)", "python sql"],
    ["Success calls for deep fluency with Grafana across teams worldwide.", "grafana"],
    ["Services worldwide are written primarily in Go.", "go"],
    ["Lead AI risk assessments across ML models and applications.", "machine-learning"],
  ])("but the stack still counts: %s", (text, expected) => {
    expect(slugs(text, "Engineer", "Testco")).toEqual(expected.split(" "));
  });

  const levels = (text: string) =>
    Object.fromEntries(
      extract({ title: "Engineer", text }).map((skill) => [skill.slug, skill.requirement]),
    );

  test.each([
    [
      "Det är extra intressant om du också har erfarenhet av:\n- PowerShell",
      "powershell preferred",
    ],
    ["Krav\nDet är meriterande om du har erfarenhet av Git.", "git preferred"],
    ["Krav\nErfarenhet av systemutveckling, gärna Kotlin, samt Java.", "kotlin preferred"],
    ["Krav\nErfarenhet av systemutveckling, gärna Kotlin, samt Java.", "java required"],
    ["Experience with Linux (Debian or Ubuntu preferred)", "linux required"],
    ["Preferred: 2+ years consulting, deploying or selling Kafka", "kafka preferred"],
    ["Optional things we value\n- Experience with Terraform", "terraform preferred"],
    ["Requirements\nPython, but you don't need to have experience with it.", "python unknown"],
    ["Krav\nDu behöver inte kunna Python.", "python unknown"],
    ["This might be for you if you have:\n- Python", "python required"],
    ["Vem vi tror att du är\n- Python", "python required"],
    ["## Vi söker dig som har\n## Frontend\n- Javascript", "javascript required"],
    ["You should be comfortable writing Python, Go, or similar.", "python required"],
  ])("requirement class: %j", (text, expected) => {
    const [slug, requirement] = expected.split(" ");
    expect(levels(text)[slug!]).toBe(requirement);
  });

  test("found in storage, in the plural and in the title", () => {
    expect(slugs("Object storage (S3 or similar) and kryptering.")).toContain("amazon-s3");
    expect(slugs("We run AWS with Lambdas and kryptering.")).toEqual(
      expect.arrayContaining(["aws-lambda", "cryptography"]),
    );
    expect(slugs("Build things.", "Engineer, Docker Desktop", "Docker")).toEqual(["docker"]);
  });

  test.each([
    ["Vi använder Windows, Microsoft 365 och Intune.", "intune microsoft-365 windows"],
    ["Stöd i Microsoft Teams och Exchange Online.", "microsoft-exchange microsoft-teams"],
    ["Vana av Windows, Exchange och Intune.", "intune microsoft-exchange windows"],
    ["Excel, Word, PowerPoint och Outlook.", "excel microsoft-office"],
    ["Experience with CAN bus and LIN.", "can-bus lin-bus"],
    ["Protocols: CAN, LIN, FlexRay.", "can-bus lin-bus"],
    ["Embedded development with FPGA and VHDL.", "embedded-systems fpga vhdl"],
    ["We use Claude, Cursor and Copilot.", "claude copilot cursor"],
    ["MITRE ATT&CK knowledge", "mitre-attack"],
    ["Devices are managed with Intune and MDM.", "intune mdm"],
  ])("finds the newer skills: %s", (text, expected) => {
    expect(slugs(text).sort()).toEqual(expected.split(" ").sort());
  });

  test.each([
    "Join our Teams across the Nordics.",
    "The Zero Trust Exchange keeps people safe.",
    "You will excel in a fast team.",
    "A word from our founder about the office.",
    "Windows of opportunity open every day... keep an outlook on the future.",
    "WHAT YOU CAN EXPECT FROM US",
    "You can apply today.",
    "Salary: CAD 120,000 to CAD 140,000.",
    "We process your personal data in accordance with GDPR.",
    "Claude Testsson leads the group.",
    "You will be embedded in the product team.",
    "Our cursor blinks while the autopilot sleeps.",
    "Master data lives in our MDM and ERP systems.",
    "We've embedded our values into everything.",
  ])("ordinary words are not the newer skills: %s", (text) => {
    const found = slugs(text);
    for (const slug of [
      "microsoft-teams",
      "microsoft-exchange",
      "excel",
      "microsoft-office",
      "can-bus",
      "cad",
      "gdpr",
      "claude",
      "embedded-systems",
      "cursor",
      "windows-autopilot",
      "mdm",
    ]) {
      expect(found).not.toContain(slug);
    }
  });

  test("Java APIs, certificates and TensorRT are not the AI skills", () => {
    expect(slugs("Java with JAX-RS and JAX-WS.")).not.toContain("jax");
    expect(slugs("Training in JAX and PyTorch.")).toContain("jax");
    expect(slugs("MCP/MCSA certification preferred.")).not.toContain("mcp");
    expect(slugs("MCP or CCNA qualifications.")).not.toContain("mcp");
    expect(slugs("You build MCP servers.")).toContain("mcp");
    expect(slugs("Our LLM agents call tools through MCP.")).toContain("mcp");
    expect(slugs("Experience with Model Context Protocol.")).toContain("mcp");
    expect(slugs("CUDA and TensorRT.")).not.toContain("vllm");
    expect(slugs("We serve models with vLLM.")).toContain("vllm");
  });

  test("a company name is not a skill", () => {
    expect(slugs("At Scala, we sell displays.", "Engineer", "Scala AB")).toEqual([]);
    expect(slugs("Join Grafana Labs today.", "Engineer", "Grafana Labs")).toEqual([]);
    expect(slugs("About you\nYou share GitLab's values.", "Engineer", "GitLab")).toEqual([]);
  });

  test("skills in the title count and prefer body evidence", () => {
    const [skill] = extract({ title: "Python developer", text: "You write Python services." });
    expect(skill).toEqual({
      slug: "python",
      requirement: "unknown",
      snippet: "You write Python services.",
    });
    expect(slugs("No stack here.", "Kotlin developer")).toEqual(["kotlin"]);
  });

  test("snippets are one sentence, cut at word borders, within the limit", () => {
    const long = `Intro. ${"alpha ".repeat(60)}Python ${"omega ".repeat(60)}end. Outro.`;
    const [skill] = extract({ title: "Test", text: long });
    expect(skill!.snippet.length).toBeLessThanOrEqual(SNIPPET_MAX_LENGTH);
    expect(skill!.snippet).toMatch(/^…alpha .* Python .* omega…$/);
    expect(extractedSkillSchema.safeParse(skill).success).toBe(true);
  });

  test("snippets never carry contact details or contact persons", () => {
    const text = [
      "Frågor om Java-rollen besvaras av Test Testsson.",
      "Send your Python code to jobs (at) example.com.",
      "Ring 070-000 00 00 om Docker.",
      "We use Linux.",
    ].join("\n");
    expect(extract({ title: "Test", text }).map((s) => s.slug)).toEqual(["linux"]);
  });

  test("is deterministic and keeps one entry per skill", () => {
    const input = { title: "Test", text: "Java. Java. Java." };
    expect(extract(input)).toEqual(extract(input));
    expect(extract(input)).toHaveLength(1);
  });
});

describe("what governs a list", () => {
  // Invented ads.
  const classes = (text: string) =>
    Object.fromEntries(
      extract({ title: "Engineer", text }).map((skill) => [skill.slug, skill.requirement]),
    );

  test.each([
    [
      "a lead-in sentence, up to the next heading",
      "## Krav\nVi ser gärna att du har erfarenhet inom följande:\n- Kafka\n- Terraform\n## Krav\n- Java",
      { kafka: "preferred", terraform: "preferred", java: "required" },
    ],
    [
      "a lead-in, up to the next lead-in",
      "It's a plus if you have:\n- Kafka\nYou need:\n- Java",
      { kafka: "preferred", java: "required" },
    ],
    [
      "a lead-in, up to the end of its list",
      "Det är meriterande om du har:\n- Kafka\nDitt arbete sker i Python.",
      { kafka: "preferred", python: "unknown" },
    ],
    [
      "a wish list",
      "Requirements\nThis is our wish list, so to speak:\n- Kafka",
      { kafka: "preferred" },
    ],
    ["a heading with 'you have'", "## Great if you have\n- Kafka", { kafka: "preferred" }],
    ["a heading of extras", "## Extra points for\n- Kafka", { kafka: "preferred" }],
    [
      "a bracket in a heading",
      "## What sets you apart (Preferred)\n- Kafka",
      { kafka: "preferred" },
    ],
    [
      "a long heading",
      "## Strong skills: you bring hands-on work in:\n- Kafka",
      { kafka: "required" },
    ],
    ["a required lead-in", "Du ska ha det här, det krävs:\n- Kafka", { kafka: "required" }],
    [
      "a collapsed list with a lead-in inside",
      "## The skills you bring:\n- Good knowledge of Java.- Docker in production.- Good English. It's a plus if you have:\n- Kafka at work.- Terraform modules.",
      { java: "required", docker: "required", kafka: "preferred", terraform: "preferred" },
    ],
    [
      "a trailing wish",
      "Requirements\nExperience with Kafka, Terraform, and Redis is a plus.",
      { kafka: "preferred", terraform: "preferred", redis: "preferred" },
    ],
    [
      "a wish in running text",
      "Du har erfarenhet av Java. Kafka, Redis är meriterande.",
      { java: "required", kafka: "preferred", redis: "preferred" },
    ],
    ["ideally", "Requirements\nStrong cloud skills, ideally AWS.", { aws: "preferred" }],
    [
      "a semicolon",
      "Requirements\nKnowledge of Kafka; Redis experience is a plus.",
      { kafka: "required", redis: "preferred" },
    ],
  ])("%s", (_, text, expected) => {
    expect(classes(text)).toEqual(expected);
  });

  test.each([
    "Teamet består av:\n- Teamledare\n- Scrum master",
    "We work alongside iOS and Android engineers.",
    "Customers rely on us for data warehouse projects.",
    "Hands-on shell scripting.",
  ])("no skill in %j", (text) => {
    expect(classes(text)).toEqual({});
  });

  test.each([
    ["Our stack: Go and Ruby.", ["go", "ruby"]],
    ["Strong Go skills and Go-based tools.", ["go"]],
    ["Experience with C development.", ["c"]],
    ["Kunskaper i Windows och Mac.", ["macos", "windows"]],
    ["WAF rules, static analysis and HDFS.", ["firewalls", "hadoop", "sast"]],
    ["Trådlösa nätverk och Microsoft SQL.", ["sql-server", "wifi"]],
  ])("finds %j", (text, expected) => {
    expect(Object.keys(classes(text)).sort()).toEqual(expected);
  });
});
