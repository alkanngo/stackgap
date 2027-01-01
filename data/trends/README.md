# data/trends

Owner: history executor. Committed monthly aggregates only, in the TrendsFile format from src/contract.

`hn.json` holds the quarterly counts of the Hacker News “Who is hiring?” threads (`hnFileSchema`),
written by `npm run hn` from the code in `src/hn`. Its `generated` day says which quarter was not
over when the threads were read. No post text, author or link is kept.

The threads are read through the official Hacker News API
([docs](https://github.com/HackerNews/API), `https://hacker-news.firebaseio.com/v0`): the
`submitted` list of `whoishiring`, each thread item, then each top-level comment (`kids`), at most
four requests at a time. A post is a top-level comment that is not deleted, dead, flagged or empty.

- `npm run hn` reads only the current quarter and quarters the file lacks. A quarter that was over
  when the file was written, by the same extractor version, is taken from the file, and its threads
  and comments are not asked for. Just after a quarter ends, one older item may be read to see
  where the new quarter starts.
- `npm run hn -- --all` reads every thread anew. Nothing else does: with a new extractor version,
  whose counts cannot stand beside the old ones, a plain run stops and says that `--all` is needed.
- `HN_CACHE=evidence/hn-cache` keeps the items on disk (gitignored), without authors, so that a
  run does not ask for them again. Delete the folder to ask again.

## Old and new reading, compared (2027-01-01)

Until 2026-12-31 the threads were read from another copy of Hacker News, a search index. The file
was read anew from the official API with the same extractor (v6): 82,489 requests, four at a time,
in 10 minutes.

|                          | old (read 2026-12-31) | new (read 2027-01-01) |
| ------------------------ | --------------------- | --------------------- |
| Quarters                 | 44                    | 44                    |
| Threads                  | 132                   | 132                   |
| Posts                    | 75,935                | 75,931                |
| Quarters that differ     |                       | 3                     |

The new read saw 81,933 top-level comments: 75,931 posts, 4,475 deleted, 1,511 dead, 16 that say
only "[flagged]" or "[Deleted]", and none that came back `null`. In the other 41 quarters the posts
and every skill count are the same.

Posts by quarter, old / new:

| Year | Q1 | Q2 | Q3 | Q4 |
| ---- | -- | -- | -- | -- |
| 2016 | 1,684 / 1,684 | 2,029 / 2,029 | 2,063 / 2,063 | 2,254 / 2,254 |
| 2017 | 2,339 / 2,339 | 2,270 / 2,270 | 2,257 / 2,257 | 2,560 / 2,560 |
| 2018 | 2,315 / 2,315 | 2,569 / 2,569 | 2,291 / 2,291 | 2,510 / 2,510 |
| 2019 | 2,204 / 2,202 (-2) | 2,214 / 2,214 | 2,090 / 2,090 | 1,925 / 1,925 |
| 2020 | 1,796 / 1,796 | 1,460 / 1,460 | 1,775 / 1,775 | 2,085 / 2,085 |
| 2021 | 2,543 / 2,543 | 2,684 / 2,684 | 2,605 / 2,605 | 2,450 / 2,450 |
| 2022 | 2,243 / 2,243 | 2,219 / 2,219 | 1,655 / 1,655 | 1,460 / 1,460 |
| 2023 | 1,201 / 1,201 | 1,020 / 1,020 | 940 / 940 | 991 / 991 |
| 2024 | 915 / 914 (-1) | 1,019 / 1,019 | 1,000 / 1,000 | 974 / 974 |
| 2025 | 1,021 / 1,021 | 956 / 956 | 929 / 929 | 1,098 / 1,098 |
| 2026 | 971 / 971 | 943 / 943 | 706 / 706 | 702 / 701 (-1) |

The old read kept no post ids, so a difference can only be traced through the official items.

- **2019-Q1, 2 posts fewer** (GDPR 1 fewer, nothing else). Cause: Hacker News has since replaced
  the text of two posts of 1 March 2019, items 19282922 and 19283489, with "[flagged]", and the
  old copy still had the text. They are the only two of that kind in the quarter, both are by one
  account, and the post that account made later in the year (item 20567600) gives exactly GDPR and
  no other skill.
- **2024-Q1, 1 post fewer** (AWS, Azure, Google Cloud, JavaScript and TypeScript 1 fewer each).
- **2026-Q4, 1 post fewer** (JavaScript, PostgreSQL, Python and SQL 1 fewer each).

What follows for these two: a top-level comment leaves the count only if it is now skipped
(deleted, dead, empty or flagged, `null`) or is no longer among the thread's `kids`. Neither
quarter has an empty, flagged or `null` one. So the missing post is either one of the 97 (2024-Q1:
33 dead, 64 deleted) or 236 (2026-Q4: 85 dead, 151 deleted) comments that the official API marks
dead or deleted, and that the old copy still returned with text, or it has left the thread. The
second cannot be checked: the API shows `kids` and `descendants` only as they are now, and the old
read kept no ids or `descendants` to compare with. Which comment it is cannot be known
from the official API. Tried on 1 January 2027: it gives no text for any of the 333. Replies under
them do not settle it: one, by an applicant under item 49928727 (October 2026), lists JavaScript,
PostgreSQL and Python among the applicant's own skills, which is a hint and no more. Among the
latest 150 items of each account behind the 118 dead ones, no post has the same set of skills; a
deleted comment has no account. The 2026-Q4 one is in the December
thread: a log of 31 December 2026, 12:30 UTC, has 224 posts there in the old copy, and the official
API gives 223. So it is one of that thread's 95 removed comments (39 dead, 56 deleted), or has left
the thread. 45 of the 95 could be tied to an account through the accounts' own lists of items; no
other post of those accounts in the quarter has the same skills. **So the cause of these two is narrowed down, not
proven.**

In size this is 4 of 75,935 posts (0.005 %). The new source changes no figure that /trends leads
with: old and new counts, read on the same day, give the same headline, sentence under it and
largest rises and falls, as shown. What did change them is the date: Q4 2026 is now over, so the
recent period is 2026 instead of Q4 2025 to Q3 2026 (TypeScript 23.4 % before, 23.2 % now; still
13-fold).

**Q4 2026**, the quarter that was running at the old read: 702 posts before, 701 now, 3 threads
both times. It was over at the new read, so it is no longer marked "not over".

**January 2027:** there was no new thread at the new read (2027-01-01, about 01:30 UTC), so the file
has no 2027 quarter yet.
