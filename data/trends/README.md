# data/trends

Owner: history executor. Committed monthly aggregates only, in the TrendsFile format from src/contract.

`hn.json` holds the quarterly counts of the Hacker News “Who is hiring?” threads (`hnFileSchema`),
written by `npm run hn` from the code in `src/hn`. Its `generated` day says which quarter was not
over when the threads were read. No post text, author or link is kept.
