/** What is known to be wrong or weak. /methods lists these; README.md repeats them. */

export interface KnownFault {
  id: string;
  area: "Counting" | "Reading ads" | "Reading CVs" | "Sources and history" | "Measurement";
  title: string;
  detail: string;
}

export const KNOWN_FAULTS: readonly KnownFault[] = [
  {
    id: "unscored",
    area: "Counting",
    title: "Many ads get no score",
    detail:
      "An ad that names fewer than two tracked technologies has no score. It stays in the lists, " +
      "but it counts neither as over the line nor as below it.",
  },
  {
    id: "duplicates",
    area: "Counting",
    title: "Merging can count a job twice, or two as one",
    detail:
      "Ads with the same company and title in different places are merged. A job posted under another " +
      "title or company name on a second source is counted twice, and two different jobs with one " +
      "title in different places are counted as one.",
  },
  {
    id: "field-filter",
    area: "Sources and history",
    title: "Some Platsbanken ads are not labelled Data/IT",
    detail:
      "Platsbanken's Data/IT field filter also returns ads whose own field label is something " +
      "else, about 4% of the ads. They are kept, as the source counts them in the field.",
  },
  {
    id: "platsbanken-workplace",
    area: "Sources and history",
    title: "Platsbanken's ads do not say whether a job is remote",
    detail:
      "JobStream leaves the field for remote, hybrid or on site empty. A Swedish ad counts as remote " +
      "only when its title says so, and its workplace is otherwise unknown. So Remote holds fewer " +
      "Swedish ads than it should.",
  },
  {
    id: "board-rules",
    area: "Sources and history",
    title: "Which board jobs are kept is decided by rules",
    detail:
      "Company boards give free text. Whether a job is a technical role is read from its title and " +
      "department. Some jobs are wrongly kept or left out.",
  },
  {
    id: "regions",
    area: "Sources and history",
    title: "Regions are not samples of their job markets",
    detail:
      "The company boards are chosen by us, and Platsbanken covers Sweden alone. A region's " +
      "figures describe these ads, not the demand in that part of the world.",
  },
  {
    id: "places",
    area: "Sources and history",
    title: "Some places are unknown",
    detail:
      "A place is read from what the ad states and never guessed. An ad with no stated place " +
      "counts under Worldwide, and under Remote if it is remote, and in no other region.",
  },
  {
    id: "old-history",
    area: "Sources and history",
    title: "Older history is classified differently",
    detail:
      "Historical ads before 2020 carry no occupation field label. They are placed in Data/IT " +
      "through their occupation code, so trends across 2020 compare two ways of choosing ads.",
  },
  {
    id: "archive-sentences",
    area: "Sources and history",
    title: "The historical archive has lost sentences",
    detail:
      "From 2020-01 to 2022-07, and from 2023-01 on, the archive's ad descriptions lack whole " +
      "sentences, so skills are undercounted in those months. They are marked partial, and a rise " +
      "or fall across such a break cannot be read as a change in demand. For 128 ads found both " +
      "live and in the archive for July to September 2026, the archive text was 20% shorter.",
  },
  {
    id: "licences",
    area: "Sources and history",
    title: "Reuse terms are not fully stated by the sources",
    detail:
      "Only Platsbanken's live ads carry a named licence (CC0). None is stated for the company " +
      "boards' ads or for Hacker News posts, and Y Combinator's terms restrict automated " +
      "collection. See the sources section of the data page before reusing anything.",
  },
  {
    id: "product-names",
    area: "Reading ads",
    title: "An employer's internal names can be counted",
    detail:
      "A team, system or product inside a company that happens to be called like a technology " +
      "can be read as that technology.",
  },
  {
    id: "bare-vendors",
    area: "Reading ads",
    title: "Some bare product names are missed",
    detail:
      'A word such as "Oracle" or "Elastic" standing alone, outside a list of technologies, may ' +
      "not be counted.",
  },
  {
    id: "requirement",
    area: "Reading ads",
    title: "Must-haves and nice to haves are read from headings and phrases",
    detail:
      "An ad with an unusual layout or wording can have a skill in the wrong class, which changes " +
      "its weight and therefore its match.",
  },
  {
    id: "cv-wishes",
    area: "Reading CVs",
    title: "A denied or wished-for skill can still count",
    detail:
      "Only common Swedish and English wordings are understood. “Java is not my thing” still " +
      "counts Java, and so does “curious about Rust, but have not used it”.",
  },
  {
    id: "cv-words",
    area: "Reading CVs",
    title: "A CV's skill in other words is missed",
    detail:
      "Only listed spellings are found. On the test CVs these were missed: “mönsterkortslayout” " +
      "(PCB design), “enkel inloggning” (single sign-on), “dataskyddsförordningen” (GDPR), " +
      "“warehouse” alone (data warehousing) and “SQL Server Reporting Services” (SSRS, read only " +
      "as SQL Server). In running text, lower-case “go”, “rust” and “c” are missed.",
  },
  {
    id: "cv-columns",
    area: "Reading CVs",
    title: "A CV in two columns can be read wrongly",
    detail:
      "A PDF holds letters at places, not lines or columns. Lines of two columns can run together, " +
      "and a heading can be read as heading the wrong text.",
  },
  {
    id: "cv-scanned",
    area: "Reading CVs",
    title: "A scanned CV cannot be read",
    detail:
      "Pictures of pages hold no text, and no text recognition is done. Paste the text instead.",
  },
  {
    id: "cv-characters",
    area: "Reading CVs",
    title: "Some PDFs lose text when read",
    detail:
      "An unusual character map can give wrong text or none. Of a PDF form, only the text fields " +
      "are read.",
  },
  {
    id: "cv-limits",
    area: "Reading CVs",
    title: "A very long CV is not read to the end",
    detail:
      "Only the first 30 pages and the first 200,000 characters are read, and a file over 10 MB " +
      "is not read.",
  },
  {
    id: "cv-names",
    area: "Reading CVs",
    title: "A name can be read as a skill",
    detail:
      "An employer named without “at” or “hos” (“Flask Bar”), a place (“I grew up in Rust”) or " +
      "a job (“Summer job: Postman”) can be counted as the technology of that name.",
  },
  {
    id: "contacts",
    area: "Reading ads",
    title: "Removing contact names is a rule of thumb",
    detail:
      "Email addresses and phone numbers are removed by pattern, and sentences that look like " +
      "they name a contact person are dropped. A name written in an unusual way can slip through " +
      "into a short evidence quote.",
  },
  {
    id: "company-text",
    area: "Reading ads",
    title: "Some of a company's own text is still counted",
    detail:
      "A repeated sentence that is worded like a duty or a demand is counted, and so is a " +
      "company's description that stands in only a few of its ads. Either can name a technology " +
      "the job does not ask for.",
  },
  {
    id: "languages",
    area: "Reading ads",
    title: "Other languages are read less well",
    detail:
      "Requirement words are read in English and Swedish only, and the published accuracy was " +
      "measured on Swedish and European ads before the ads became worldwide.",
  },
  {
    id: "taxonomy",
    area: "Reading ads",
    title: "Only listed technologies are seen",
    detail: "A technology that is not in the list is invisible, both to the counts and to a match.",
  },
  {
    id: "labels",
    area: "Measurement",
    title: "The accuracy figures are judged by AI, not by people",
    detail:
      "The reference labels come from AI agents. They can share blind spots with each other and " +
      "with the rules they are checking.",
  },
  {
    id: "single-names",
    area: "Counting",
    title: "Each named skill is counted by itself",
    detail:
      "An ad that asks for “Java or Kotlin” counts both. Knowing MySQL does not count as knowing " +
      "SQL, nor Redis as knowing NoSQL.",
  },
];
