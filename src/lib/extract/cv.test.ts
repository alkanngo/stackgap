import { describe, expect, test } from "vitest";
import { SNIPPET_MAX_LENGTH } from "../../contract";
import { extractCv } from "./cv";

// Every name, employer and address here is invented.
const slugs = (text: string) =>
  extractCv(text)
    .map((s) => s.slug)
    .sort();
const expected = (list: string) => (list ? list.split(" ").sort() : []);
const finds = (cases: readonly (readonly [text: string, skills: string])[]) =>
  test.each(cases)("%j gives %j", (text, skills) => {
    expect(slugs(text)).toEqual(expected(skills));
  });

describe("employer's own products: off, a CV has no company", () => {
  finds([["Experience\nBuilt CI pipelines in GitLab.", "gitlab"]]);
});

describe("company facts, blurbs and departments: off", () => {
  finds([
    ["Screening candidates with machine learning models.", "machine-learning"],
    ["My Python library has 400 GitHub stars.", "python github"],
    ["Worked alongside engineers who run Kubernetes.", "kubernetes"],
    ["I founded a club for Rust in 2019.", "rust"],
    ["Ran the Java API used by millions of users worldwide.", "java"],
    ["Supported teams in Product, Design, Machine Learning, Sales,", "machine-learning"],
  ]);
});

describe("the employer's self section: off, 'About me' is the writer", () => {
  finds([
    ["About me\nDocker and Terraform are what I enjoy.", "docker terraform"],
    ["Om mig\nJag gillar Python.", "python"],
  ]);
});

describe("contact sentences: off, the details are cut from the line instead", () => {
  test("a first line with name, e-mail and role keeps its skills and loses the address", () => {
    const [skill] = extractCv(
      "Kim Exempel, kim@example.com, +46 70 123 45 67, TypeScript developer",
    );
    expect(skill?.slug).toBe("typescript");
    expect(skill?.line).not.toMatch(/@|\d\d/);
    expect(skill?.line.slice(...skill.at)).toBe("TypeScript");
  });

  test.each([
    "Python work 05.2019 - 08.2021 at a small firm",
    "Python work 05/2018 – 06/2020 at a small firm",
    "Python work 2019-01 - 2021-03 at a small firm",
    "Python work 2019.01 – 2021.03 at a small firm",
  ])("keeps the dates of %j", (line) => {
    expect(extractCv(line)[0]?.line).toBe(line);
  });

  test("cuts an address that follows the mention and keeps the place of the mention", () => {
    const [skill] = extractCv("Mail kim@example.com about my Linux hosting, tel 08-123 45 67");
    expect(skill?.line).not.toMatch(/example\.com|123/);
    expect(skill?.line.slice(...skill.at)).toBe("Linux");
  });
});

describe("sign-off names: off, nothing of a CV is cut after a greeting", () => {
  finds([["Best regards,\nKim Exempel\nDocker and Linux", "docker linux"]]);
});

describe("customer lists: off, the customers are the writer's own", () => {
  finds([["Built React apps for customers such as Fictive Bank.", "react"]]);
});

describe("employers named like a skill: adapted", () => {
  finds([
    ["Experience\nOracle AB 2015-2018", ""],
    ["Experience\nSoftware engineer at Snowflake", ""],
    ["Experience\nSenior Consultant, Oracle", ""],
    ["Experience\nSnowflake | Data Engineer | 2020–2022", ""],
    ["Experience\nSnowflake\nData Engineer, 2018 to 2019", ""],
    ["Erfarenhet\nUtvecklare hos Salesforce 2016–2019", ""],
    ["Experience\nDeveloper at Python Labs", ""],
    ["I learnt a lot from Databricks's support.", ""],
    ["Skills\nOracle", "oracle-database"],
    ["Experience\nUsed Oracle and PostgreSQL daily.", "oracle-database postgresql"],
    ["Experience\nSalesforce developer at Fictive AB", "salesforce"],
    ["I am good at Salesforce.", "salesforce"],
    ["Tech: Snowflake, dbt", "snowflake dbt"],
    ["Skills\nPython, AB testing", "python"],
  ]);
});

