# Labelling guidelines

You read 60 real job ads and record which technologies each one asks for. Work alone: do not
look at other labellers' files, at program code, at a database or at anything else that says what
someone else found. Your judgement from the ad text is the whole point.

## Input

The folder `evidence/eval/` (you may be given another path to it) holds one JSON file per ad,
`01.json` to `60.json`, with `id`, `source`, `title`, `company` and `text` (Swedish or English;
contact details and contact persons have been removed), and `index.json` listing them. Label
every ad, from the title and the text together. Open nothing else under `evidence/`. Do not look
the ad up and do not use knowledge about the company beyond what the ad says.

## What counts as asked for

Mark a skill when the ad presents it as something the person in this role needs, would benefit
from having, or will work with in the role.

Mark:

- requirements and merits ("you know React", "meriterande med Docker");
- tasks and the team's stack when the person will work with it ("you will build services in Go",
  "vår stack är .NET och Azure");
- each technology in a list of alternatives ("Java or Kotlin": mark both);
- a skill written in another form or language: abbreviations, Swedish words and compounds
  ("maskininlärning", "Javautvecklare", "K8s", "Postgres").

Do not mark:

- employer boilerplate: what the company sells, its history, its customers, benefits, or its own
  product when the ad does not say the role works with or needs that technology;
- technologies the ad says are not needed or are being left behind without the person touching
  them;
- an everyday word that only looks like a technology ("go the extra mile", "react quickly",
  "excel at", "the rest of the team", "spring 2027", "R&D");
- a skill you infer but the ad does not name. "Frontend experience" is not React. "Cloud" is not
  AWS. Do not add a parent for a child: naming `aws-lambda` does not by itself mean you add
  `aws`, unless the ad also names AWS (the words "AWS Lambda" name both).

Use the most specific slug the text names. `azure-devops` is not `azure` unless Azure itself is
also named ("Azure DevOps" alone is only `azure-devops`). `github`, `gitlab` and `git` are
separate. `sql` is the language: a product name such as "SQL Server", "MySQL" or "NoSQL" alone is
not `sql`. Technologies that are not in the list below are ignored.

## Requirement class

Give each marked skill exactly one class:

- `required`: the ad says it is needed: it stands under a requirements heading ("Requirements",
  "Must have", "Krav", "Du har", "Vi söker dig som") or the wording demands it ("must",
  "required", "you have solid experience of", "krävs").
- `preferred`: the ad says it helps but is not needed: "nice to have", "bonus", "a plus",
  "preferably", "meriterande", "gärna".
- `unknown`: the ad names it without saying either, for example in a description of the tasks or
  the stack.

When a skill appears more than once, take the strongest class: `required` over `preferred` over
`unknown`.

## Output

One JSON file, `evaluation/labels/a.json` or `evaluation/labels/b.json`, as you were told:

```json
{
  "labeller": "a",
  "ads": {
    "<ad id>": [{ "slug": "typescript", "requirement": "required" }],
    "<ad id with no skills>": []
  }
}
```

Every ad id from the input must be present, also with an empty list. List each slug once per ad.
Never copy ad text into the file.

## Adjudication

The adjudicator gets the list of disagreements (`tsx evaluation/score.ts --disagreements`), reads
the ad again and writes `evaluation/labels/adjudication.json` with a decision for every listed
item: the class, or `null` when the ad does not ask for the skill.

```json
{ "ads": { "<ad id>": { "go": null, "react": "required" } } }
```

## Skills (slug: name)

### languages

`javascript`: JavaScript, `typescript`: TypeScript, `python`: Python, `java`: Java, `c-sharp`: C#, `cpp`: C++, `c`: C, `go`: Go, `rust`: Rust, `kotlin`: Kotlin, `swift`: Swift, `ruby`: Ruby, `php`: PHP, `scala`: Scala, `r`: R, `dart`: Dart, `elixir`: Elixir, `erlang`: Erlang, `clojure`: Clojure, `haskell`: Haskell, `fsharp`: F#, `objective-c`: Objective-C, `perl`: Perl, `lua`: Lua, `julia`: Julia, `matlab`: MATLAB, `groovy`: Groovy, `bash`: Bash, `powershell`: PowerShell, `sql`: SQL, `solidity`: Solidity, `cobol`: COBOL, `vba`: VBA, `abap`: ABAP

