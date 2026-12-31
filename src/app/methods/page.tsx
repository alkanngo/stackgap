import { MatchRule } from "@/components/jobs/line-words";
import { connection } from "next/server";
import Link from "next/link";
import { Evaluation } from "@/components/docs/evaluation";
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
import { Metric } from "@/components/metric";
import { SKILL_CATEGORIES, SNIPPET_MAX_LENGTH } from "@/contract";
import { BOARDS } from "@/ingest/boards";
import { EXTRACTOR_VERSION } from "@/lib/extract";
import { TAXONOMY } from "@/lib/skills/taxonomy";

export const metadata = pageMetadata(
  "/methods",
  "Methods",
  "How Stackgap counts job ads, reads skills and computes a match, with the SQL behind every number.",
);

const CONTENTS: Contents = [
  { id: "definitions", title: "Definitions" },
  { id: "match", title: "The match rule" },
  { id: "next", title: "Next best skill" },
  { id: "reading", title: "How ads are read" },
  { id: "sources", title: "Sources" },
  { id: "numbers", title: "Every number and its query" },
  { id: "accuracy", title: "Accuracy" },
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
  platsbanken: "Read through its Data/IT occupation field.",
  greenhouse: "Technical roles based in Spain or Dubai, or remote and open to Europe.",
  ashby: "The same choice of roles as for Greenhouse.",
  lever: "The same choice of roles as for Greenhouse.",
} as const;

const categoryName = (category: string) =>
  category === "ai-ml" ? "AI and machine learning" : category[0]!.toUpperCase() + category.slice(1);

export default async function MethodsPage() {
  await connection();
  const [data, quality] = await Promise.all([loadMethodsData(), readQuality()]);
  const { totals, example, next, names, stack } = data;
  const name = (slug: string) => names.get(slug) ?? slug;
  const stackNames = stack.map(name).join(", ");
  const unscoredShare = totals.live ? Math.round((100 * totals.unscored) / totals.live) : 0;

  return (
    <main data-own-line>
      <OpenOnAnchor />
      <DocHeader title="Methods" contents={CONTENTS}>
        <p>
          <MatchRule /> What is counted, how a match is computed, where it can be wrong, and the
          query behind every number on this site.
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
              A job ad that was still published when its source was last read. They come from{" "}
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
                {next.basis === "line" ? (
                  <>
                    moves{" "}
                    <Metric
                      id="stack.moved"
                      params={{ skills: stack, skill: next.slug }}
                      value={next.moved}
                      className="font-bold text-over"
                    />{" "}
                    more ads over the 70% line.
                  </>
                ) : (
                  "moves no ad over the 70% line; it gives the largest gain in match."
                )}
              </p>
            </>
          )
        }
      >
        <p>
          Of the skills you do not have, the one that would turn the most scored ads into matches.
          Ties go to the larger total gain in match, then to the name first in the alphabet. If no
          single skill moves any ad, the one with the largest gain is shown and labelled as that.
          Advice stays near what you know: two skills together are offered only if an ad they bring
          over the line already names one of your skills. The number beside an offer is every ad
          that would cross the line.
        </p>
        {next && (
          <p>
            For the example stack (<span data-number-source="skill names">{stackNames}</span>), you
            match <Metric id="stack.over" params={{ skills: stack }} value={next.over} /> ads today.
          </p>
        )}
        <p>
          It is a count over today&apos;s ads. It does not say how hard a skill is to learn or
          whether an employer would take you.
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
          spellings of each skill, in Swedish and English, including Swedish compound words.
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
            ignored. A vendor&apos;s own product counts in its ads only under a requirements
            heading.
          </li>
          <li>
            For each skill one short quote is kept as evidence, at most{" "}
            <Fixed source="src/contract">{SNIPPET_MAX_LENGTH}</Fixed> characters, with contact
            details removed. The rest of the ad text is discarded.
          </li>
        </ul>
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
                  term="History: months"
                  value={<Metric id="trends.months" value={totals.months} />}
                >
                  Months of the archive that can be drawn.
                </Entry>
                <Entry
                  term="History: ads"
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
              The figure for each source is its number of live ads. An ad is closed when a complete
              read of its source no longer contains it. A read that fails or returns less than half
              as much as the one before closes nothing.
            </p>
            <p>
              The{" "}
              <Link href="/trends" className="underline">
                trends
              </Link>{" "}
              come from Arbetsförmedlingen&apos;s archive of published ads, Data/IT only, read with
              the same extractor and stored as monthly totals. An ad repeated within a month counts
              once: same employer, same skills and at least{" "}
              <Fixed source="src/history/reposts.ts">90%</Fixed> of its five-word runs, ignoring
              case, digits and punctuation. Months that cannot be trusted are drawn as gaps or
              marked partial. The archive has removed sentences from the descriptions for long
              stretches (see{" "}
              <a href="#faults" className="underline">
                known faults
              </a>
              ), so those months undercount skills and are not comparable with the others.
              {totals.months === 0 && " No history is loaded in this database yet."}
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

      <Evaluation quality={quality} />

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
            <Entry term="In your browser" words value="Your skills">
              The skills you pick are kept in local storage under <code>stackgap:simulator:v1</code>
              . They are sent to the server only as part of the questions the page asks, such as
              which jobs match.
            </Entry>
            <Entry term="The cookie" words value="A random id">
              <code>sg_visitor</code> holds a random id so that saved jobs can be found again. It is
              set the first time you save a job, not before, is not readable by scripts and lasts a
              year. The database stores that id with the ids of the saved ads.
            </Entry>
            <Entry term="Reports" words value="Skills and counts">
              A shared report stores the chosen skills, the numbers at that moment and the titles
              and companies of its best matching ads, with no id of yours. Anyone who has its link
              can read it.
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
