import { RegionLink as Link } from "@/components/region-link";
import { Fragment } from "react";
import { LanguageTag } from "@/components/language-tag";
import type { Region } from "@/contract";
import { isExampleStack } from "./basis";
import { MatchFigure } from "./match-line";
import {
  isWithdrawn,
  formatDate,
  jobPath,
  openingLabels,
  placeOf,
  REQUIREMENT_MARK,
  skillLabel,
  SOURCE_NAMES,
  type JobRow,
} from "./model";
import { rememberPlace } from "./place";
import { RowBar } from "./row-bar";
import { SaveButton } from "./save-button";
import { useSavedJobs } from "./use-saved";

/** Names that fit one line from `lg` and two on the narrowest screen; the rest of a longer list is counted. */
const NAMES_BUDGET = 52;

/** How many of the names a row shows: all that fit the budget, at least one. */
function fitting(names: readonly string[]) {
  let count = 1;
  while (count < names.length && names.slice(0, count + 1).join(", ").length <= NAMES_BUDGET) {
    count += 1;
  }
  return count;
}

/**
 * The ad's skills by name: the ones you have quietly, the missing ones strong: those to learn.
 * Without skills of your own there is nothing to hold them against. A name is never cut: a long
 * list wraps, and what two lines cannot hold is counted.
 */
export function SkillLine({ job, mine }: { job: JobRow; mine: ReadonlySet<string> }) {
  const have = job.skills.filter((s) => mine.has(s.slug));
  const missing = job.skills.filter((s) => !mine.has(s.slug));
  const names = (list: JobRow["skills"]) =>
    list.map((s, i) => (
      <Fragment key={s.slug}>
        {i > 0 && ", "}
        {s.name}
        {REQUIREMENT_MARK[s.requirement] && (
          <span className="font-normal text-ink-3">{skillLabel(s).slice(s.name.length)}</span>
        )}
      </Fragment>
    ));
  if (job.skills.length === 0) {
    return <p className="text-sm text-ink-3">No tracked skill named.</p>;
  }
  const groups =
    mine.size === 0
      ? [{ lead: "Asks for", list: job.skills, strong: false }]
      : [
          // The example's skills are nobody's: it matches them, and no one "has" them.
          {
            lead: isExampleStack([...mine]) ? "Matched" : "You have",
            list: have,
            strong: false,
          },
          { lead: "Missing", list: missing, strong: true },
        ].filter((g) => g.list.length > 0);
  return (
    // From `lg` side by side where both fit, else each on lines of its own.
    <p
      data-match
      data-skill-line
      className="min-w-0 text-sm lg:flex lg:flex-wrap lg:gap-x-3"
      data-number-source="skill names"
    >
      {groups.map((g) => {
        const shown = fitting(g.list.map(skillLabel));
        const rest = g.list.slice(shown);
        return (
          <Fragment key={g.lead}>
            {/* A place to break between the two: else a mark and "Missing" are one word. */}{" "}
            <span
              title={`${g.lead} ${g.list.map(skillLabel).join(", ")}`}
              className={`block lg:max-w-full ${
                g.strong ? "font-semibold text-ink" : "text-ink-2"
              }`}
            >
              {/* A space that holds: the leading word is never left alone at the end of a line. */}
              <span className="font-normal text-ink-3">{g.lead}&nbsp;</span>
              {names(g.list.slice(0, shown))}
              {rest.length > 0 && (
                <>
                  <span className="sr-only">, {names(rest)}</span>
                  {/* The space outside the box, the box its own: see the date below. */}{" "}
                  <span aria-hidden="true" className="inline-block whitespace-nowrap">
                    +{rest.length} more
                  </span>
                </>
              )}
            </span>
          </Fragment>
        );
      })}
    </p>
  );
}

