# Stackgap

Which skills do developer job ads really ask for, and which one should you learn next?

Give it your CV, or type your skills: Stackgap shows which ads you match and what to learn next.

Stackgap reads live tech job ads from around the world, records which technologies each one asks
for, and shows how your match changes if you learn one more. Choose a region: Worldwide, North
America, Europe (with Sweden), Sweden, Asia-Pacific or Remote. You match an ad when you have 70%
of the skills it asks for: the "70% line". A must-have weighs 2, a nice to have 1, and a skill not marked
either way 1.5. An ad short of the line is "1 skill away" (or 2, or more): that many more skills,
its heaviest missing ones first, would make it match. An ad with fewer than two tracked
technologies gets no score.

A skill to learn is advised only if it brings an ad that names one of your skills. Advice counts
only ads that name four skills or more; ads naming two or three that also cross are counted apart.

"Live" means open and published in the last 45 days before the newest read of the sources (shorter
if more than 8,000 ads would remain). Ads with one company and title in several places are one ad.

The best ads are ordered by whether you match; among matches, ads that name four skills or more
come before those that name two or three; then by the match, the weight of your skills, and newest.

Skills are read from the ad text by rules (extractor version 6) against a list of 462 technologies,
tools and certifications.

Every number in the interface comes from a named query, listed with its SQL on `/methods`.

## Your CV

Choose or drop a PDF (up to 10 MB, the first 30 pages) on the front page, or paste its text. The
skills found are listed with the words that name them; you remove and add before anything counts,
and one Undo takes an import back. **Your CV never leaves your browser:** it is read there, with
pdf.js served from this site, and the file, its name, its text and your contact details are not
sent, logged, stored or put in an address. Only the skills you confirm are kept, like skills you
typed. The front page counts them in the browser; Jobs, Trends and "Share as report" do send skills
to the server, as `/methods` sets out. `e2e/cv-privacy.spec.ts` searches all network traffic and
browser storage for the words of an invented CV.

## Pages

| Path | What it is |
| --- | --- |
| `/` | "See which tech jobs your CV matches, and what to learn next." Import a CV or type your skills, then one dot per ad, smaller the further off: a 70% match line with a tinted match side, the other ads 1, 2, or 3 or more skills away, and the ads the best next skill would move as hollow rings, short of the line until it is added. A tap on a phone opens the ad. Turned on narrow screens; on a phone the three best matches stand under the count. Opens with an example, marked as one |
| `/jobs` | Ads with filters and saved jobs, one bar per ad. Best first: every skill held under one head, then "70% or more" (ads naming only two or three skills follow as "Too few skills to judge"), then the "70% line". A first visit is scored against the example skills, marked as such; with no skills there are no scores and the newest ads come first |
| `/trends` | Two views, never drawn together. First, the share of Hacker News "Who is hiring?" posts per skill, by quarter since 2016. Second (`?data=sweden`), the share of Swedish IT ads per skill since January 2016: the periods with complete texts side by side, or every month, the lost stretches marked "Archive incomplete, not plotted" |
| `/r/[id]` | The front page's picture, frozen, to share: "n of m scored ads" matched, one more skill, best ads by name |
| `/methods` | The match rule drawn on one live ad, then definitions, SQL per number, accuracy, known faults, privacy |
| `/data` | A query with its live reply, then the public API, its limits, sources and licences |

## The example skills

Until you import a CV or add skills of your own, the front page and `/methods` start from React, TypeScript, JavaScript, Next.js, HTML, CSS and
Git: a frontend profile picked beforehand, not for the numbers it gives. It is an example, not a
typical developer, and your own skills give other figures. No figures are quoted here: they follow
the live ads.

## Screenshots

Taken from the running app with real ads, by `node docs/screenshots/capture.mjs`. All ads
worldwide first:

![The front page on a wide screen](docs/screenshots/field-1440-light.png)

![The trends page on a wide screen](docs/screenshots/trends-1440-light.png)

![The front page on a phone, dark](docs/screenshots/field-390-dark.png)

One region, Sweden:

![The front page for Sweden on a wide screen](docs/screenshots/field-sweden-1440-light.png)

Every page at 390 and 1440 pixels, light and dark, is in [docs/screenshots/](docs/screenshots/), the
field, jobs, ad, trends and report pages also for Sweden.

