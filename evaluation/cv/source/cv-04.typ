// Fictional CV, made for testing.
#set document(title: "CV Priya Exampleton", date: none)
#set page(paper: "a4", margin: (x: 18mm, y: 16mm),
  footer: align(center, text(7pt, fill: gray)[Fictional CV, made for testing]))
#set text(font: "Inter", size: 9.5pt, lang: "en")
#set par(leading: 0.62em)
#let accent = rgb("#0f5e4d")
#show heading.where(level: 1): it => block(below: 5pt)[#text(22pt, fill: accent)[#it.body]]
#show heading.where(level: 2): it => block(above: 13pt, below: 7pt, width: 100%,
  stroke: (bottom: 0.8pt + accent), inset: (bottom: 3pt))[#text(11pt, fill: accent)[#it.body]]
#show heading.where(level: 3): it => block(above: 9pt, below: 5pt)[#text(10pt)[#it.body]]

= Priya Exampleton
Data Engineer #h(6pt) | #h(6pt) priya.exampleton\@example.com #h(6pt) | #h(6pt) 07700 900158 \
24 Invented Row, Sampleford #h(6pt) | #h(6pt) github.com/priya-exampleton-demo

== Summary
Data engineer with five years of building pipelines that analysts trust. I like clear data contracts,
tests on data as well as on code, and dashboards that answer the question somebody actually asked.

== Skills
#table(
  columns: (38mm, 1fr),
  stroke: 0.4pt + luma(200),
  inset: 5pt,
  [*Languages*], [Python, SQL, Scala (some), Bash],
  [*Processing*], [Apache Spark (PySpark), dbt, pandas, Apache Kafka],
  [*Orchestration*], [Apache Airflow, Azure Data Factory],
  [*Warehouses and lakes*], [Snowflake, Databricks, Delta Lake, BigQuery, PostgreSQL],
  [*Cloud and delivery*], [Microsoft Azure, Terraform, Docker, GitHub Actions],
  [*Reporting*], [Power BI (incl. DAX), Looker],
  [*Ways of working*], [Dimensional modelling, data governance and GDPR, Agile],
)

== Experience
=== Data Engineer, Quillfeather Analytics Ltd #h(1fr) 2023 – present
- Built the company's lakehouse on Databricks: ingestion from nine source systems, a medallion layout
  and about 200 dbt models with tests and documentation.
- Orchestrate the daily loads with Airflow; failures page one person with a message they can act on.
- Brought the Snowflake bill down by a third by fixing clustering and turning off warehouses that
  nobody remembered creating.
- Work closely with the analytics team on Power BI datasets and agree what "active customer" means,
  repeatedly.

=== Analytics Engineer, Marigold Retail Group (a made-up retailer) #h(1fr) 2021 – 2023
- Replaced a set of Excel macros and emailed CSV files with ETL jobs in Python and a PostgreSQL
  warehouse.
- Streamed point-of-sale events through Kafka so that stock levels were minutes old rather than a day.
- Wrote the first data quality checks and a glossary that people still use.

=== Junior BI Developer, Hollowbrook Housing Association #h(1fr) 2019 – 2021
- Reports in SQL Server Reporting Services and Tableau; cleaned twenty years of address data.

== Education
=== MSc Data Analytics, University of Sampleford #h(1fr) 2018 – 2019
Statistics, database design, machine learning with scikit-learn, and a dissertation on forecasting
demand for emergency repairs.
=== BA Geography, University of Sampleford #h(1fr) 2015 – 2018
Including two modules in GIS.

== Other
Languages: English, Hindi, Gujarati. I row on Sunday mornings, keep bees badly, and help run a
coding club for girls at a local school. References on request.
