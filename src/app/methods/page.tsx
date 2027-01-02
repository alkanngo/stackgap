import { MatchRule } from "@/components/jobs/line-words";
import { connection } from "next/server";
import { RegionLink as Link } from "@/components/region-link";
import { CvAccuracy, readCvQuality } from "@/components/docs/cv-accuracy";
import { Evaluation } from "@/components/docs/evaluation";
import { HackerNews } from "@/components/docs/hacker-news";
import { KNOWN_FAULTS } from "@/components/docs/known-faults";
import {
  Code,
  DocHeader,
  Disclosure,
  DocSection,
  Entry,
  Ledger,
  type Contents,
} from "@/components/docs/layout";
import { MatchPicture } from "@/components/docs/match-picture";
import { OpenOnAnchor } from "@/components/docs/open-on-anchor";
import { MetricList } from "@/components/docs/metric-list";
import { loadMethodsData } from "@/components/docs/methods-data";
import { readQuality } from "@/components/docs/quality";
import { pageMetadata } from "@/components/docs/site";
import { Fixed, formatDay, formatInstant } from "@/components/docs/values";
import { formatCount, Metric } from "@/components/metric";
import { SKILL_CATEGORIES, SNIPPET_MAX_LENGTH } from "@/contract";
import { BOARDS } from "@/ingest/boards";
import { FEW } from "@/field/summary";
import { LIVE_CAP, WINDOW_DAYS } from "@/ingest/live-set";
import { EXTRACTOR_VERSION } from "@/lib/extract";
import { TAXONOMY } from "@/lib/skills/taxonomy";

export const metadata = pageMetadata(
  "/methods",
  "Methods",
  "How Stackgap counts job ads worldwide, reads skills and computes a match, with the SQL behind every number.",
);

const CONTENTS: Contents = [
  { id: "definitions", title: "Definitions" },
  { id: "live", title: "Window, places and languages" },
  { id: "match", title: "The match rule" },
  { id: "next", title: "Next best skill" },
  { id: "reading", title: "How ads are read" },
  { id: "sources", title: "Sources" },
  { id: "numbers", title: "Every number and its query" },
  { id: "accuracy", title: "Accuracy" },
  { id: "hacker-news", title: "Hacker News history" },
  { id: "faults", title: "Known faults" },
  { id: "privacy", title: "Privacy" },
];

const SOURCE_NAMES = {
  platsbanken: "Platsbanken",
  greenhouse: "Greenhouse boards",
  ashby: "Ashby boards",
  lever: "Lever boards",
} as const;

const SOURCE_NOTES = {
  platsbanken:
    "Read through its Data/IT occupation field. Plain sales, marketing and assistant titles are left out.",
  greenhouse: "Technical roles anywhere in the world, chosen by title and department.",
  ashby: "The same choice of roles as for Greenhouse.",
  lever: "The same choice of roles as for Greenhouse.",
} as const;

const categoryName = (category: string) =>
  category === "ai-ml" ? "AI and machine learning" : category[0]!.toUpperCase() + category.slice(1);