## Set up

You need Node 22 (22.22 or newer) and PostgreSQL 16 with the `pg_trgm` extension.

Create the role and the database that `.env.example` names (as a PostgreSQL superuser; on Linux
the `postgres` user):

    sudo -u postgres psql -c "CREATE ROLE stackgap LOGIN CREATEDB PASSWORD 'stackgap'"
    sudo -u postgres createdb -O stackgap stackgap

Then:

    cp .env.example .env      # or point DATABASE_URL at your own PostgreSQL
    npm ci && npm run db:rebuild

The role in `DATABASE_URL` needs no superuser. It needs `CREATE` on its database, so that the first
migration can run `CREATE EXTENSION pg_trgm`, and the right to create databases (`CREATEDB`) for
`npm test`, the browser tests and a `db:rebuild` into a database that does not exist yet.

`db:rebuild` creates the database if it is missing, migrates it, loads the committed monthly
history, reads the live ads from their sources and checks the result. It is safe to run again.

    npm run dev               # http://localhost:3000

## Commands

| Command | What it does |
| --- | --- |
| `npm run build`, `npm start` | Production build and server |
| `npm run check` | Lint, type check and unit tests (the tests use the database); the output ends with their count |
| `npm run format:check` | Formatting |
| `npm run e2e` | Playwright tests in Chromium and WebKit, against the production build; add `-- --list` to count them |
| `npm run ingest` | Read the live ads again |
| `npm run history -- download` | Fetch the historical ads (several gigabytes); then `aggregate`, `load` |
| `npm run codegen` | Regenerate the typed GraphQL client |
| `npm run verify:data` | Check counts, duplicates and contact details in the database |
| `npm run verify:numbers` | Check each number on each page against its query (running app) |
| `npm run verify:lighthouse` | Lighthouse on each page (running app) |
| `npm run verify:axe` | Accessibility check on each page (running app) |
| `npm run verify:layout` | No overlapping, cut or overflowing text, 320 to 1920 pixels (running app) |
| `npm run eval:sample`, `npm run eval:score` | Draw ads for labelling; score the extractor against the labels |
| `node --import tsx evaluation/cv/score.ts` | Score the reading of CVs against the labels of 12 invented CVs; writes `data/quality/cv-extraction.json` |

The browser tests do not read live ads. They run on a recorded snapshot of 31 December 2026
(`e2e/snapshot/`), with ads from every region and a few made-up ones for edge cases, which exist
only in the tests, in their own database (`E2E_DATABASE_URL`, by default `stackgap_e2e`). Live data
is checked by `npm run verify:data` and by the daily ingest.

Test browsers: `npx playwright install --with-deps chromium webkit`. Deploying:
[DEPLOY.md](DEPLOY.md).

## Architecture

Next.js (App Router) and TypeScript, Tailwind CSS, PostgreSQL with Drizzle, GraphQL Yoga with
Pothos and DataLoader, TanStack Query for server values, Redux Toolkit for your skills and their
undo history. Filters live in the URL.

    src/contract/    types and schemas shared by everything
    src/db/          schema and migrations
    src/lib/         skills list, text-to-skills extractor, match rule, metrics registry
    src/lib/cv/      the text of a CV, read in the browser
    src/ingest/      Platsbanken, Greenhouse, Ashby and Lever readers, the live set, contact scrubber
    src/history/     historical ads to monthly totals (committed in data/trends/)
    src/hn/          Hacker News threads to quarterly counts (committed in data/trends/)
    src/server/      queries used by the API and the pages
    src/graphql/     schema, loaders, limits and typed client
    src/simulator/   your skills, undo and redo
    src/field/       canvas renderer of the field
    src/components/  design system and page components (cv/: import and confirm)
    src/app/         pages and routes
    scripts/         command line entry points
    evaluation/      sampling, labelling guidelines and scoring of the extractor
    evaluation/cv/   12 invented CVs as PDFs, their blind labels and the scorer

The match rule has one implementation (`src/lib/match/`); the SQL used for sorting and for the
listed queries is tested against it. Ad text is processed in memory and discarded: the database
keeps metadata, the skills found and one short quote for each, with contact details removed.

## Data sources

