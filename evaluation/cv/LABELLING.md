# Labelling the CVs

You read 12 invented CVs and record which technologies each one says its person has. Work alone: do
not look at another labeller's file, at program code, at the CV sources in `evaluation/cv/source/`,
at anything under `data/`, or at anything else that says what someone else found. The two labellers
decide independently. Your judgement from the CV itself is the whole point.

## Input

- `evidence/cv-pages/cv-NN-pP.png`: every page of every CV, as a picture (CV NN, page P).
- `evidence/cv-text/cv-NN.txt`: the text of the same PDF, made by `pdftotext -layout`.

Read the pictures to understand the CV and use the text to copy from. In a CV with two columns the
text file puts both columns on the same lines; the picture shows what belongs together. Label every
CV, all pages. Open nothing else under `evidence/`.

## The unit

For each CV: **the set of skill slugs, from the list below, that the CV says the person has used,
learnt or knows**, in any section: profile, jobs, assignments, projects, skills lists, education,
courses, certificates. Each slug once per CV, however often it occurs. There are no levels: "basic",
"some" or "ten years" all count the same.

## Counts

- A technology or method the person says they have worked with, built with, studied, taken a course
  in or know, however briefly.
- A technology used in a project of their own, in spare time or for an association: they have used
  it, even when it stands under a heading about free time.
- A course or study towards a certificate, with or without passing the exam.
- A job title that names a technology ("Java developer", "SAP consultant").
- Each one of several in a list or pair ("Java/Kotlin": both).
- Another form of the name: versions ("Java 17" is `java`, "HTML5" is `html`), abbreviations and
  nicknames ("K8s", "Postgres", "GPO" for group policy), Swedish words and compounds
  ("maskininlärning" is `machine-learning`, "Javautvecklare" is `java`), and a Swedish word for a
  listed method or discipline when it means exactly that.

## Does not count

- Names of employers, schools and clients, also when a technology's name is in them.
- A technology that only stands in a web address or an e-mail address.
- Spoken languages.
- Interests and hobbies as such, and a subject the person only says interests them.
- Things the person says they do not know, have not used, or only want to learn.
- Consent text about personal data: naming a data protection law there is not a skill.
- References, contact details, page footers.
- A general word that is not one of the listed skills. "databehandling" (processing of data) is
  nothing.
- A skill you infer but the CV does not name. **A general skill counts only when named, not
  implied**: "Spring Boot" names `spring`; using React does not by itself name JavaScript. Do not
  add a parent for a child: `aws-lambda` does not add `aws` unless AWS is also named (the words
  "AWS Lambda" name both). "Frontend" is not React, "cloud" is not a provider.
