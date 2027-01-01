"use client";

import { LanguageTag } from "@/components/language-tag";
import type { SkillOption } from "@/components/skill-combobox";
import { AddPrompt } from "./add-prompt";
import { isExampleStack } from "./basis";
import { Button } from "@/components/button";
import { PAGE_TITLE } from "@/components/page-header";
import { type Requirement } from "@/contract";
import { isOver } from "@/lib/match";
import {
  selectCanUndo,
  selectHydrated,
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
  fullPlace,
  isWithdrawn,
  matchOf,
  NOT_STATED,
  placeOf,
  quotedFrom,
  SOURCE_NAMES,
  type JobRow,
} from "./model";
import { SaveButton } from "./save-button";
import { SaveNote } from "./save-note";
import { useLayoutEffect, useRef } from "react";
import { inBarOrder, SkillBar, SkillRow, WEIGHT } from "./skill-bar";

export type JobDetailData = Omit<JobRow, "skills"> & {
  firstSeenAt: string;
  lastSeenAt: string;
  skills: (JobRow["skills"][number] & { snippet: string })[];
};

export function JobDetail({
  job,
  saved,
  skills,
}: {
  job: JobDetailData;
  saved: JobRow[];
  /** Every tracked skill, for the box a visitor without skills types into. */
  skills: readonly SkillOption[];
}) {
  useUndoRedoShortcuts();
  const dispatch = useAppDispatch();
  const stack = useAppSelector(selectSkills);
  const hydrated = useAppSelector(selectHydrated);
  // Without skills there is no match to show: not a nought, and no verdict.
  const none = hydrated && stack.length === 0;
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
  if (isWithdrawn(job)) return <Withdrawn job={job} saved={saved} />;

  // One place for every ad: the column beside the title, on a phone under the company.
  const score = (
    <div data-score className="flex basis-full flex-col items-start">
      {match.percent !== null ? (
        <p
          data-match
          className={`flex flex-col items-start max-sm:flex-row max-sm:items-center max-sm:gap-3 ${
            match.over ? "text-over" : ""
          }`}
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
              {match.over ? (
                isExampleStack(mineList) ? (
                  "Matches"
                ) : (
                  "You match"
                )
              ) : (
                <LineName lead="Below the" />
              )}
            </span>
            <span className="block text-sm text-ink-3" data-number-source="this ad's skills">
              {job.skills.filter((s) => mine.has(s.slug)).length} of {job.skills.length} skills
            </span>
          </span>
        </p>
      ) : (
        <p>
          <span className="block text-sm font-semibold sm:text-lg">No score</span>
          <span className="block text-sm text-ink-3" data-number-source="match rule">
            The ad names fewer than 2 skills we track.
          </span>
        </p>
      )}
    </div>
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
            {job.language && job.language !== "en" && (
              <p className="pt-1">
                <LanguageTag language={job.language} />
              </p>
            )}
            <p className="mt-2 break-words text-ink-2" data-number-source="ad">
              <span className="font-semibold text-ink">{job.company}</span>
              {` · ${placeOf(job)}`}
            </p>
          </header>
          <div className="over-side flex flex-row flex-wrap content-start items-center gap-x-4 gap-y-2 pt-1 pb-5 max-sm:pt-1 max-sm:pb-0 max-sm:pl-0 sm:row-span-2">
            {/* with no skills there is no figure: the strip below says how to get one */}
            {!(none && match.percent !== null) && score}
            <SaveButton job={job} initial={saved} />
            {link && (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center gap-1 text-sm font-semibold"
              >
                <span className="underline underline-offset-4">Read the original ad</span>
                <span className="sr-only"> on {source}, opens in a new tab</span>
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
          <div className="short-side self-start pt-2 pb-5 max-sm:pt-0 max-sm:pr-0 max-sm:pb-1">
            {match.percent !== null && !none && <Basis />}
          </div>
        </div>

        {match.percent !== null && none && (
          <div data-match className="pb-3 max-sm:bg-surface">
            <AddPrompt skills={skills} />
          </div>
        )}

        {match.percent !== null && !none && (
          <section aria-labelledby="match-heading" className="border-t border-ink">
            <h2 id="match-heading" className="sr-only">
              Your match
            </h2>
            <div data-match className="pt-8 pb-4 max-sm:bg-surface">
              <SkillBar skills={job.skills} mine={mine} over={match.over} />
            </div>
          </section>
        )}

        {/* Wide: the skills and what the ad says of them, and beside them the facts about it. */}
        <div
          className={`split border-t max-lg:block max-sm:bg-surface ${match.percent === null || none ? "border-ink" : "border-hairline"}`}
        >
          <div className="short-side max-lg:pr-0">
            {job.skills.length > 0 && (
              <section aria-labelledby="asked-skills">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-ink py-2">
                  <h2 id="asked-skills" className="wide text-base font-bold">
                    What it asks for
                  </h2>
                  {/* Before the quotes, which are in the ad's language and marked as such. */}
                  <p data-quoted className="text-sm text-ink-2">
                    {quotedFrom(job.language)}
                  </p>
                </div>
                <ul data-match>
                  {inBarOrder(job.skills, mine).map((skill) => {
                    const held = mine.has(skill.slug);
                    const { slug, name, requirement } = skill;
                    return (
                      <SkillRow
                        key={slug}
                        skill={skill}
                        held={held}
                        over={match.over}
                        weight={
                          <span data-number-source="SPEC.md, match weights">
                            {WEIGHT[requirement] / 2}
                          </span>
                        }
                        action={
                          held ? (
                            <Button
                              variant="quiet"
                              data-skill={slug}
                              className="needs-js ml-auto px-2! underline underline-offset-4"
                              aria-label={`I don't have this: ${name}`}
                              onClick={() => change("remove", slug)}
                            >
                              I don&apos;t have this
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              data-skill={slug}
                              className="needs-js ml-auto whitespace-nowrap"
                              aria-label={`I have this: ${name}`}
                              onClick={() => change("add", slug)}
                            >
                              <span aria-hidden="true">+</span>I have this
                            </Button>
                          )
                        }
                      >
                        <blockquote
                          lang={job.language ?? undefined}
                          className="text-sm break-words text-ink-2"
                        >
                          {skill.snippet}
                        </blockquote>
                        {crosses(slug, requirement) && (
                          <p className="mt-1 text-sm font-semibold">
                            {isExampleStack(mineList)
                              ? "Adding it makes this ad match."
                              : "Adding it makes this an ad you match."}
                          </p>
                        )}
                      </SkillRow>
                    );
                  })}
                </ul>
                <div className="pt-3 text-sm text-ink-3">
                  {single.length > 0 && (
                    <p data-match className="pb-1 font-semibold text-ink">
                      1 skill away from a match:{" "}
                      <span data-number-source="skill names">
                        {single.map((s) => s.name).join(" or ")}
                      </span>
                      .
                    </p>
                  )}
                  <p>
                    Each skill counts by itself: “Java or Kotlin” counts both, and MySQL does not
                    count as SQL.
                  </p>
                  {match.percent !== null && (
                    <p data-number-source="match rule">
                      One segment per skill, as wide as its weight, yours first and filled: a
                      must-have weighs 2, one not marked 1.5, a nice to have 1.
                    </p>
                  )}
                  <p>Contact details are removed from the quotes.</p>
                </div>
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
              <dt className="text-ink-3">{job.locations.length > 1 ? "Places" : "Place"}</dt>
              <dd data-number-source="ad">
                <Places locations={job.locations} source={source} />
              </dd>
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

/** A company board's closed ad: that it is gone, and which it was. */
function Withdrawn({ job, saved }: { job: JobDetailData; saved: JobRow[] }) {
  return (
    <main data-own-line>
      <div className="split max-sm:bg-surface">
        <div className="short-side pt-2">
          <BackLink />
        </div>
      </div>
      <div className="split border-y border-ink max-sm:bg-surface" role="note">
        <p className="short-side py-3 text-sm font-semibold">
          This ad is no longer listed on Stackgap. It was last seen on {SOURCE_NAMES[job.source]} on{" "}
          <time dateTime={job.lastSeenAt}>{formatDate(job.lastSeenAt)}</time>. What it said is no
          longer shown here.
        </p>
      </div>
      <article aria-labelledby="job-title" className="split max-sm:bg-surface">
        <header className="short-side pt-1 pb-5">
          <h1
            id="job-title"
            lang={job.language ?? undefined}
            data-number-source="ad title"
            className={`${PAGE_TITLE} hyphens-auto`}
          >
            {job.title}
          </h1>
          <p className="mt-2 break-words text-ink-2" data-number-source="ad">
            <span className="font-semibold text-ink">{job.company}</span>
          </p>
          <div className="pt-3">
            <SaveButton job={job} initial={saved} />
          </div>
        </header>
      </article>
    </main>
  );
}

/** Every place of the ad; where its postings differ, each place links to its own. */
function Places({ locations, source }: { locations: JobDetailData["locations"]; source: string }) {
  if (locations.length === 0) return NOT_STATED;
  const apart = new Set(locations.map((l) => l.url)).size > 1;
  return (
    <ul data-places>
      {locations.map((place, i) => (
        <li key={i}>
          {apart && /^https?:\/\//.test(place.url) ? (
            <a
              href={place.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4"
            >
              {fullPlace(place)}
              <span className="sr-only">, the ad there on {source}, opens in a new tab</span>
              <span aria-hidden="true">↗</span>
            </a>
          ) : (
            fullPlace(place)
          )}
        </li>
      ))}
    </ul>
  );
}
