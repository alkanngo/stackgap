# src/lib/extract

Owner: extract executor. Text to skills: aliases and matching rules; exports extract and EXTRACTOR_VERSION.

## CV mode (`cv.ts`)

A CV is a person's text about themselves, read in their own browser (`src/lib/cv`). Same tokeniser,
aliases, `RULES` and `judge`. Every hit is shown with its line and can be removed, so a missed
skill weighs more than a rare wrong one. Ads read as before: CV mode only passes `judge` another
reading of list gaps and of what follows a mention, and `EXTRACTOR_VERSION` did not change.

Test names are the `describe` blocks of `cv.test.ts`.

| Rule | In ads | In a CV | Why | Test |
| --- | --- | --- | --- | --- |
| `ownProducts(company)` | vendor's products are boilerplate | off | there is no employer whose ad this is; see employers below | employer's own products |
| `isNoise` FACTS (screening, stars, alongside, founded, funding) | dropped | off | each of these is the writer's own work | company facts, blurbs and departments |
| `isNoise` BLURB, employer as subject, STACK override | dropped | off | "used by millions" describes what the writer built | company facts, blurbs and departments |
| `DEPARTMENTS` | dropped | off | a CV does not list the teams it hires for | company facts, blurbs and departments |
| `SELF_HEADING`, self section | employer talking | off | "About me", "Om mig" are the writer | the employer's self section |
| `isContactSentence` | sentence dropped | off; `findContacts` cuts the details from the shown line | a CV's first line holds name, address and role | contact sentences |
| `redactContacts` on the line | on snippets | adapted: month and year ranges stay | "05.2019 - 08.2021" has a phone number's shape | contact sentences |
| `removeSignOffs` | cuts signed names | off | could cut the rest of a CV | sign-off names |
| `OTHER_COMPANIES` | dropped | off | the writer's customers, the writer's work | customer lists |
| `'s`, `Labs`, `Inc`, `AB`, `At`, `Join` | employer, not product | adapted: legal form for any skill; `'s`, at/hos/@, "på" after a role, name beside a role or year only for names companies have, never in a skills list | "Oracle AB 2015-2018" is a job, "Oracle" in a list is a skill | employers named like a skill |
| `inUrl` | http and www | widened: e-mail, hosts without scheme, handles, "GitHub: kimex"; `asp.net`, `node.js` stay skills | a CV's head is full of links | links and addresses |
| requirement classes, headings of `sections.ts` | must-have, nice to have | off; CV headings instead | a CV asks for nothing | requirement classes |
| `LIST_GAP` | separators and "and" | adapted: also `;`, levels, years, rating dots | "Python (5 years), Go (2 years)" | list gaps |
| title as first line | yes | off | no title | what is returned |
| sentence splitting | per sentence | off: the line is the unit | it is the line that is shown | what is returned |
| list collapsed into a paragraph (`.- `) | split | off | a CV's lines are real | what is returned |
| wrapped lines | never join words | adapted: a phrase may span a line of four words or more, or with a comma; multiword forms without a rule only | "machine / learning", but "AWS" / "Lambda" | lines that wrap |
| `RULES`, all of them | context decides | adapted: in a skills section an item of its own counts (but for the vetoes) | "C", "R", "Go" one per line | bare words in a skills list |
| every mention | | under a heading for interests or hobbies, or references, none counts | a hobby named like a tool is common; the visitor adds what is real | interests and references, headings after the hobbies |
| `RULES`, all of them | | adapted: none counts beside a driving licence | "körkort B, C" | interests and references |
| denial | an ad's "no experience needed" is a requirement class | added: "no/never/ingen erfarenhet av X", "X: none", "would like to learn X" are dropped | a denied skill must not be offered as held | denied skills and wishes |
| employer's name, address | | added: "hos/at X Capitalised" is an employer; a street, post code or "Address:" line gives nothing | "at Java Kaffe" | employers' names and addresses |
| `react`, `excel` | verb unless in a list | adapted: capital "React", "Excel" unless the verb's own words follow | "moved to React", "reports in Excel with" | ad rules with an employer's phrasing |
| `c` | needs C family or "programming" | adapted: also "in C", never beside a driving licence | "firmware in C" | ad rules with an employer's phrasing |
| `express`, `nodejs` | in a JS list | adapted: also the capitalised word in a CV that names JavaScript or TypeScript; not "American Express" | a job bullet is no list | ad rules with an employer's phrasing, ad rules kept |
| `go`, `oracle-database` | in a list or phrase | adapted: also beside another language or database on the line, and "in Go with" beside another skill | "from Java to Go" | ad rules with an employer's phrasing, employers |
| `gdpr` | dropped near recruitment, application, privacy | adapted: dropped only by consent wording on the line or those before it | GDPR work is a skill, the consent line is not | ad rules with an employer's phrasing |
| `spring`, `mcp`, `dbt` | season, certification, therapy | keep, and veto the skills-list override | | ad rules kept |
| `swift`, `can-bus`, `lin-bus`, `microsoft-office` (word, outlook), `microsoft-teams`, `microsoft-exchange`, `rust`, `ruby`, `rails`, `dart`, `elixir`, `julia`, `lua`, `groovy`, `solidity`, `r` | as in `rules.ts` | keep (plus the skills-list rows above) | the same words are ordinary language in a CV | ad rules kept, bare words |
| `elasticsearch`, `sap`, `sap-hana`, `chef`, `puppet`, `jenkins`, `maven`, `vault`, `beam`, `flink`, `cassandra`, `spark`, `microsoft-fabric`, `azure-data-factory`, `azure-synapse`, `microsoft-sentinel`, `entra-id`, `aws-lambda`, `amazon-ecs`, `amazon-eks`, `amazon-s3`, `azure-aks`, `azure-devops`, `kotlin-multiplatform`, `dotnet-maui`, `cloud-run` | as in `rules.ts` | keep (`inAd` means anywhere in the CV) | product names that are also words or surnames | lines that wrap, bare words |
| `remix`, `astro`, `expo`, `phoenix`, `d3`, `material-ui`, `bootstrap`, `unity`, `rest-api`, `rag`, `machine-learning` (ml), `apache-http-server`, `windows-autopilot`, `dora-regulation`, `pam`, `mes`, `doors`, `cad`, `mdm`, `arm`, `spi`, `claude`, `cursor`, `jax`, `embedded-systems`, `macos`, `ai-agents` | as in `rules.ts` | keep (plus the skills-list rows above) | nothing in them assumes an employer | bare words |
| `LIST_GAP` walk | any length | bounded to 40 neighbours and four rounds; the first 200 mentions of a skill are read, of the first 200,000 characters | a pasted page must not stall | any paste is read in good time |
| `COMBINED`, Swedish compounds, case-sensitive forms | | keep | | `extract.test.ts` |