### frontend

`react`: React, `nextjs`: Next.js, `vue`: Vue.js, `nuxt`: Nuxt, `angular`: Angular, `svelte`: Svelte, `solidjs`: SolidJS, `astro`: Astro, `remix`: Remix, `htmx`: htmx, `jquery`: jQuery, `html`: HTML, `css`: CSS, `sass`: Sass, `tailwind-css`: Tailwind CSS, `bootstrap`: Bootstrap, `material-ui`: Material UI, `redux`: Redux, `tanstack-query`: TanStack Query, `webpack`: webpack, `vite`: Vite, `storybook`: Storybook, `web-components`: Web Components, `webassembly`: WebAssembly, `threejs`: Three.js, `d3`: D3.js

### backend

`nodejs`: Node.js, `express`: Express, `nestjs`: NestJS, `fastify`: Fastify, `deno`: Deno, `django`: Django, `flask`: Flask, `fastapi`: FastAPI, `spring`: Spring, `quarkus`: Quarkus, `micronaut`: Micronaut, `hibernate`: Hibernate, `dotnet`: .NET, `aspnet`: ASP.NET, `entity-framework`: Entity Framework, `rails`: Ruby on Rails, `laravel`: Laravel, `symfony`: Symfony, `phoenix`: Phoenix, `graphql`: GraphQL, `rest-api`: REST APIs, `grpc`: gRPC, `websockets`: WebSockets, `openapi`: OpenAPI, `microservices`: Microservices, `wordpress`: WordPress, `drupal`: Drupal

### data

`spark`: Apache Spark, `kafka`: Apache Kafka, `airflow`: Apache Airflow, `dbt`: dbt, `hadoop`: Hadoop, `flink`: Apache Flink, `beam`: Apache Beam, `databricks`: Databricks, `snowflake`: Snowflake, `bigquery`: BigQuery, `redshift`: Amazon Redshift, `azure-data-factory`: Azure Data Factory, `azure-synapse`: Azure Synapse, `microsoft-fabric`: Microsoft Fabric, `pandas`: pandas, `numpy`: NumPy, `power-bi`: Power BI, `tableau`: Tableau, `qlik`: Qlik, `looker`: Looker, `etl`: ETL, `data-warehousing`: Data warehousing, `data-modeling`: Data modeling, `rabbitmq`: RabbitMQ, `nats`: NATS, `pulsar`: Apache Pulsar, `trino`: Trino

### databases

`postgresql`: PostgreSQL, `mysql`: MySQL, `mariadb`: MariaDB, `sql-server`: SQL Server, `oracle-database`: Oracle Database, `sqlite`: SQLite, `mongodb`: MongoDB, `redis`: Redis, `elasticsearch`: Elasticsearch, `opensearch`: OpenSearch, `cassandra`: Apache Cassandra, `dynamodb`: DynamoDB, `cosmos-db`: Azure Cosmos DB, `firestore`: Firestore, `neo4j`: Neo4j, `clickhouse`: ClickHouse, `influxdb`: InfluxDB, `cockroachdb`: CockroachDB, `couchbase`: Couchbase, `supabase`: Supabase, `db2`: IBM Db2, `sap-hana`: SAP HANA

### cloud

`aws`: AWS, `azure`: Microsoft Azure, `gcp`: Google Cloud, `aws-lambda`: AWS Lambda, `amazon-ecs`: Amazon ECS, `amazon-eks`: Amazon EKS, `amazon-s3`: Amazon S3, `azure-functions`: Azure Functions, `azure-aks`: Azure Kubernetes Service, `cloud-run`: Cloud Run, `firebase`: Firebase, `cloudflare`: Cloudflare, `vercel`: Vercel, `heroku`: Heroku, `openstack`: OpenStack, `serverless`: Serverless, `openshift`: OpenShift, `vmware`: VMware