| Source | What is read | Licence |
| --- | --- | --- |
| [Platsbanken](https://gitlab.com/arbetsformedlingen/job-ads/jobsearch-apis/-/blob/main/docs/GettingStartedJobStreamEN.md) (Arbetsförmedlingen), JobStream API | A snapshot of all open ads for the first load, then the new, changed and removed ones, filtered to the Data/IT field. The JobSearch API is asked once a day for the number of ads only, as a check | "Ads are licensed under CC0" |
| [Historical ads](https://data.arbetsformedlingen.se/annonser/historiska/) (Arbetsförmedlingen), files | Swedish Data/IT ads from 2016 to September 2026, stored as monthly totals | None stated on that page |
| [Greenhouse](https://docs.greenhouse.io/job-board.html) Job Board API | Technical roles worldwide, without a key | None stated for the ads |
| [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) job posting API | The same; ads marked as not listed are left out | None stated for the ads |
| [Lever](https://github.com/lever/postings-api) Postings API | The same | None stated for the ads |
| [Hacker News](https://github.com/HackerNews/API) official API | The monthly "Who is hiring?" threads since 2016; only counts per skill and quarter are kept | None stated for the posts |

What their documentation and terms say, as read on 1 January 2027:

- **JobStream:** "The most obvious use case for JobStream is to keep an up to date copy of all the
  currently published ads".
- **Greenhouse:** "Requests may be rate limited for security and traffic reasons."
- **Ashby:** returns "all currently published Job Postings for your organization", and is meant to
  fill an organisation's own careers page.
- **Lever:** "This API is designed to help you create a job site." It warns its customers: "These
  jobs may be scraped by third parties."
- **Hacker News:** the API's documentation says "There is currently no rate limit."
  [Y Combinator's announcement](https://www.ycombinator.com/blog/hacker-news-api/) of 7 October
  2014: "Because there are a lot of apps and projects out there that rely on scraping the site to
  access the data inside it, we decided it would be best to release a proper API".
  [Y Combinator's terms](https://www.ycombinator.com/legal/) restrict automated collection: "you
  will not engage in or use any data mining, robots, scraping or similar data gathering or
  extraction methods." Comments are read a few at a time, and a finished quarter is not read again
  unless the way of counting changes.

Of a job ad the site and its API show the title, company, place, skills, short quotes, dates and a
link to the original, never the full text. An ad taken down at the source leaves the lists and
counts at the next daily ingest; of a company-board ad only the title and company then stay, on its
own page and in the saved list of a visitor who saved it. Pages of company-board ads are `noindex`.
An employer can have its ads removed (see `/data#removal`; the list is `data/exclusions.json`).

Himalayas, Remotive and Arbeitnow are not used, because their terms limit passing ads on or showing
them. Company boards are chosen by us, so a region's figures are not a sample of its job market,
and Hacker News leans towards US and startup jobs. `/data` says more. Check the terms before
reusing anything.

## History

The Hacker News view counts the posts of the monthly threads, one post as one ad, pooled by
quarter (`npm run hn`, committed in `data/trends/hn.json`). `/methods` gives its accuracy, on 40
posts labelled by AI, and its known errors.

The Swedish view is monthly totals from the archive, read with the same extractor. Within a month a
repost counts once: same employer, same skills and at least 90% of its five-word runs. Months that
cannot be trusted are drawn as gaps or marked partial. The archive has removed sentences from the
descriptions for long stretches, so those months undercount skills (see known faults).

## Accuracy

**The labels are AI-made. No person has checked them.** Two instances of the same model labelled a
sample of 60 real ads separately, and a third pass settled their disagreements. Extractor version 6
was scored against the result:

| Figure | Value |
| --- | --- |
| Precision: of the skills found, how many are right | 95.4% |
| Recall: of the skills asked for, how many are found | 95.2% |
| Requirement class (must-have, nice to have or not marked) | 86.5% |
| Agreement between the two labellers (F1) | 95.5% |

Because both labellers are the same model, their agreement overstates how reliable the labels are,
and mistakes they share are counted as correct. One of them entered the labels of two ads under each
other's id, which lowers the agreement figure ([evaluation/labels/](evaluation/labels/README.md)).
The sample contains none of the ads of the two earlier rounds that the extractor was tuned on
([evaluation/development/](evaluation/development/)). The method is in
[evaluation/LABELLING.md](evaluation/LABELLING.md), intervals are on `/methods`.

The sample was drawn on 28 December 2026, before the ads became worldwide: it holds Swedish and
European ads. The figures may not hold for other languages; requirement words are read in English
and Swedish only.

CVs are scored apart, on 12 invented CVs in Swedish and English, labelled by AI before any output
was seen. The figures are on `/methods`. The CVs were written by AI with skill names spelled out as
the skill list knows them, so a real CV will likely score lower
([evaluation/cv/](evaluation/cv/LABELLING.md)). No real person's CV is used.

## Limits

The API takes no key. Outside callers get 60 requests a minute per address, the site's own pages
600, and new reports are limited to 10 an hour. Queries have a depth limit of 8 and a cost limit.
A rate limited request gets HTTP 429 with `Retry-After`. Addresses are only told apart behind a
proxy that sets `x-forwarded-for` (`TRUST_PROXY=1`).

What the figures and checks do not cover:

- Skills named only in a company's description of itself can be counted as asked for, a known kind
  of false positive.
- "Best" ranks by the share of matched weight, with matches that name four skills or more first,
  not by how well an ad fits a person.
- The design was reviewed by AI reviewers in rounds of three, not by people. The last scores were
  8, 7 and 7, against a goal of 8 from each, which was not met. The owner accepted the design.
- All extractor labels were made by AI models, none by people.

## Known faults

- Many ads get no score: they name fewer than two tracked technologies. The current count is on
  `/methods`.
- Merging can count a job twice, or two as one: ads merge on company and title, across places.
- Regions are not samples of their job markets: the boards are chosen by us.
- Some places are unknown. They are never guessed, and such ads count under Worldwide (and Remote).
- Other languages are read less well: requirement words are read in English and Swedish only.
- Some Platsbanken ads are not labelled Data/IT, about 4% of the ads in the field. They
  are kept, except plain sales, marketing and assistant titles.
- Platsbanken's ads do not say whether a job is remote: JobStream leaves that field empty. A Swedish
  ad counts as remote only when its title says so.
- Which board jobs are kept is decided by rules on title and department.
- Older history is classified differently: before 2020 by occupation code, not field label.
- The historical archive has lost sentences from 2020-01 to 2022-07 and from 2023-01 on. Those
  months are marked partial and undercount skills.
- Reuse terms are not fully stated by the sources (see Data sources).
- An employer's internal names can be counted when they match a technology.
- Some bare product names are missed, such as "Oracle" or "Elastic" outside a list.
- Must-haves and nice to haves are read from headings and phrases, and can be wrong.
- Removing contact names is a rule of thumb.
- Some of a company's own text is still counted: a repeated sentence worded like a duty or a
  demand, or a description that stands in only a few of its ads.
- Only listed technologies are seen.
- The accuracy figures are judged by AI, not by people.
- Each named skill is counted by itself: "Java or Kotlin" counts both, and knowing MySQL does not
  count as knowing SQL, nor Redis as knowing NoSQL.
- A denied or wished-for skill can still count from a CV: only common Swedish and English wordings
  are understood ("Java is not my thing" counts Java).
- A CV's skill in other words is missed, such as "enkel inloggning" for single sign-on, and lower-case "go", "rust" and
  "c" in running text.
- A CV in two columns can be read wrongly: lines and headings of the columns can get mixed.
- A scanned CV cannot be read: there is no text recognition.
- Some PDFs lose text when read: unusual character maps, and of a PDF form only the text fields
  are read.
- A very long CV is not read to the end: 30 pages and 200,000 characters, from a file of 10 MB at
  most.
- A name can be read as a skill: an employer named without "at" or "hos" ("Flask Bar"), a place
  ("I grew up in Rust"), or a job ("Summer job: Postman").
- Playwright's WebKit test browser on Linux can crash its network process (heap corruption; a use
  after free in libsoup), and `page.goto` may then say `WebKit encountered an internal error`. On
  `/jobs`: 15 core dumps in 3,300 loads, one failed load. A longer keep-alive, a fresh browser
  every three loads, no prefetch and no web font did not stop it; a site without our code showed
  none in 600 loads. Waiting 1.5 s before leaving a page gave none in 600, too few to prove a cure.
  Safari does not use these libraries. No retry hides it (`retries: 0`); `e2e/pages.ts` gives
  each load in a loop its own context.

## How it was built

Stackgap was built with Claude Code.