describe("links and addresses: adapted and widened", () => {
  finds([
    ["github.com/kim-react", ""],
    ["linkedin.com/in/kim-java", ""],
    ["kim@java.example", ""],
    ["kim-python.example.com", ""],
    ["https://example.com/docker/linux", ""],
    ["GitHub: github.com/kimex", ""],
    ["Kim Exempel\nGitHub: kimex", ""],
    ["I write ASP.NET and Node.js.", "aspnet nodejs"],
    ["ASP.NET/Entity Framework", "aspnet entity-framework"],
    ["Tools: GitHub, Jira", "github jira"],
  ]);
});

describe("requirement classes: off, a CV asks for nothing", () => {
  test("no result carries one", () => {
    expect(Object.keys(extractCv("Docker is a plus.")[0]!)).toEqual(["slug", "line", "at"]);
  });
});

describe("list gaps: adapted to levels and years", () => {
  finds([
    ["Python (5 years), Go (2 years)", "python go"],
    ["Python, C - 3 år", "python c"],
    ["Python, R ●●●○○", "python r"],
    ["Go | Rust", "go rust"],
    ["Java - expert; Spring 4/5", "java spring"],
  ]);
});

describe("bare words in a skills list: adapted, an item of its own counts", () => {
  finds([
    ["Programming languages\nC\nR\nGo", "c r go"],
    ["Programmeringsspråk\nC\nR\nGo", "c r go"],
    ["Skills\nExpress (2 years)", "express"],
    ["Kompetenser\nWord: avancerad", "microsoft-office"],
    ["Skills\nSpring", "spring"],
    ["Languages: Swedish, English", ""],
    ["Språk\nSvenska\nEngelska (flytande)", ""],
    ["Skills\nI go to great lengths and can express myself.", ""],
  ]);
});

describe("interests and references: nothing counts; a driving licence: no bare words", () => {
  finds([
    ["Interests\nGo, spring walks, chef at home", ""],
    ["Intressen\nJulia Child, chess, Go", ""],
    ["Interests: Go, Swift", ""],
    ["Interests\nHome automation with Python", ""],
    ["Hobbies: I build things with Docker", ""],
    ["Hobbies\nChess, Python keeping, Rust restoration", ""],
    ["Övriga intressen\nKaffe, Java, Python", ""],
    ["Fritidsaktiviteter:\nGo, React", ""],
    ["Interests and activities\nRuby collecting, Java coffee, Go (board game)", ""],
    ["References\nKim Testsson, Fictive AB, Python", ""],
    ["Referenser\nLämnas på begäran. Java", ""],
    ["Skills\nKörkort: B, C", ""],
    ["Körkort\nB, C", ""],
    ["Interests\nRust\nSkills\nRust", "rust"],
  ]);
});

describe("headings after the hobbies", () => {
  finds([
    ["Hobbies\nCooking\n\nTechnical environment\nSwift, Go, R, C", "swift go r c"],
    ["Intressen\nLöpning\n\nTeknisk miljö\nGo, React, Excel", "go react excel"],
    ["Hobbies\nCooking\n\nWhat I run at work\nDocker, Linux", "docker linux"],
    ["Hobbies\nCooking\n\nPython keeping\nChess", ""],
    ["Personal\nI have built apps in Flutter.", "flutter"],
    ["Övrigt\nHar arbetat med Django.", "django"],
  ]);
});

describe("a new column", () => {
  finds([
    [
      "Skills\nDocker\nInterests\nChess\n\f\nKim Exempel\nBackend developer who writes Java and Kotlin.",
      "docker java kotlin",
    ],
    ["References\nOn request\n\f\nI write Python.", "python"],
    ["Hobbies\n\f\nExperience\nBuilt services in Java.", "java"],
    ["Skills\n\f\nI like to go far.", ""],
  ]);
});