### devops

`docker`: Docker, `kubernetes`: Kubernetes, `helm`: Helm, `terraform`: Terraform, `pulumi`: Pulumi, `cloudformation`: AWS CloudFormation, `bicep`: Bicep, `ansible`: Ansible, `puppet`: Puppet, `chef`: Chef, `jenkins`: Jenkins, `github-actions`: GitHub Actions, `gitlab-ci`: GitLab CI, `azure-devops`: Azure DevOps, `argo-cd`: Argo CD, `ci-cd`: CI/CD, `prometheus`: Prometheus, `grafana`: Grafana, `datadog`: Datadog, `splunk`: Splunk, `new-relic`: New Relic, `opentelemetry`: OpenTelemetry, `elk-stack`: ELK Stack, `nginx`: NGINX, `linux`: Linux, `windows-server`: Windows Server, `istio`: Istio

### mobile

`android`: Android, `ios`: iOS, `react-native`: React Native, `flutter`: Flutter, `swiftui`: SwiftUI, `jetpack-compose`: Jetpack Compose, `xamarin`: Xamarin, `dotnet-maui`: .NET MAUI, `ionic`: Ionic, `expo`: Expo, `kotlin-multiplatform`: Kotlin Multiplatform

### testing

`jest`: Jest, `vitest`: Vitest, `mocha`: Mocha, `cypress`: Cypress, `playwright`: Playwright, `selenium`: Selenium, `appium`: Appium, `junit`: JUnit, `testng`: TestNG, `pytest`: pytest, `nunit`: NUnit, `xunit`: xUnit, `testing-library`: Testing Library, `cucumber`: Cucumber, `robot-framework`: Robot Framework, `postman`: Postman, `k6`: k6, `jmeter`: JMeter, `test-automation`: Test automation, `tdd`: Test-driven development

### ai-ml

`machine-learning`: Machine learning, `deep-learning`: Deep learning, `llm`: Large language models, `rag`: Retrieval-augmented generation, `prompt-engineering`: Prompt engineering, `nlp`: Natural language processing, `computer-vision`: Computer vision, `pytorch`: PyTorch, `tensorflow`: TensorFlow, `keras`: Keras, `scikit-learn`: scikit-learn, `xgboost`: XGBoost, `hugging-face`: Hugging Face, `langchain`: LangChain, `llamaindex`: LlamaIndex, `openai-api`: OpenAI API, `mlflow`: MLflow, `kubeflow`: Kubeflow, `sagemaker`: Amazon SageMaker, `vertex-ai`: Vertex AI, `azure-machine-learning`: Azure Machine Learning, `opencv`: OpenCV, `cuda`: CUDA, `mlops`: MLOps

### security

`oauth`: OAuth, `openid-connect`: OpenID Connect, `saml`: SAML, `iam`: Identity and access management, `active-directory`: Active Directory, `entra-id`: Microsoft Entra ID, `keycloak`: Keycloak, `okta`: Okta, `owasp`: OWASP, `penetration-testing`: Penetration testing, `siem`: SIEM, `microsoft-sentinel`: Microsoft Sentinel, `devsecops`: DevSecOps, `zero-trust`: Zero Trust, `pki`: PKI, `vault`: HashiCorp Vault, `iso-27001`: ISO 27001, `network-security`: Network security, `cryptography`: Cryptography

### tools

`git`: Git, `github`: GitHub, `gitlab`: GitLab, `bitbucket`: Bitbucket, `jira`: Jira, `confluence`: Confluence, `figma`: Figma, `scrum`: Scrum, `kanban`: Kanban, `agile`: Agile, `maven`: Maven, `gradle`: Gradle, `cmake`: CMake, `npm`: npm, `sap`: SAP, `salesforce`: Salesforce, `servicenow`: ServiceNow, `dynamics-365`: Dynamics 365, `sharepoint`: SharePoint, `power-platform`: Power Platform, `unity`: Unity, `unreal-engine`: Unreal Engine