export function JobRowItem({
  job,
  openings = [job],
  mine,
  saved,
  copy = false,
  above,
  region,
}: {
  /** The chosen region: its places are named first. */
  region?: Region;
  /** The row's ad: the first of its openings. */
  job: JobRow;
  /** Neighbouring ads that are the same job; the row opens each. */
  openings?: JobRow[];
  mine: ReadonlySet<string>;
  saved: JobRow[];
  /** An ad higher up in the list has the same employer, title and skills. */
  copy?: boolean;
  /** The head of a group, or the 70 % line, that stands above this row. */
  above?: React.ReactNode;
}) {
  const headingId = `job-${job.id}`;
  const several = openings.length > 1;
  const current = useSavedJobs(saved).data;
  // A row with an opening already saved shows that one, so that the mark is not lost.
  const toSave = openings.find((o) => current.some((s) => s.id === o.id)) ?? job;
  const open = (ad: JobRow) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    rememberPlace(job.id, jobPath(ad.id), e.currentTarget.closest("li")!);
  };
  return (
    <li
      data-job={job.id}
      data-openings={openings.length}
      className="border-b border-hairline pb-2 max-sm:bg-surface md:pb-1"
    >
      {above}
      <article aria-labelledby={headingId}>
        {/* From `md`: the ad on the left, its skills on the right, Save after them. */}
        <div className="relative md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem] md:gap-x-6">
          {/* The whole block opens the ad: the title's link is stretched over it. */}
          <div className="group relative min-w-0 pt-2 pb-0.5">
            <h2 className="text-base leading-snug font-bold max-md:pr-24 max-sm:pr-12">
              <Link
                id={headingId}
                href={jobPath(job.id)}
                prefetch={false}
                onClick={open(job)}
                data-number-source="ad title"
                lang={job.language ?? undefined}
                className="break-words decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0"
              >
                {job.title}
              </Link>{" "}
              <LanguageTag language={job.language} />
            </h2>
            <p
              className="text-sm break-words text-ink-3 max-md:pr-24 max-sm:pr-12"
              data-number-source="ad"
            >
              <span className="font-medium text-ink-2">{job.company}</span>
              {!several && !isWithdrawn(job) && (
                <span className="text-ink-2"> · {placeOf(job, region)}</span>
              )}
              {" · "}
              {SOURCE_NAMES[job.source]}
              {!several && job.publishedAt && (
                <>
                  {" · "}
                  {/* A box of its own: WebKit does not wrap before an inline `nowrap` that is over
                      by no more than the space before it, and the line runs out. */}
                  <time dateTime={job.publishedAt} className="inline-block whitespace-nowrap">
                    {formatDate(job.publishedAt)}
                  </time>
                </>
              )}
              {job.closedAt && <span className="font-semibold text-ink"> · Removed ad</span>}
            </p>
            {several && (
              <p className="text-sm max-md:pr-12" data-number-source="ad">
                <strong className="font-semibold">{openings.length} openings:</strong>{" "}
                {openingLabels(openings).map(({ ad, words }, i) => (
                  // Above the row's own link, with a touch target that adds no height.
                  <Link
                    key={ad.id}
                    href={jobPath(ad.id)}
                    prefetch={false}
                    onClick={open(ad)}
                    className="relative z-10 -my-3 mr-3 inline-block py-3 underline underline-offset-4"
                  >
                    <span className="sr-only">Opening {i + 1}: </span>
                    {words}
                  </Link>
                ))}
              </p>
            )}
            {copy && (
              <p className="text-sm font-semibold">
                Same employer, title and skills as an ad above.
              </p>
            )}
          </div>
          <div className="min-w-0 pt-0.5 md:pt-2">
            {/* A withdrawn ad has no skills to show, and "no score" would say something of it. */}
            {!isWithdrawn(job) && (
              <>
                {mine.size > 0 && (
                  <MatchFigure
                    id={job.id}
                    mine={mine}
                    skills={job.skills}
                    bar={<RowBar skills={job.skills} mine={mine} />}
                  />
                )}
                <SkillLine job={job} mine={mine} />
              </>
            )}
          </div>
          <div className="max-md:absolute max-md:top-2 max-md:right-0 max-md:z-10 md:justify-self-end md:pt-0.5">
            <SaveButton key={toSave.id} job={toSave} initial={saved} iconOnPhone />
          </div>
        </div>
      </article>
    </li>
  );
}