describe("personal details of the head: cut from the shown line", () => {
  test.each([
    ["Born 850314-1234, Python developer", "850314"],
    ["Personnummer 19850314-1234 Python", "1234"],
    ["Samordningsnummer 8503741234, Python", "8503741234"],
    ["Född 14 mars 1985, Python", "1985"],
    ["Date of birth: 1985-03-14 | Python", "03-14"],
    ["Python, Skype: anna.lind85", "anna"],
    ["Python | linkedin.com/in/annalindgren", "linkedin"],
    ["Python on Telegram @annalind", "annalind"],
    ["https://annalind.example.com Python", "annalind"],
  ])("%j loses %j", (text, detail) => {
    const [skill] = extractCv(text);
    expect(skill?.line).not.toContain(detail);
    expect(skill?.line.slice(...skill.at)).toBe("Python");
  });

  test("keeps names of tools that look like hosts, and years", () => {
    const line = "Worked 2019-2021 with ASP.NET, Node.js and Socket.io";
    expect(extractCv(line)[0]?.line).toBe(line);
  });
});

describe("denied skills and wishes: dropped", () => {
  finds([
    ["I have no experience with Java.", ""],
    ["I do not know Kubernetes yet.", ""],
    ["Ingen erfarenhet av Docker eller AWS.", ""],
    ["Jag har aldrig använt Puppet.", ""],
    ["Will not work with PHP again.", ""],
    ["No Salesforce.", ""],
    ["Python (no), Java: none, PHP - 0 years", ""],
    ["I have no experience with\nJava at all.", ""],
    ["I would like to learn Rust.", ""],
    ["Jag vill lära mig Kotlin.", ""],
    ["Jag har ingen erfarenhet av Java men kan Python.", "python"],
    ["Not only Java but Python.", "java python"],
    ["Inte bara Docker.", "docker"],
    ["No problem with Linux.", "linux"],
    ["Deployed without Docker.", "docker"],
    ["No-code tools and Python", "python"],
    ["I never stopped using Git.", "git"],
    ["Python - 10 years", "python"],
  ]);
});

describe("employers' names and addresses", () => {
  finds([
    ["Lagerarbetare hos Java Kaffe", ""],
    ["Host at Kafka Café", ""],
    ["I am proficient at Python Programming.", "python"],
    ["Address: Swift Street 3, Rust", ""],
    ["Rustgatan 4, 123 45 Rust", ""],
  ]);
});

describe("a language named before 'with'", () => {
  finds([
    ["Built a bot in Go with PostgreSQL.", "go postgresql"],
    ["Skrev tjänsten in Go och Docker.", "go docker"],
    ["Checked in Go with the team.", ""],
  ]);
});

describe("ad rules with an employer's phrasing: adapted", () => {
  finds([
    ["Migrated the site to React.", "react"],
    ["We had to react quickly.", ""],
    ["Reports in Excel with pivot tables.", "excel"],
    ["I excel at teamwork.", ""],
    ["Firmware in C on a small board.", "c"],
    ["Vitamin C and a C-level audience in the R&D department.", ""],
    ["Backend in Node, mostly TypeScript.", "nodejs typescript"],
    ["Rewrote payments from Python to Go.", "python go"],
    ["Happy to go the extra mile.", ""],
    ["Led GDPR work in the recruitment system.", "gdpr"],
    ["I consent to the processing of my personal data in line with GDPR.", ""],
    [
      "I consent to the processing of my personal data in accordance with\nthe General Data\nProtection Regulation (GDPR).",
      "",
    ],
    ["Jag godkänner att mina uppgifter sparas enligt GDPR.", ""],
  ]);
});