- An everyday word that only looks like a technology ("react quickly", "excel at", "the rest of the
  team", "spring 2027", "R&D").

Use the most specific slug the words name. `sql` is the language: "SQL Server", "MySQL" or "NoSQL"
alone are not `sql`. `azure-devops` alone is not `azure`. `github`, `gitlab` and `git` are separate.
"shell scripting" alone is not `bash`; "CIS benchmarks" are not `cis-controls`; "GitHub Copilot" is
only `copilot`; "hypervisor" alone is not `virtualisation`; SoapUI is not `soap`. Naming other
people's roles ("worked with a Scrum master") is not a skill by itself. Technologies that are not in
the list are ignored.

## Evidence

Every label carries `evidence`: the words of the CV that make you mark it, copied exactly. Keep it
short (the skill's own name with a few words at most) and **take it from one line** of the text
file, without the other column's words. White space does not matter in the check; everything else,
including punctuation and capital letters, must be as in the CV.

## Output

One JSON file, `evaluation/cv/labels/a.json` or `evaluation/cv/labels/b.json`, as you were told.
Every CV, `cv-01` to `cv-12`, must be present, also with an empty list.

```json
{
  "labeller": "a",
  "cvs": {
    "cv-01": [{ "slug": "typescript", "evidence": "in TypeScript" }],
    "cv-02": []
  }
}
```

Check your file (slugs, duplicates, missing CVs, evidence found in the text); it compares nothing:

```sh
node --import tsx evaluation/cv/score.ts --check a
```

## Adjudication

The adjudicator runs `node --import tsx evaluation/cv/score.ts --disagreements`, which lists every
slug that one labeller marked and the other did not, with the evidence. For each, read the CV again
and decide by the rules above. Write `evaluation/cv/labels/adjudication.json` with one decision and
a one-line reason for **every** listed item and nothing else:

```json
{
  "cvs": {
    "cv-01": [{ "slug": "go", "counts": false, "reason": "the verb, not the language" }]
  }
}
```

## Skills (slug: name, and a hint where the slug is ambiguous)

### languages

`javascript`: JavaScript; `typescript`: TypeScript; `python`: Python; `java`: Java; `c-sharp`: C#; `cpp`: C++; `kotlin`: Kotlin; `ruby`: Ruby; `php`: PHP; `scala`: Scala; `elixir`: Elixir; `erlang`: Erlang; `clojure`: Clojure; `haskell`: Haskell; `fsharp`: F#; `objective-c`: Objective-C; `perl`: Perl; `lua`: Lua; `julia`: Julia; `matlab`: MATLAB; `groovy`: Groovy; `bash`: Bash; `powershell`: PowerShell; `sql`: SQL; `solidity`: Solidity; `cobol`: COBOL; `vba`: VBA; `abap`: ABAP; `xml`: XML; `yaml`: YAML; `vhdl`: VHDL; `capl`: CAPL

- `c`: C (the language; not C++, C# or a letter in a list)
- `go`: Go (the Go language, not the verb)
- `rust`: Rust (the language)
- `swift`: Swift (the language, not the payment network)
- `r`: R (the R language, not R&D or initials)
- `dart`: Dart (the language)
- `json`: JSON (the data format)
- `assembly`: Assembly (assembly language, not assembling hardware)

### frontend

`react`: React; `nextjs`: Next.js; `vue`: Vue.js; `nuxt`: Nuxt; `angular`: Angular; `svelte`: Svelte; `solidjs`: SolidJS; `htmx`: htmx; `jquery`: jQuery; `html`: HTML; `css`: CSS; `sass`: Sass; `tailwind-css`: Tailwind CSS; `material-ui`: Material UI; `redux`: Redux; `tanstack-query`: TanStack Query; `webpack`: webpack; `vite`: Vite; `storybook`: Storybook; `web-components`: Web Components; `webassembly`: WebAssembly; `threejs`: Three.js; `d3`: D3.js; `blazor`: Blazor; `webkit`: WebKit; `wcag`: WCAG; `seo`: SEO

- `astro`: Astro (the web framework)
- `remix`: Remix (the web framework)
- `bootstrap`: Bootstrap (the CSS framework, not to bootstrap something)

### backend

`nodejs`: Node.js; `nestjs`: NestJS; `fastify`: Fastify; `deno`: Deno; `django`: Django; `flask`: Flask; `fastapi`: FastAPI; `quarkus`: Quarkus; `micronaut`: Micronaut; `hibernate`: Hibernate; `dotnet`: .NET; `aspnet`: ASP.NET; `entity-framework`: Entity Framework; `rails`: Ruby on Rails; `laravel`: Laravel; `symfony`: Symfony; `graphql`: GraphQL; `grpc`: gRPC; `websockets`: WebSockets; `openapi`: OpenAPI; `microservices`: Microservices; `wordpress`: WordPress; `drupal`: Drupal; `mulesoft`: MuleSoft; `wso2`: WSO2; `soap`: SOAP

- `express`: Express (the Node.js framework)
- `spring`: Spring (the Java framework, not the season)
- `phoenix`: Phoenix (the Elixir framework)
- `rest-api`: REST APIs (REST style HTTP APIs)
- `azure-api-management`: API management (API management as a product or a discipline)

### data

`spark`: Apache Spark; `kafka`: Apache Kafka; `airflow`: Apache Airflow; `dbt`: dbt; `hadoop`: Hadoop; `flink`: Apache Flink; `databricks`: Databricks; `bigquery`: BigQuery; `redshift`: Amazon Redshift; `azure-data-factory`: Azure Data Factory; `azure-synapse`: Azure Synapse; `microsoft-fabric`: Microsoft Fabric; `pandas`: pandas; `numpy`: NumPy; `power-bi`: Power BI; `tableau`: Tableau; `qlik`: Qlik; `looker`: Looker; `etl`: ETL; `data-warehousing`: Data warehousing; `data-modeling`: Data modeling; `rabbitmq`: RabbitMQ; `pulsar`: Apache Pulsar; `trino`: Trino; `olap`: OLAP; `iceberg`: Apache Iceberg; `unity-catalog`: Unity Catalog; `gis`: GIS; `mqtt`: MQTT

- `beam`: Apache Beam (Apache Beam)
- `snowflake`: Snowflake (the data platform)
- `nats`: NATS (the messaging system)
- `ssis`: SQL Server BI (SSIS/SSAS/SSRS) (SSIS, SSAS or SSRS)
- `power-query`: Power Query and DAX (Power Query or DAX)

### databases

`postgresql`: PostgreSQL; `mysql`: MySQL; `mariadb`: MariaDB; `sql-server`: SQL Server; `oracle-database`: Oracle Database; `sqlite`: SQLite; `mongodb`: MongoDB; `redis`: Redis; `elasticsearch`: Elasticsearch; `opensearch`: OpenSearch; `cassandra`: Apache Cassandra; `dynamodb`: DynamoDB; `cosmos-db`: Azure Cosmos DB; `firestore`: Firestore; `neo4j`: Neo4j; `clickhouse`: ClickHouse; `influxdb`: InfluxDB; `cockroachdb`: CockroachDB; `couchbase`: Couchbase; `supabase`: Supabase; `db2`: IBM Db2; `sap-hana`: SAP HANA; `nosql`: NoSQL


### cloud

`aws`: AWS; `azure`: Microsoft Azure; `gcp`: Google Cloud; `aws-lambda`: AWS Lambda; `amazon-ecs`: Amazon ECS; `amazon-eks`: Amazon EKS; `amazon-s3`: Amazon S3; `azure-functions`: Azure Functions; `azure-aks`: Azure Kubernetes Service; `cloud-run`: Cloud Run; `firebase`: Firebase; `cloudflare`: Cloudflare; `vercel`: Vercel; `heroku`: Heroku; `openstack`: OpenStack; `serverless`: Serverless; `openshift`: OpenShift; `vmware`: VMware; `az-104`: Azure Administrator (AZ-104); `azure-logic-apps`: Azure Logic Apps


### devops

`docker`: Docker; `kubernetes`: Kubernetes; `terraform`: Terraform; `pulumi`: Pulumi; `cloudformation`: AWS CloudFormation; `bicep`: Bicep; `ansible`: Ansible; `jenkins`: Jenkins; `github-actions`: GitHub Actions; `gitlab-ci`: GitLab CI; `azure-devops`: Azure DevOps; `argo-cd`: Argo CD; `ci-cd`: CI/CD; `prometheus`: Prometheus; `grafana`: Grafana; `datadog`: Datadog; `splunk`: Splunk; `new-relic`: New Relic; `opentelemetry`: OpenTelemetry; `elk-stack`: ELK Stack; `nginx`: NGINX; `linux`: Linux; `windows-server`: Windows Server; `istio`: Istio; `macos`: macOS; `unix`: Unix; `rhel`: Red Hat Enterprise Linux; `ubuntu`: Ubuntu; `debian`: Debian; `virtualisation`: Virtualisation; `hyper-v`: Hyper-V; `proxmox`: Proxmox; `kvm`: KVM; `qemu`: QEMU; `citrix`: Citrix; `lxd`: LXD; `ceph`: Ceph; `netapp`: NetApp; `apache-http-server`: Apache HTTP Server; `iis`: Microsoft IIS; `load-balancing`: Load balancing; `infrastructure-as-code`: Infrastructure as code; `gitops`: GitOps; `sre`: Site reliability engineering; `observability`: Observability; `finops`: FinOps; `zabbix`: Zabbix; `cloudwatch`: Amazon CloudWatch; `azure-monitor`: Azure Monitor; `artifactory`: Artifactory; `sonarqube`: SonarQube; `hpc`: High-performance computing; `infiniband`: InfiniBand; `ebpf`: eBPF; `tcp-ip`: TCP/IP; `dns`: DNS; `dhcp`: DHCP; `vpn`: VPN; `lan-wan`: LAN/WAN; `vlan`: VLAN; `wifi`: Wi-Fi; `sd-wan`: SD-WAN; `bgp`: BGP; `ospf`: OSPF; `mpls`: MPLS; `vxlan`: EVPN/VXLAN; `cisco`: Cisco; `juniper`: Juniper; `aruba`: Aruba Networking; `ccna`: CCNA; `ccnp`: CCNP; `ccie`: CCIE; `cka`: CKA

- `helm`: Helm (the Kubernetes package manager)
- `puppet`: Puppet (the configuration tool)
- `chef`: Chef (the configuration tool)
- `windows`: Windows (Windows as a client or general system; a server edition is windows-server)
- `loki`: Grafana Loki (Grafana Loki)
- `juju`: Juju (Canonical Juju)

### mobile

`android`: Android; `ios`: iOS; `react-native`: React Native; `flutter`: Flutter; `swiftui`: SwiftUI; `jetpack-compose`: Jetpack Compose; `xamarin`: Xamarin; `dotnet-maui`: .NET MAUI; `ionic`: Ionic; `expo`: Expo; `kotlin-multiplatform`: Kotlin Multiplatform


### testing

`jest`: Jest; `vitest`: Vitest; `mocha`: Mocha; `cypress`: Cypress; `playwright`: Playwright; `selenium`: Selenium; `appium`: Appium; `junit`: JUnit; `testng`: TestNG; `pytest`: pytest; `nunit`: NUnit; `xunit`: xUnit; `testing-library`: Testing Library; `cucumber`: Cucumber; `robot-framework`: Robot Framework; `postman`: Postman; `k6`: k6; `jmeter`: JMeter; `test-automation`: Test automation; `tdd`: Test-driven development; `istqb`: ISTQB

- `hil`: Hardware-in-the-loop testing (hardware-in-the-loop)
- `canoe`: Vector CANoe (Vector CANoe)

### ai-ml

`machine-learning`: Machine learning; `deep-learning`: Deep learning; `rag`: Retrieval-augmented generation; `prompt-engineering`: Prompt engineering; `nlp`: Natural language processing; `computer-vision`: Computer vision; `pytorch`: PyTorch; `tensorflow`: TensorFlow; `keras`: Keras; `scikit-learn`: scikit-learn; `xgboost`: XGBoost; `hugging-face`: Hugging Face; `langchain`: LangChain; `llamaindex`: LlamaIndex; `mlflow`: MLflow; `kubeflow`: Kubeflow; `sagemaker`: Amazon SageMaker; `vertex-ai`: Vertex AI; `azure-machine-learning`: Azure Machine Learning; `opencv`: OpenCV; `cuda`: CUDA; `mlops`: MLOps; `langgraph`: LangGraph; `jax`: JAX; `vllm`: vLLM; `nvidia`: NVIDIA

- `llm`: Large language models (large language models in general)
- `openai-api`: OpenAI API (OpenAI's API)
- `generative-ai`: Generative AI (generative AI in general)
- `ai-agents`: AI agents (building or working with AI agents; not a human or software support agent)
- `mcp`: Model Context Protocol (Model Context Protocol)
- `copilot`: Copilot (any AI product called Copilot (GitHub, Microsoft), not an aircraft role)
- `claude`: Claude (Anthropic's Claude, including Claude Code; not a person's name)
- `cursor`: Cursor (the AI code editor, not a text or database cursor)
- `chatgpt`: ChatGPT (the ChatGPT product)

### security

`oauth`: OAuth; `openid-connect`: OpenID Connect; `saml`: SAML; `active-directory`: Active Directory; `entra-id`: Microsoft Entra ID; `keycloak`: Keycloak; `okta`: Okta; `owasp`: OWASP; `penetration-testing`: Penetration testing; `siem`: SIEM; `microsoft-sentinel`: Microsoft Sentinel; `devsecops`: DevSecOps; `zero-trust`: Zero Trust; `pki`: PKI; `iso-27001`: ISO 27001; `network-security`: Network security; `cryptography`: Cryptography; `fortinet`: Fortinet; `firewalls`: Firewalls; `tls`: TLS; `ldap`: LDAP; `jwt`: JWT; `sso`: Single sign-on; `mfa`: Multi-factor authentication; `rbac`: Role-based access control; `edr`: EDR/XDR; `microsoft-defender`: Microsoft Defender; `crowdstrike`: CrowdStrike; `microsoft-purview`: Microsoft Purview; `dlp`: Data loss prevention; `sbom`: SBOM; `mitre-attack`: MITRE ATT&CK; `gdpr`: GDPR; `nis2`: NIS2; `nist`: NIST frameworks; `cis-controls`: CIS Controls; `soc-2`: SOC 2; `pci-dss`: PCI DSS; `iec-62443`: IEC 62443; `cissp`: CISSP; `cism`: CISM; `oscp`: OSCP; `iso-21434`: ISO/SAE 21434

- `iam`: Identity and access management (identity and access management in general; the word access alone is not it)
- `vault`: HashiCorp Vault (HashiCorp Vault only, not other vaults)
- `pam`: Privileged access management (privileged access management)
- `soar`: SOAR (security orchestration and response)
- `sast`: SAST/DAST (static or dynamic application security testing)
- `dora-regulation`: DORA (the EU regulation, not the DevOps metrics)
- `cisa-cert`: CISA (the CISA certificate, not the US agency)

### tools

`git`: Git; `github`: GitHub; `gitlab`: GitLab; `bitbucket`: Bitbucket; `jira`: Jira; `confluence`: Confluence; `figma`: Figma; `scrum`: Scrum; `kanban`: Kanban; `agile`: Agile; `maven`: Maven; `gradle`: Gradle; `cmake`: CMake; `npm`: npm; `sap`: SAP; `salesforce`: Salesforce; `servicenow`: ServiceNow; `dynamics-365`: Dynamics 365; `sharepoint`: SharePoint; `power-platform`: Power Platform; `unreal-engine`: Unreal Engine; `microsoft-365`: Microsoft 365; `onedrive`: OneDrive; `intune`: Microsoft Intune; `sccm`: Microsoft Configuration Manager; `windows-autopilot`: Windows Autopilot; `group-policy`: Group Policy; `jamf`: Jamf; `google-workspace`: Google Workspace; `jira-service-management`: Jira Service Management; `hubspot`: HubSpot; `erp`: ERP systems; `crm`: CRM systems; `sap-s4hana`: SAP S/4HANA; `sap-ewm`: SAP EWM; `sap-fiori`: SAP Fiori; `itil`: ITIL; `itsm`: IT service management; `prince2`: PRINCE2; `pmp`: PMP; `ipma`: IPMA; `togaf`: TOGAF; `archimate`: ArchiMate; `uml`: UML; `mbse`: Model-based systems engineering; `comptia`: CompTIA; `embedded-systems`: Embedded systems; `rtos`: RTOS; `yocto`: Yocto; `risc-v`: RISC-V; `fpga`: FPGA; `pcb-design`: PCB design; `uart`: UART; `i2c`: I2C; `modbus`: Modbus; `opc-ua`: OPC UA; `autosar`: AUTOSAR; `simulink`: Simulink; `dpdk`: DPDK; `plc`: PLC programming; `scada`: SCADA; `hmi`: HMI; `cad`: CAD; `solidworks`: SolidWorks; `plm`: PLM; `iso-26262`: ISO 26262; `iec-61508`: IEC 61508; `iso-9001`: ISO 9001

- `unity`: Unity (the game engine, not Unity Catalog)
- `microsoft-office`: Microsoft Office (the Office suite, not a workplace)
- `excel`: Excel (the spreadsheet, not to excel at something)
- `microsoft-teams`: Microsoft Teams (the Microsoft product, not a team of people)
- `microsoft-exchange`: Microsoft Exchange (the mail server or Exchange Online, not an exchange of ideas or a stock exchange)
- `mdm`: Mobile device management (managing mobile devices; master data management is not this)
- `adobe`: Adobe Creative Cloud (Adobe's creative tools)
- `ifs`: IFS (the IFS business system)
- `pm3`: PM3 (the PM3 management model)
- `safe`: SAFe (the Scaled Agile Framework, not the word safe)
- `arm`: Arm architecture (the Arm processor architecture)
- `can-bus`: CAN bus (the CAN vehicle or field bus, not the English word can)
- `lin-bus`: LIN bus (the LIN vehicle bus)
- `spi`: SPI (the serial peripheral interface)
- `ros`: ROS (Robot Operating System)
- `mes`: Manufacturing execution systems (manufacturing execution systems)
- `solidworks-pdm`: PDM systems (product data management systems)
- `doors`: IBM DOORS (IBM DOORS requirements tool)
