import Link from "next/link";
import { Fragment } from "react";
import { MatchFigure } from "./match-line";
import {
  countryName,
  formatDate,
  jobPath,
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

/**
 * The ad's skills by name: the ones you have quietly, the missing ones strong: those to learn.
 * Without skills of your own there is nothing to hold them against.
 */
export function SkillLine({
  job,
  mine,
  every = false,
}: {
  job: JobRow;
  mine: ReadonlySet<string>;
  /** The list's head already says these are all yours: the leading words are only read out. */
  every?: boolean;
}) {
  const have = job.skills.filter((s) => mine.has(s.slug));
  const missing = job.skills.filter((s) => !mine.has(s.slug));
  const names = (list: JobRow["skills"]) =>
    list.map((s, i) => (
      <Fragment key={s.slug}>
        {i > 0 && ", "}
        {s.name}
        {/* With every skill held, nothing weighs against anything. */}
        {!every && REQUIREMENT_MARK[s.requirement] && (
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
          { lead: "You have", list: have, strong: false },
          { lead: "Missing", list: missing, strong: true },
        ].filter((g) => g.list.length > 0);
  return (
    // From `lg` side by side where both fit, else a line each; the leading words are never cut.
    <p
      data-match
      data-skill-line
      className="line-clamp-2 min-w-0 text-sm lg:flex lg:flex-wrap lg:gap-x-3"
      data-number-source="skill names"
    >
      {groups.map((g) => (
        <Fragment key={g.lead}>
          {/* A place to break between the two: else a mark and "Missing" are one word. */}{" "}
          <span
            title={`${g.lead} ${g.list.map((s) => (every ? s.name : skillLabel(s))).join(", ")}`}
            className={`max-lg:mr-2 lg:max-w-full lg:truncate ${
              g.strong ? "font-semibold text-ink" : "text-ink-2"
            }`}
          >
            {/* A space that holds: the leading word is never left alone at the end of a line. */}
            <span className={every ? "sr-only" : "font-normal text-ink-3"}>{g.lead}&nbsp;</span>
            {names(g.list)}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

/** Where and when one of several openings is. */
function openingWords(job: JobRow): string {
  const where = job.city ?? (job.country ? countryName(job.country) : SOURCE_NAMES[job.source]);
  return job.publishedAt ? `${where}, ${formatDate(job.publishedAt)}` : where;
}

export function JobRowItem({
  job,
  openings = [job],
  mine,
  saved,
  copy = false,
  above,
  every = false,
}: {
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
  /** You have every skill this ad names, and the group's head says so: no share, no bar. */
  every?: boolean;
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
                // One line from `lg`, so that no ad can make its row tall: the whole of it on hover.
                title={job.title}
                className="break-words decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0 lg:block lg:truncate"
              >
                {job.title}
              </Link>
            </h2>
            <p
              className="text-sm text-ink-3 max-md:pr-24 max-sm:pr-12 lg:truncate"
              data-number-source="ad"
            >
              <span className="font-medium text-ink-2">{job.company}</span>
              {!several && placeOf(job) && <span className="text-ink-2"> · {placeOf(job)}</span>}
              {" · "}
              {SOURCE_NAMES[job.source]}
              {!several && job.publishedAt && (
                <>
                  {" · "}
                  <time dateTime={job.publishedAt} className="whitespace-nowrap">
                    {formatDate(job.publishedAt)}
                  </time>
                </>
              )}
              {job.closedAt && <span className="font-semibold text-ink"> · Removed ad</span>}
            </p>
            {several && (
              <p className="text-sm max-md:pr-12" data-number-source="ad">
                <strong className="font-semibold">{openings.length} openings:</strong>{" "}
                {openings.map((ad, i) => (
                  // Above the row's own link, with a touch target that adds no height.
                  <Link
                    key={ad.id}
                    href={jobPath(ad.id)}
                    prefetch={false}
                    onClick={open(ad)}
                    className="relative z-10 -my-3 mr-3 inline-block py-3 underline underline-offset-4"
                  >
                    <span className="sr-only">Opening {i + 1}: </span>
                    {openingWords(ad)}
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
          <div
            className={`min-w-0 pt-0.5 md:pt-2 ${every ? "flex flex-wrap items-baseline gap-x-3" : ""}`}
          >
            {mine.size > 0 && (
              <MatchFigure
                id={job.id}
                mine={mine}
                skills={job.skills}
                every={every}
                bar={<RowBar skills={job.skills} mine={mine} />}
              />
            )}
            <SkillLine job={job} mine={mine} every={every} />
          </div>
          <div className="max-md:absolute max-md:top-2 max-md:right-0 max-md:z-10 md:justify-self-end md:pt-0.5">
            <SaveButton key={toSave.id} job={toSave} initial={saved} iconOnPhone />
          </div>
        </div>
      </article>
    </li>
  );
}