describe("ad rules kept as they are", () => {
  finds([
    ["Studied in spring 2021.", ""],
    ["Skills\nSpring 2021", ""],
    ["Java, Spring, Hibernate", "java spring hibernate"],
    ["Built the iOS app in Swift.", "ios swift"],
    ["Handled SWIFT payment messages.", ""],
    ["Certifications\nMicrosoft Certified Professional (MCP)", ""],
    ["Wrote an MCP server for an LLM.", "mcp llm"],
    ["We can also help.", ""],
    ["CAN, LIN, UART", "can-bus lin-bus uart"],
    ["Worked at American Express.", ""],
  ]);
});

describe("lines that wrap", () => {
  finds([
    ["Worked on ranking models with machine\nlearning every day.", "machine-learning"],
    ["Wrote most of the services with Spring\nBoot and tested them.", "spring"],
    ["Skills\nAWS\nLambda", "aws aws-lambda"],
    ["Deployed the ingestion jobs to AWS\nLambda and watched them.", "aws aws-lambda"],
    ["machine\nlearning", ""],
    ["Ran the deployment of it with Docker.\nCompose yourself.", "docker"],
  ]);

  test("shows both halves of a phrase that wrapped", () => {
    const [skill] = extractCv("Worked on ranking models with machine\nlearning every day.");
    expect(skill?.line.slice(...skill.at)).toBe("machine learning");
  });
});

describe("any paste is read in good time", () => {
  const fill = (part: string) => part.repeat(Math.ceil(200_000 / part.length)).slice(0, 200_000);
  test.each([
    ...[
      "Go\n",
      "C ",
      "R Go ",
      "Go, ",
      "Python ",
      "Python\n",
      "- ",
      " -",
      "a@",
      "a.",
      "( ",
      "ab-\n",
    ],
    ...[
      "\t",
      " ",
      "\n",
      "x: y ",
      "AWS/",
      "Oracle ",
      "no Java, ",
      "Skills\nC\n",
      "C,\n",
      "agents, ",
    ],
  ])(
    "200,000 characters of %j",
    (part) => {
      const started = performance.now();
      extractCv(`Skills\nGo ${fill(part)} Python`);
      extractCv(`a${fill(part)}b`);
      // Under a second each on a developer's machine; the limit leaves room for a busy one.
      expect(performance.now() - started).toBeLessThan(5000);
    },
    20_000,
  );
});

describe("what is returned", () => {
  test("is in the order of the CV, each skill once", () => {
    const found = extractCv("Skills\nKotlin, Python\nExperience\nWrote Python and Kotlin.");
    expect(found.map((s) => s.slug)).toEqual(["kotlin", "python"]);
  });

  test("shows a job before a skills list, and either before a headline", () => {
    const cv =
      "Kim Exempel, Python developer\nSkills\nPython, Git\nExperience\n- Moved the billing jobs to Python and cron.";
    expect(extractCv(cv)[0]?.line).toBe("Moved the billing jobs to Python and cron.");
    expect(extractCv("Python developer\nSkills\nPython, Git")[0]?.line).toBe("Python, Git");
  });

  test("cuts a long line around the mention", () => {
    const words = "and then some more of the same ".repeat(20);
    const [skill] = extractCv(`${words} with Terraform ${words}`);
    expect(skill!.line.length).toBeLessThanOrEqual(SNIPPET_MAX_LENGTH);
    expect(skill!.line.slice(...skill!.at)).toBe("Terraform");
    expect(skill!.line).toMatch(/^….*…$/);
  });

  test("reads pasted text with ligatures and words broken at a line end", () => {
    expect(slugs("Work\ufb02ows in Air\ufb02ow and Kuber-\nnetes, C\u266f")).toEqual(
      expected("airflow kubernetes c-sharp"),
    );
  });

  test("is empty for a text without skills", () => {
    expect(extractCv("I bake bread.")).toEqual([]);
  });
});
