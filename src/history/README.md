# src/history

Owner: history executor. Downloads, filters and aggregates the historical Swedish ads into data/trends.

`load.ts` also loads `data/trends/hn.json` (`loadHistory`). The Hacker News history itself is read
by `src/hn`, which keeps post text in memory only (`HN_CACHE` names a folder for a development
cache; keep it under `evidence/` and delete it afterwards).
