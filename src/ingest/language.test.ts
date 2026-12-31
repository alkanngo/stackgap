import { describe, expect, it } from "vitest";
import { detectLanguage } from "./language";

const INTRO = "Vi söker dig som vill vara med och bygga. Du är en av oss och vi är glada för det.";
const BODY = [
  "You will design and run the services that our customers use.",
  "We are looking for a developer with experience of Python and the cloud.",
  "You have worked with a team that ships to production every week.",
  "The role is based in Lund and you will work closely with product.",
  "It is a plus if you have run Kubernetes for a large system.",
  "We offer you the chance to grow as an engineer with us.",
];

describe("the language of an ad", () => {
  it("is that of the bulk of its sentences, not of its opening", () => {
    expect(detectLanguage([INTRO, ...BODY].join("\n"))).toBe("en");
  });

  it("is Swedish when the bulk is Swedish", () => {
    expect(detectLanguage([INTRO, INTRO, INTRO, BODY[0]].join("\n"))).toBe("sv");
  });

  it("goes by the title when the text is evenly mixed", () => {
    const even = [
      "Du är med och bygger det som vi ska visa för kunder.",
      "You will build the things that we show to our customers.",
    ].join("\n");
    expect(detectLanguage(even, "Utvecklare för vår plattform och tjänster")).toBe("sv");
    expect(detectLanguage(even, "Developer for the platform and our services")).toBe("en");
  });
});
