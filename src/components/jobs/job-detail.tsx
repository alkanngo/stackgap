"use client";

import { Button } from "@/components/button";
import { PAGE_TITLE } from "@/components/page-header";
import { type Requirement } from "@/contract";
import { FEW_WORDS, isOver, namesFew } from "@/lib/match";
import {
  selectCanUndo,
  selectSkills,
  simulatorActions,
  useAppDispatch,
  useAppSelector,
  useUndoRedoShortcuts,
} from "@/simulator";
import { BackLink } from "./back-link";
import { Basis } from "./basis";
import { LineName } from "./line-words";
import { Metric } from "@/components/metric";
import { formatPercent } from "@/lib/format";
import {
  formatDate,
  matchOf,
  placeOf,
  quotedFrom,
  REQUIREMENT_WORDS,
  SOURCE_NAMES,
  type JobRow,
} from "./model";
import { SaveButton } from "./save-button";
import { SaveNote } from "./save-note";
import { useLayoutEffect, useRef } from "react";
import { BarLabels, inBarOrder, SkillBar } from "./skill-bar";
import { SkillLegend } from "./skill-legend";

export type JobDetailData = Omit<JobRow, "skills"> & {
  language: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  skills: (JobRow["skills"][number] & { snippet: string })[];
};

/** The bar's width at the narrowest `lg` screen. */

const ORDER: readonly Requirement[] = ["required", "unknown", "preferred"];
const WEIGHT = { required: 4, unknown: 3, preferred: 2 } as const;

