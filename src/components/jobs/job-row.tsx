import Link from "next/link";
import { MatchFigure } from "./match-line";
import { formatDate, jobPath, placeOf, SOURCE_NAMES, type JobRow } from "./model";
import { rememberPlace } from "./place";
import { RowBar } from "./row-bar";
import { SaveButton } from "./save-button";

/** The ad's skills by name: the ones you have quietly, the missing ones strong: those to learn. */
export function SkillLine({ job, mine }: { job: JobRow; mine: ReadonlySet<string> }) {
  const have = job.skills.filter((s) => mine.has(s.slug));
  const missing = job.skills.filter((s) => !mine.has(s.slug));
  const names = (list: JobRow["skills"]) => list.map((s) => s.name).join(", ");
  if (job.skills.length === 0) {
    return <p className="text-sm text-ink-3">No tracked skill named.</p>;
  }
  return (
    <p data-match data-skill-line className="line-clamp-2 text-sm" data-number-source="skill names">
      {have.length > 0 && (
        <span className="mr-3 text-ink-2">
          <span className="text-ink-3">You have </span>
          {names(have)}
        </span>
      )}
      {missing.length > 0 && (
        <span className="font-semibold text-ink">
          <span className="font-normal text-ink-3">Missing </span>
          {names(missing)}
        </span>
      )}
    </p>
  );
}

export function JobRowItem({
  job,
  mine,
  saved,
  copy = false,
  divider,
}: {
  job: JobRow;
  mine: ReadonlySet<string>;
  saved: JobRow[];
  /** An ad higher up in the list has the same employer, title and skills. */
  copy?: boolean;
  /** Stands above this row, where the list crosses the 70 % line. */
  divider?: React.ReactNode;
}) {
  const headingId = `job-${job.id}`;
  return (
    // Below `sm` the row takes the full width: it covers the page's rule and draws its own.
    <li data-job={job.id} className="border-b border-hairline pb-2 max-sm:bg-surface">
      {divider}
      <article aria-labelledby={headingId}>
        <div className="split max-sm:relative max-sm:block">
          {/* The whole block opens the ad: the title's link is stretched over it. */}
          <div className="short-side group relative pt-2 pb-0.5 max-sm:pr-0">
            <h2 className="text-base leading-snug font-bold max-sm:pr-12">
              <Link
                id={headingId}
                href={jobPath(job.id)}
                prefetch={false}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  rememberPlace(job.id, jobPath(job.id), e.currentTarget.closest("li")!);
                }}
                data-number-source="ad title"
                className="break-words decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0"
              >
                {job.title}
              </Link>
            </h2>
            <p className="text-sm text-ink-3 max-sm:pr-12" data-number-source="ad">
              <span className="font-medium text-ink-2">{job.company}</span>
              {placeOf(job) && <span className="text-ink-2"> · {placeOf(job)}</span>}
              {" · "}
              {SOURCE_NAMES[job.source]}
              {job.publishedAt && (
                <>
                  {" · "}
                  <time dateTime={job.publishedAt} className="whitespace-nowrap">
                    {formatDate(job.publishedAt)}
                  </time>
                </>
              )}
              {job.closedAt && <span className="font-semibold text-ink"> · Removed ad</span>}
            </p>
            {copy && (
              <p className="text-sm font-semibold">
                Same employer, title and skills as an ad above.
              </p>
            )}
            <SkillLine job={job} mine={mine} />
            <RowBar skills={job.skills} mine={mine} />
          </div>
          <div className="over-side flex flex-wrap content-start items-start gap-2 pt-2 pb-0.5 max-sm:block max-sm:p-0">
            <MatchFigure id={job.id} mine={mine} skills={job.skills} />
            <div className="ml-auto max-sm:absolute max-sm:top-2 max-sm:right-0 max-sm:z-10">
              <SaveButton job={job} initial={saved} iconOnPhone />
            </div>
          </div>
        </div>
      </article>
    </li>
  );
}
