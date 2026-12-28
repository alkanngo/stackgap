import Link from "next/link";
import { openedFromList } from "./back-link";
import { MatchLine } from "./match-line";
import { formatDate, jobPath, matchOf, placeOf, SOURCE_NAMES, type JobRow } from "./model";
import { SaveButton } from "./save-button";

/** The ad's skills: the ones you have in ink, the rest quieter and named as missing. */
export function SkillLine({ job, mine }: { job: JobRow; mine: ReadonlySet<string> }) {
  const have = job.skills.filter((s) => mine.has(s.slug));
  const missing = job.skills.filter((s) => !mine.has(s.slug));
  const names = (list: JobRow["skills"]) => list.map((s) => s.name).join(", ");
  if (job.skills.length === 0) {
    return <p className="mt-1 text-sm text-ink-3">No tracked skill named.</p>;
  }
  return (
    <p data-match className="mt-1 line-clamp-2 text-sm" data-number-source="skill names">
      {have.length > 0 && (
        <span className="mr-2 font-semibold">
          <span className="font-normal text-ink-3">You have </span>
          {names(have)}
        </span>
      )}
      {missing.length > 0 && (
        <span className="text-ink-2">
          <span className="text-ink-3">{have.length ? "Also asks " : "Asks for "}</span>
          {names(missing)}
        </span>
      )}
    </p>
  );
}

export function JobRowItem({
  job,
  mine,
  mineList,
  saved,
}: {
  job: JobRow;
  mine: ReadonlySet<string>;
  mineList: readonly string[];
  saved: JobRow[];
}) {
  const match = matchOf(job.skills, mine);
  const headingId = `job-${job.id}`;
  return (
    <li className="border-b border-hairline pb-3 [content-visibility:auto] [contain-intrinsic-size:auto_9rem]">
      <article aria-labelledby={headingId}>
        <div className="split">
          <div className="short-side pt-4 pb-2.5">
            <h2 className="text-base leading-snug font-bold sm:text-lg">
              <Link
                id={headingId}
                href={jobPath(job.id)}
                prefetch={false}
                onClick={openedFromList}
                data-number-source="ad title"
                className="block min-h-11 py-0.5 break-words decoration-2 underline-offset-4 hover:underline"
              >
                {job.title}
              </Link>
            </h2>
            <p className="-mt-2 text-sm text-ink-2" data-number-source="ad">
              <span className="font-medium">{job.company}</span>
              {placeOf(job) && ` · ${placeOf(job)}`}
            </p>
            <SkillLine job={job} mine={mine} />
          </div>
          <div className="over-side flex flex-col items-start justify-between gap-2 pt-4 pb-2.5">
            <p className="text-xs text-ink-3 sm:text-sm">
              {job.publishedAt && (
                <time dateTime={job.publishedAt} className="block">
                  {formatDate(job.publishedAt)}
                </time>
              )}
              <span className="block">{SOURCE_NAMES[job.source]}</span>
              {job.closedAt && <span className="block font-semibold text-ink">Removed ad</span>}
            </p>
            <SaveButton job={job} initial={saved} />
          </div>
        </div>
        <MatchLine id={job.id} mine={mineList} percent={match.percent} over={match.over} />
      </article>
    </li>
  );
}
