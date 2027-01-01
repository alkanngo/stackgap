/**
 * Brings data/trends/hn.json up to date. A quarter that was over when the file was written, by
 * the same extractor, is taken from the file: its threads and comments are not asked for. Only
 * the current quarter and quarters the file lacks are read. Counts of two extractor versions cannot
 * stand in one file, and the texts are not kept, so a new version needs everything read anew: that
 * is done only when asked for (`--all`), never by itself.
 */
import { EXTRACTOR_VERSION } from "../lib/extract";
import { aggregateThreads, HN_PATH, monthsWithoutThread, readPrevious, writeHn } from "./aggregate";
import { downloadThreads, type DownloadOptions } from "./download";
import { isUnfinished, quarterOfMonth } from "./quarters";
import type { HnFile } from "../contract";

export type RefreshOptions = Omit<DownloadOptions, "have"> & { all?: boolean; path?: string };

export async function refreshHn(options: RefreshOptions = {}): Promise<HnFile> {
  const { all = false, path = HN_PATH, log = () => {} } = options;
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const current = quarterOfMonth(today.slice(0, 7));
  const previous = readPrevious(path);
  const sameExtractor = previous?.extractorVersion === EXTRACTOR_VERSION;
  if (previous && !sameExtractor && !all) {
    throw new Error(
      `the file was made by extractor v${previous.extractorVersion}, this is v${EXTRACTOR_VERSION}: ` +
        "nothing is read. `npm run hn -- --all` reads every thread anew",
    );
  }
  const kept =
    !all && previous
      ? previous.quarters.filter(
          ({ quarter }) => quarter < current && !isUnfinished(quarter, previous.generated),
        )
      : [];
  if (all) log("reading every thread anew, as asked (--all)");
  log(`${kept.length} quarters are over and taken from ${path}`);

  const have = new Set(kept.map((q) => q.quarter));
  const threads = await downloadThreads({ ...options, today, have, log });
  const fresh = aggregateThreads(threads);
  const file: HnFile = {
    ...fresh,
    quarters: [...kept, ...fresh.quarters].sort((a, b) => a.quarter.localeCompare(b.quarter)),
  };
  // A thread that was there before and is not now is a fault, not a smaller number.
  const lost = (previous?.quarters ?? []).filter(
    (old) => (file.quarters.find((q) => q.quarter === old.quarter)?.threads ?? 0) < old.threads,
  );
  if (lost.length) {
    throw new Error(`fewer threads than before in ${lost.map((q) => q.quarter).join(", ")}`);
  }
  if (!kept.length) {
    const missing = monthsWithoutThread(threads.map((t) => t.month));
    log(`months without a thread: ${missing.join(", ") || "none"}`);
  }
  writeHn(file, today, path);
  return file;
}
