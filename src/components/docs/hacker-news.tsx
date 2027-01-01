/** The part of /methods about the Hacker News history, the view /trends opens on. */
import { RegionLink as Link } from "@/components/region-link";
import { Metric } from "@/components/metric";
import { percent } from "@/components/trends/model";
import { runMetric } from "@/lib/metrics/run";
import { DocSection, Entry, Ledger } from "./layout";

const LINK = "underline underline-offset-4";

const read = async (id: string) => {
  const value = await runMetric(id);
  return value === null ? null : Number(value);
};

export async function HackerNews() {
  const [posts, threads, precision, recall, classes, agreement, sample, other] = await Promise.all([
    read("trend.hn.posts"),
    read("trend.hn.threads"),
    read("quality.hn.precision"),
    read("quality.hn.recall"),
    read("quality.hn.class"),
    read("quality.hn.agreement"),
    read("quality.hn.sample"),
    read("quality.hn.other"),
  ]);
  const share = (id: string, value: number) => <Metric id={id} value={value} format={percent} />;

  return (
    <DocSection
      id="hacker-news"
      title="Hacker News history"
      wide={
        precision !== null &&
        recall !== null && (
          <Ledger testId="hn-accuracy">
            <Entry term="Precision" value={share("quality.hn.precision", precision)}>
              Of the skills the rules found, the share the labels agree with.
            </Entry>
            <Entry term="Recall" value={share("quality.hn.recall", recall)}>
              Of the skills in the labels, the share the rules found.
            </Entry>
            {classes !== null && (
              <Entry term="Must or nice" value={share("quality.hn.class", classes)}>
                Of the skills found rightly, the share marked must-have, nice to have or neither as
                in the labels. The trends do not use this.
              </Entry>
            )}
            {agreement !== null && (
              <Entry term="Labellers agreed" value={share("quality.hn.agreement", agreement)}>
                Both are instances of the same AI model, so their agreement overstates how reliable
                the labels are.
              </Entry>
            )}
            <Entry term="Not job ads" value={<Metric id="quality.hn.other" value={other ?? 0} />}>
              Posts among the <Metric id="quality.hn.sample" value={sample ?? 0} /> that were not
              job ads. They are still counted as posts.
            </Entry>
          </Ledger>
        )
      }
      after={
        <p>
          The accuracy figures are AI-labelled: no person has checked the labels, and the sample is
          small. The sample was drawn at random from all years, and nothing was tuned on it. The
          repository keeps post ids and labels, never text.
        </p>
      }
    >
      <p>
        <Link href="/trends" className={LINK}>
          Trends
        </Link>{" "}
        opens on the monthly “Ask HN: Who is hiring?” threads since{" "}
        <span data-number-source="definition">2016</span>:{" "}
        <Metric id="trend.hn.posts" value={posts ?? 0} /> posts from{" "}
        <Metric id="trend.hn.threads" value={threads ?? 0} /> threads. Hacker News leans towards US
        and startup jobs, and is not a sample of the job market.
      </p>
      <p>
        The threads are read through the official Hacker News API. Only replies to the thread itself
        are read, not the answers under them, and one post counts as one ad. Deleted, dead, flagged
        and empty posts are left out. The first line of a post is read as its title, and the same
        extractor as for job ads reads the rest. Months are pooled into quarters. Only the counts
        are stored: no text, author or link.
      </p>
      <p>Where the counts are known to be wrong:</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          Go and Ruby on Rails are undercounted. In a short list of names that are also ordinary
          words, such as “(Ruby, Go, CoffeeScript)”, neither is accepted.
        </li>
        <li>A company named in the first line of a post can count as a skill.</li>
        <li>Repeated posts are not looked for: the same job posted twice counts twice.</li>
      </ul>
    </DocSection>
  );
}