export default async function MethodsPage() {
  await connection();
  const [data, quality, cvQuality] = await Promise.all([
    loadMethodsData(),
    readQuality(),
    readCvQuality(),
  ]);
  const { totals, example, next, over, names, stack } = data;
  const name = (slug: string) => names.get(slug) ?? slug;
  const stackNames = stack.map(name).join(", ");
  const unscoredShare = totals.live ? Math.round((100 * totals.unscored) / totals.live) : 0;

  return (
    <main data-own-line>
      <OpenOnAnchor />
      <DocHeader title="Methods" contents={CONTENTS}>
        <p>
          <MatchRule /> What is counted, how a match is computed, where it can be wrong, and the
          query behind every number on this site. The numbers on this page are Worldwide.
          {data.sources[0]?.last && (
            <>
              {" "}
              Data from{" "}
              <time dateTime={String(data.sources[0].last)}>
                {formatDay(String(data.sources[0].last))}
              </time>
              .
            </>
          )}
        </p>
      </DocHeader>

      <section id="picture" aria-labelledby="picture-title" className="pb-8">
        <h2
          id="picture-title"
          className="wide border-t border-hairline pt-6 pb-2 text-xl font-bold"
        >
          Worked example
        </h2>
        {example ? (
          <MatchPicture {...example} stack={stack} names={names} />
        ) : (
          <p className="max-w-prose text-ink-2">
            No live ad in English has four to seven skills, so there is no match to draw yet.
          </p>
        )}
      </section>

      <DocSection
        id="definitions"
        title="Definitions"
        wide={
          <Ledger>
            <Entry term="Live ad" value={<Metric id="ads.live" value={totals.live} />}>
              An ad still published when its source was last read, and published in the window
              described below. They come from{" "}
              <Metric id="companies.live" value={totals.companies} /> company names.
            </Entry>
            <Entry term="Skill" value={<Metric id="skills.tracked" value={totals.tracked} />}>
              A technology or working method from a fixed list. An ad asks for a skill when its
              title or text names it.
            </Entry>
            <Entry term="Skills away">
              How many more skills an ad needs to match, taking its heaviest missing ones first. An
              ad <span data-number-source="definition">1 skill away</span> matches once you add one.
              On the front page, the further off an ad is, the smaller its dot. The ads the next
              best skill would move are hollow rings, each in its own distance group (a ring can
              stand among the ads <span data-number-source="definition">2 skills away</span>), short
              of the line until you add it.
            </Entry>
            <Entry term="With a score" value={<Metric id="ads.scored" value={totals.scored} />}>
              Live ads with at least 2 skills.
            </Entry>
            <Entry term="No score" value={<Metric id="ads.unscored" value={totals.unscored} />}>
              Live ads with fewer than 2 skills: there is too little to compare. That is{" "}
              <Fixed source="ads.unscored / ads.live">{unscoredShare}%</Fixed> of them.
            </Entry>
          </Ledger>
        }
      />

      <DocSection id="live" title="Window, places and languages">
        <p>
          {totals.windowDays === null ? (
            "No ads have been read into this database yet."
          ) : (
            <>
              The site shows open ads published in the last{" "}
              <Metric id="live.window.days" value={totals.windowDays} /> days before the newest
              finished read of the sources, not before today.
            </>
          )}{" "}
          The window starts at <Fixed source="src/ingest/live-set.ts">{WINDOW_DAYS[0]}</Fixed> days.
          If more than <Fixed source="src/ingest/live-set.ts">{formatCount(LIVE_CAP)}</Fixed> ads
          remain after merging, it is shortened by whole weeks until they fit. An ad without a
          publication date is left out.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Merging.</strong> Open ads with the same company and title in different places
            are one ad with several places; the newest stands for the others and each place keeps
            its own link. Two openings with the same company, title and place stay two ads. A merged
            ad is remote if any copy is, and its skills are those of the ad that stands for it.
          </li>
          <li>
            <strong>Regions.</strong> North America (United States, Canada, Mexico), Europe
            (geographic Europe including the United Kingdom, Switzerland, Norway, Ukraine and
            Turkey, not Russia; Sweden is part of it), Sweden, Asia-Pacific and Remote. An ad stands
            in every region one of its places lies in. Remote means the ad is remote, wherever.
          </li>
          <li>
            <strong>Places are never guessed</strong> from a company&apos;s home, a currency or the
            ad text. &ldquo;Anywhere&rdquo;, &ldquo;Worldwide&rdquo; and a bare &ldquo;Remote&rdquo;
            are unknown, shown as &ldquo;Location not stated&rdquo;. Ads that are elsewhere or state
            no place count under Worldwide (and Remote) only: now{" "}
            <Metric id="ads.live.outside" value={totals.outside} />.
          </li>
          <li>
            <strong>Language</strong> is read from the source, else judged from common words or the
            script; when that is not clear it stays unknown. An ad that is not in English carries a
            tag with the language&apos;s name beside its title. Titles are never translated.
          </li>
          <li>
            The company boards are chosen by us, so a region&apos;s ads are not a sample of its job
            market.
          </li>
        </ul>
      </DocSection>

      <DocSection id="match" title="The match rule">
        <p>
          Your match is the weight of the skills you have divided by the weight of all the skills in
          the ad. The comparison with the line is done in whole numbers (the weights doubled), so an
          ad exactly on it is a match, with no rounding.
        </p>
        <p>
          The best ads are ordered: matches first. Among them come first the ads that name four
          skills or more, then those that name only two or three, so that two of two never leads;
          the job list heads them &ldquo;Too few skills to judge&rdquo;. Each group goes by match,
          then by the weight of the skills you have, then the newer ad. Below the line the order is
          the same. The job list, the best matches on the front page and new reports use this order,
          and lists show the count behind each figure. The order never changes a figure, and a
          report made earlier keeps the ads it named.
        </p>
        <p>The same code scores the lists, the field and frozen reports.</p>
        <Code label="The rule in code">{`scored = skills >= 2
match  = scored && 10 * have >= 7 * total`}</Code>
      </DocSection>

      <DocSection
        id="next"
        title="Next best skill"
        note={
          next && (
            <>
              <p>Next for the example stack</p>
              <p
                className="wide mt-3 text-xl font-bold text-ink wrap-break-word"
                data-number-source="skill name"
              >
                {next.name}
              </p>
              <p className="mt-1 text-ink-2">
                moves <Metric {...next.metric} value={next.moved} className="font-bold text-over" />{" "}
                more {next.moved === 1 ? "ad" : "ads"} over the 70% line.
              </p>
            </>
          )
        }
      >
        <p>
          Each skill you do not have is counted by the scored ads it alone would move over the line.
          If the best of them moves fewer than <Fixed source="src/field/summary">{FEW}</Fixed> ads,
          pairs are counted too: two skills that together move more ads than any single skill does,
          where an ad they bring over already names one of your skills, or one of the two alone
          moves an ad. The step named is the skill or pair that moves the most ads; a single skill
          wins a tie with a pair. Ties between single skills go to the larger total gain in match,
          then to the name first in the alphabet. If nothing moves an ad over, the front page offers
          the skills that bring the most ads to one skill short.
        </p>
        <p>
          Only ads that name four skills or more count towards an offer, its number, the order of
          the list and the rings: a match of two of two says little. Adding a skill still moves
          every ad that then matches, and if ads naming two or three skills cross too, the message
          after the crossing counts them apart.
        </p>
        <p>
          For the example stack (<span data-number-source="skill names">{stackNames}</span>), you
          match <Metric id="stack.over" params={{ skills: stack }} value={over} /> ads today.
          {!next && " No single skill and no two together move another ad over the line."}
        </p>
        <p>
          It is a count over today&apos;s ads. It does not know your line of work, how hard a skill
          is to learn or whether an employer would take you.
        </p>
      </DocSection>

      <DocSection
        id="reading"
        title="How ads are read"
        note={
          <>
            <p>
              Extractor version <Fixed source="src/lib/extract">{EXTRACTOR_VERSION}</Fixed>. The
              same input always gives the same result.
            </p>
            <h3 className="mt-6 font-semibold text-ink">The list of skills</h3>
            {SKILL_CATEGORIES.map((category) => (
              <details key={category} className="border-b border-hairline">
                <summary className="flex min-h-11 cursor-pointer items-center text-ink">
                  {categoryName(category)}
                </summary>
                <p className="pb-3 text-ink-2" data-number-source="skill names">
                  {TAXONOMY.filter((s) => s.category === category)
                    .map((s) => s.name)
                    .join(", ")}
                </p>
              </details>
            ))}
          </>
        }
      >
        <p>
          No language model reads the ads. The title and text are searched for the names and common
          spellings of each skill, in Swedish and English, including Swedish compound words. The
          words that mark a requirement (must have, nice to have and the like) are read in English
          and Swedish only, so ads in other languages mostly have skills that are not marked.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Words that are also ordinary language (Go, R, C, Swift, Rust, Spring and others) count
            only when the words around them show a technology is meant, for example in a list with
            other technologies.
          </li>
          <li>
            Whether a skill is a must-have, a nice to have or not marked comes from the heading
            above it and the phrases in its sentence, such as &quot;meriterande&quot; or &quot;must
            have&quot;.
          </li>
          <li>
            Sentences that carry contact details, lists of customers and investors, and links are
            ignored. A vendor&apos;s own product counts in its ads only under a requirements heading
            or in the job title.
          </li>
          <li>
            On a company board, a sentence that the company repeats in ads with different titles is
            its own text. A skill named only there is counted when the sentence reads as a duty or a
            demand of the job, or says which tools are used. Praise of the company and closing
            invitations to apply do not count. Sentences that name a person with their role are not
            read.
          </li>
          <li>
            For each skill one short quote is kept as evidence, at most{" "}
            <Fixed source="src/contract">{SNIPPET_MAX_LENGTH}</Fixed> characters, with contact
            details removed. The rest of the ad text is discarded.
          </li>
        </ul>
        <p>
          A CV you give the front page is read in your browser with the same list and rules, changed
          for a person&apos;s text about themselves. In a skills section a word such as C or Go can
          count on its own. In a CV, nothing under a heading for interests or hobbies, or under
          references, counts. A skill that the sentence says you do not have, or only want to learn,
          is left out. Links and addresses are skipped, and so is a company such as Oracle where it
          stands as an employer. Each skill found is shown with its line, and you can remove it.
        </p>
      </DocSection>

      <DocSection
        id="sources"
        title="Sources"
        note={
          <p>
            Licences and terms are on the{" "}
            <Link href="/data#sources" className="inline-block py-2 text-ink underline">
              data page
            </Link>
            .
          </p>
        }
        wide={
          <Ledger>
            {data.sources.map((s) => (
              <Entry
                key={s.source}
                term={SOURCE_NAMES[s.source]}
                value={<Metric id={`ads.live.${s.source}`} value={s.ads} />}
              >
                <p>{SOURCE_NOTES[s.source]}</p>
                <p className="text-sm">
                  {s.boards !== null && (
                    <>
                      Boards with live ads:{" "}
                      <Metric
                        id="boards.live.source"
                        params={{ source: s.source }}
                        value={s.boards}
                      />
                      .{" "}
                    </>
                  )}
                  Last read:{" "}
                  {s.last === null ? (
                    "never"
                  ) : (
                    <Metric
                      id="ingest.last.source"
                      params={{ source: s.source }}
                      value={String(s.last)}
                      format={(v) => formatInstant(String(v))}
                    />
                  )}
                </p>
              </Entry>
            ))}
            {totals.months > 0 && (
              <>
                <Entry
                  term="Swedish history: months"
                  value={<Metric id="trends.months" value={totals.months} />}
                >
                  Months of the archive that can be drawn.
                </Entry>
                <Entry
                  term="Swedish history: ads"
                  value={<Metric id="trends.ads" value={totals.historical} />}
                >
                  Distinct Data/IT ads behind those months.
                </Entry>
              </>
            )}
          </Ledger>
        }
        after={
          <>
            <p>
              The figure for each source is its number of live ads. An ad is closed when Platsbanken
              says it is removed, or when a complete read of its company board no longer holds it. A
              read that fails closes nothing.
            </p>
            <p>
              <Link href="/trends" className="underline">
                Trends
              </Link>{" "}
              has two views, never drawn together. It opens on the Hacker News threads (see{" "}
              <a href="#hacker-news" className="underline">
                below
              </a>
              ). The second, the{" "}
              <Link href="/trends?data=sweden" className="underline">
                Swedish history
              </Link>
              , comes from Arbetsförmedlingen&apos;s archive of published ads, Data/IT only, read
              with the same extractor and stored as monthly totals. An ad repeated within a month
              counts once: same employer, same skills and at least{" "}
              <Fixed source="src/history/reposts.ts">90%</Fixed> of its five-word runs, ignoring
              case, digits and punctuation. Months that cannot be trusted are drawn as gaps or
              marked partial. The archive has removed sentences from the descriptions for long
              stretches (see{" "}
              <a href="#faults" className="underline">
                known faults
              </a>
              ), so those months undercount skills and are not comparable with the others.
              {totals.months === 0 && " No Swedish history is loaded in this database yet."}
            </p>
            <details className="border-b border-hairline">
              <summary className="flex min-h-11 cursor-pointer items-center">
                The company boards that are read
              </summary>
              <p className="pb-3 text-sm text-ink-2" data-number-source="src/ingest/boards.ts">
                {BOARDS.map((b) => b.company)
                  .sort((a, b) => a.localeCompare(b))
                  .join(", ")}
              </p>
            </details>
          </>
        }
      />

      <DocSection
        id="numbers"
        title="Every number and its query"
        note={
          <p>
            These are the queries the site runs. A check compares each number on each page with its
            query (<code>npm run verify:numbers</code>).
          </p>
        }
        wide={
          <Disclosure fold summary="Each query, with its SQL and today's value">
            <MetricList />
          </Disclosure>
        }
      />

      <Evaluation quality={quality} cv={<CvAccuracy quality={cvQuality} />} />

      <HackerNews />

      <DocSection
        id="faults"
        title="Known faults"
        wide={
          <Ledger testId="known-faults">
            {KNOWN_FAULTS.map((fault) => (
              <Entry
                key={fault.id}
                words
                term={
                  <>
                    {fault.title}
                    <span className="block text-sm font-normal text-ink-3">{fault.area}</span>
                  </>
                }
              >
                <p data-number-source="documented limitation">{fault.detail}</p>
                {fault.id === "unscored" && (
                  <p>
                    Now <Metric id="ads.unscored" value={totals.unscored} /> of{" "}
                    <Metric id="ads.live" value={totals.live} /> live ads.
                  </p>
                )}
              </Entry>
            ))}
          </Ledger>
        }
      />

      <DocSection
        id="privacy"
        title="Privacy"
        wide={
          <Ledger>
            <Entry term="Your CV" words value="Read in your browser">
              A PDF or pasted text is read by code that runs in your browser. The file, its name,
              its text and your contact details are not sent, logged, stored or put in the address.
              The PDF reader, Mozilla&apos;s pdf.js, is served from this site and loaded only when
              you choose or drop a file. Only the skills you confirm are kept, as skills you picked
              (next entry). An automatic test records all network traffic during an import to check
              this (<code>e2e/cv-privacy.spec.ts</code>).
            </Entry>
            <Entry term="In your browser" words value="Your skills">
              The skills you pick, or confirm from your CV, are kept in local storage under{" "}
              <code>stackgap:simulator:v1</code>. The front page counts your matches in the browser,
              so importing a CV there sends no skill to the server. Other pages do send them: Jobs
              sends all of them when it asks which ads match, and Trends asks for the history of up
              to three. A chart you change on Trends, and its CSV download, carry the chart&apos;s
              skills in the address (<code>?skills=</code>). Share as report sends all of them and
              the report stores them (see Reports).
            </Entry>
            <Entry term="The cookie" words value="A random id">
              <code>sg_visitor</code> holds a random id so that saved jobs can be found again. It is
              set the first time you save a job, not before, is not readable by scripts and lasts a
              year. The database stores that id with the ids of the saved ads.
            </Entry>
            <Entry term="Reports" words value="Skills and counts">
              A shared report stores the chosen skills, the numbers at that moment and the titles
              and companies of its best matching ads, with no id of yours. Anyone who has its link
              can read it, and the report&apos;s links back to the front page carry those skills in
              the address.
            </Entry>
            <Entry term="Request limits" words value="A hashed address">
              To limit request rates, a keyed hash of your IP address is counted in the database and
              deleted after about two hours. The address itself is not stored. A host may keep its
              own server logs.
            </Entry>
            <Entry term="About the ads" words value="No contact details">
              Full ad texts are not stored. Email addresses, phone numbers and sentences naming a
              contact person are removed before anything is saved.
            </Entry>
          </Ledger>
        }
      >
        <p>
          There are no accounts, no analytics and no third-party scripts. Everything that is kept is
          listed here.
        </p>
      </DocSection>
    </main>
  );
}