export function JobDetail({ job, saved }: { job: JobDetailData; saved: JobRow[] }) {
  useUndoRedoShortcuts();
  const dispatch = useAppDispatch();
  const stack = useAppSelector(selectSkills);
  const canUndo = useAppSelector(selectCanUndo);
  const mine = new Set(stack);
  const mineList = [...stack].sort();
  const match = matchOf(job.skills, mine);
  const source = SOURCE_NAMES[job.source];
  const link = /^https?:\/\//.test(job.url) ? job.url : null;
  // The one skill that would take this ad over the line, heaviest first.
  const crosses = (slug: string, requirement: Requirement) =>
    match.scored &&
    !match.over &&
    !mine.has(slug) &&
    isOver(match.have + WEIGHT[requirement], match.total);
  const single = job.skills.filter((s) => crosses(s.slug, s.requirement));

  // A skill moves to the other list when it changes, so its button is a new one: focus follows.
  const acted = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!acted.current) return;
    document.querySelector<HTMLElement>(`[data-skill="${CSS.escape(acted.current)}"]`)?.focus();
    acted.current = null;
  }, [stack]);
  const change = (action: "add" | "remove", slug: string) => {
    acted.current = slug;
    dispatch(simulatorActions[action](slug));
  };
  const held = job.skills.filter((s) => mine.has(s.slug));
  const missing = ORDER.flatMap((requirement) =>
    job.skills.filter((s) => s.requirement === requirement && !mine.has(s.slug)),
  );
  const requirementOf = (s: (typeof job.skills)[number]) => (
    <span className="text-sm text-ink-2">{REQUIREMENT_WORDS[s.requirement]}</span>
  );

  const quote = (s: (typeof job.skills)[number], className: string) => (
    <blockquote lang={job.language ?? undefined} className={`text-sm break-words ${className}`}>
      {s.snippet}
    </blockquote>
  );

  // The number stands on the side of the line that the ad is on: under the title when short,
  // past the line when over.
  const score = match.percent !== null && (
    <p
      data-match
      data-score
      className={
        match.over
          ? "flex basis-full flex-col items-start text-over max-sm:flex-row max-sm:items-center max-sm:gap-3"
          : "mt-3 flex items-center gap-3"
      }
    >
      <Metric
        id="job.match"
        params={{ id: job.id, skills: mineList }}
        value={match.percent}
        format={formatPercent}
        className="narrow block text-xl font-bold md:text-display"
      />
      <span>
        <span className="block text-sm font-semibold sm:text-lg">
          {match.over ? "You match" : <LineName lead="Below the" />}
        </span>
        <span className="block text-sm text-ink-3" data-number-source="this ad's skills">
          {job.skills.filter((s) => mine.has(s.slug)).length} of {job.skills.length} skills
          {namesFew(job.skills.length) && ` · ${FEW_WORDS}`}
        </span>
      </span>
    </p>
  );

  return (
    // The rule belongs to the bar here: down the page it would only run beside and through text.
    <main data-own-line>
      <div className="split max-sm:bg-surface">
        <div className="short-side pt-2">
          <BackLink />
        </div>
      </div>
      {job.closedAt && (
        <div className="split border-y border-ink max-sm:bg-surface" role="note">
          <p className="short-side py-3 text-sm font-semibold">
            This ad has been removed from {source}. It was last seen there on{" "}
            <time dateTime={job.lastSeenAt}>{formatDate(job.lastSeenAt)}</time>.
          </p>
        </div>
      )}
      <article aria-labelledby="job-title">
        {/* On a phone the title needs the width: this block covers the rule, actions go under. */}
        {/* In this order on a phone: title, company, score, actions, whose skills, bar. */}
        <div className="split max-sm:block max-sm:bg-surface sm:grid-rows-[auto_1fr]">
          <header className="short-side pt-1 max-sm:pr-0">
            <h1
              id="job-title"
              lang={job.language ?? undefined}
              data-number-source="ad title"
              className={`${PAGE_TITLE} hyphens-auto`}
            >
              {job.title}
            </h1>
            <p className="mt-2 text-ink-2" data-number-source="ad">
              <span className="font-semibold text-ink">{job.company}</span>
              {placeOf(job) && ` · ${placeOf(job)}`}
            </p>
            {!match.over && score}
          </header>
          <div className="over-side flex flex-row flex-wrap content-start items-center gap-x-4 gap-y-2 pt-1 pb-5 max-sm:pt-1 max-sm:pb-0 max-sm:pl-0 sm:row-span-2">
            {match.over && score}
            <SaveButton job={job} initial={saved} />
            {link && (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center gap-1 text-sm font-semibold"
              >
                <span className="underline underline-offset-4">Original ad</span>
                <span className="sr-only"> on {source}, opens in a new tab</span>
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
          <div className="short-side self-start pt-2 pb-5 max-sm:pt-0 max-sm:pr-0 max-sm:pb-1">
            {match.percent !== null && <Basis />}
          </div>
        </div>

        <section aria-labelledby="match-heading" className="border-t border-ink">
          <h2 id="match-heading" className="sr-only">
            Your match
          </h2>
          {match.percent !== null ? (
            <BarLabels skills={job.skills} mine={mine} total={match.total}>
              {/* On a phone the line is the bar's own: it ends below it. */}
              <div data-match data-bar-space className="pt-8 pb-11 max-sm:bg-surface">
                <SkillBar
                  skills={job.skills}
                  mine={mine}
                  have={match.have}
                  total={match.total}
                  over={match.over}
                />
              </div>
              <div className="split max-sm:block max-sm:bg-surface">
                <div className="short-side pt-1 pb-3 text-sm text-ink-3 max-sm:pr-0">
                  <div data-match className="text-ink">
                    <SkillLegend
                      skills={inBarOrder(job.skills, mine)}
                      held={mine}
                      over={match.over}
                      numbered
                    />
                  </div>
                  <p data-number-source="match rule">
                    One block per skill, yours first, filled when you have it. A required skill is
                    twice as wide as a preferred one, an unmarked one 1.5 times.
                  </p>
                  {single.length > 0 && (
                    <p data-match className="mt-1 font-semibold text-ink">
                      1 skill away from a match:{" "}
                      <span data-number-source="skill names">
                        {single.map((s) => s.name).join(" or ")}
                      </span>
                      .
                    </p>
                  )}
                </div>
              </div>
            </BarLabels>
          ) : (
            <div className="split py-4">
              <p className="short-side text-ink-2">
                No score: the ad names fewer than 2 skills we track.
              </p>
            </div>
          )}
        </section>

        {/* Wide: the skills and what the ad says of them, and beside them the facts about it. */}
        <div className="split border-t border-hairline max-lg:block max-sm:bg-surface">
          <div className="short-side max-lg:pr-0">
            {job.skills.length > 0 && (
              <p className="pt-3 text-sm text-ink-3">
                {quotedFrom(job.language)} Contact details are removed.
              </p>
            )}
            {missing.length > 0 && (
              <section aria-labelledby="asked-skills" className="pt-4">
                <h2 id="asked-skills" className="wide border-b border-ink py-2 text-base font-bold">
                  {held.length > 0 ? "It also asks for" : "Skills the ad names"}
                </h2>
                <ul>
                  {missing.map((s) => (
                    <li key={s.slug} className="border-b border-hairline py-3">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <h3 className="font-semibold">{s.name}</h3>
                          {requirementOf(s)}
                        </div>
                        <span data-match>
                          <Button
                            variant="outline"
                            data-skill={s.slug}
                            className="needs-js whitespace-nowrap"
                            aria-label={`Add to my skills: ${s.name}`}
                            onClick={() => change("add", s.slug)}
                          >
                            <span aria-hidden="true">+</span>
                            Add to my skills
                          </Button>
                        </span>
                      </div>
                      {quote(s, "mt-1 text-ink-2")}
                      <p data-match className="mt-1 text-sm font-semibold empty:hidden">
                        {crosses(s.slug, s.requirement) && "Adding it makes this an ad you match."}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {held.length > 0 && (
              <section data-match aria-labelledby="held-skills" className="pt-4">
                <h2 id="held-skills" className="wide border-b border-ink py-2 text-base font-bold">
                  Your skills in this ad
                </h2>
                <ul>
                  {held.map((s) => (
                    <li key={s.slug} className="border-b border-hairline pb-2">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <h3 className="text-sm font-semibold">{s.name}</h3>
                        {requirementOf(s)}
                        <Button
                          variant="quiet"
                          data-skill={s.slug}
                          className="needs-js px-2! underline underline-offset-4"
                          aria-label={`Remove ${s.name} from my skills`}
                          onClick={() => change("remove", s.slug)}
                        >
                          Remove
                        </Button>
                      </div>
                      {quote(s, "text-ink-3")}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {canUndo && (
              <div className="needs-js py-3">
                <Button onClick={() => dispatch(simulatorActions.undo())}>Undo skill change</Button>
              </div>
            )}
          </div>

          <section aria-labelledby="about-heading" className="over-side pt-4 max-lg:pl-0">
            <h2 id="about-heading" className="wide border-b border-ink py-2 text-base font-bold">
              About this ad
            </h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 py-3 text-sm">
              <dt className="text-ink-3">Source</dt>
              <dd>{source}</dd>
              {job.publishedAt && (
                <>
                  <dt className="text-ink-3">Published</dt>
                  <dd>
                    <time dateTime={job.publishedAt}>{formatDate(job.publishedAt)}</time>
                  </dd>
                </>
              )}
              <dt className="text-ink-3">First read</dt>
              <dd>
                <time dateTime={job.firstSeenAt}>{formatDate(job.firstSeenAt)}</time>
              </dd>
              <dt className="text-ink-3">{job.closedAt ? "Last seen" : "Still listed"}</dt>
              <dd>
                <time dateTime={job.lastSeenAt}>{formatDate(job.lastSeenAt)}</time>
              </dd>
            </dl>
            <div className="pb-2">
              <SaveNote />
            </div>
          </section>
        </div>
      </article>
    </main>
  );
}
