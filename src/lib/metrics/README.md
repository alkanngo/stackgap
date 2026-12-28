# src/lib/metrics

Owner: api executor. Registry of the named query behind every number in the UI.

A rendered number carries `data-metric="id"`, `data-value="123"` (exactly what the query returns)
and, for a parameterised metric, `data-metric-params='{"skill":"react"}'`. Get the value with
`runMetric(id, params)`; verify:numbers runs the same SQL itself. Match values are whole percents;
trend shares are fractions, 0 to 1. A saved-jobs count is personal: mark it `data-number-source`.
