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
    // From `lg` one line: each half gives way, and says the rest in its title.
    <p
      data-match
      data-skill-line
      className="line-clamp-2 text-sm lg:flex lg:gap-3"
      data-number-source="skill names"
    >
      {have.length > 0 && (
        <span title={`You have ${names(have)}`} className="text-ink-2 max-lg:mr-3 lg:truncate">
          <span className="text-ink-3">You have </span>
          {names(have)}
        </span>
      )}
      {missing.length > 0 && (
        <span title={`Missing ${names(missing)}`} className="font-semibold text-ink lg:truncate">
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
    <li data-job={job.id} className="border-b border-hairline pb-2 max-sm:bg-surface md:pb-1">
      {divider}
      <article aria-labelledby={headingId}>
        {/* From `md`: the words, the score and Save, at the same places in every row. */}
        <div className="relative md:grid md:grid-cols-[minmax(0,36rem)_minmax(16rem,1fr)_6rem] md:gap-x-6">
          {/* The whole block opens the ad: the title's link is stretched over it. */}
          <div className="group relative min-w-0 pt-2 pb-0.5">
            <h2 className="text-base leading-snug font-bold max-md:pr-24 max-sm:pr-12">
              <Link
                id={headingId}
                href={jobPath(job.id)}
                prefetch={false}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  rememberPlace(job.id, jobPath(job.id), e.currentTarget.closest("li")!);
                }}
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
          </div>
          <div className="min-w-0 pt-0.5 md:pt-2">
            <MatchFigure
              id={job.id}
              mine={mine}
              skills={job.skills}
              bar={<RowBar skills={job.skills} mine={mine} />}
            />
          </div>
          <div className="max-md:absolute max-md:top-2 max-md:right-0 max-md:z-10 md:justify-self-end md:pt-0.5">
            <SaveButton job={job} initial={saved} iconOnPhone />
          </div>
        </div>
      </article>
    </li>
  );
}
