/**
 * Context rules for words that are also ordinary language. A form with a rule counts only when the
 * rule accepts the mention; forms that are unambiguous by themselves ("golang", "spring boot")
 * never reach a rule.
 */

export interface Mention {
  /** The matched text as written. */
  raw: string;
  /** Text before and after the match on the same line. */
  before: string;
  after: string;
  /** Listed together ("A, B and C") with a skill that needs no context. */
  inList: (slugs?: ReadonlySet<string>) => boolean;
  /** Another skill that needs no context appears anywhere in the ad. */
  inAd: (slugs: ReadonlySet<string>) => boolean;
}

const set = (words: string) => new Set(words.split(" "));
const MICROSOFT = set(
  "windows windows-server microsoft-365 microsoft-office excel intune sccm active-directory entra-id sharepoint onedrive group-policy azure",
);
const OFFICE = set("microsoft-office excel microsoft-365 microsoft-teams sharepoint");
const BUSES = set("can-bus lin-bus uart spi i2c modbus mqtt canoe capl autosar");
const DEVICE = set("embedded-systems rtos fpga yocto autosar canoe capl uart spi i2c plc");
const AI_TOOLS = set("claude copilot cursor chatgpt mcp");
/** Part of a shouted heading ("WHAT YOU CAN EXPECT"), not an acronym. */
const shouted = (m: Mention) => /\p{Lu}{2,}[ ]$/u.test(m.before) && /^[ ]\p{Lu}{2,}/u.test(m.after);
export const LANGUAGES = set(
  "javascript typescript python java c-sharp cpp c go rust kotlin swift ruby php scala r matlab julia sql bash " +
    "perl objective-c haskell erlang elixir clojure fsharp lua dart",
);
const C_FAMILY = set("cpp c-sharp rust python java matlab");
const APPLE = set("ios objective-c swiftui kotlin android");
export const JS = set("javascript typescript react nodejs nestjs angular vue mongodb");
const JVM = set("java kotlin hibernate maven gradle");
export const DATABASES = set("sql postgresql mysql mariadb sql-server db2 mongodb");

/** "in Go", "med R", "programming in C": a preposition or noun that introduces a language. */
const LANGUAGE_BEFORE =
  /(?:\b(?:in|with|using|i|med|write|writing|written|language|languages|programming|programmering|språk)\s*[:(]?\s*)$/i;
/** "Go developer", "R programming", "Go-utvecklare". */
const DEVELOPER_AFTER =
  /^[\s-]*(?:developers?|engineers?|programmers?|programming|skills\b|based\b|for (?:cli|backend|back-end)\b|utvecklare[n]?|programmering|programmerare|backend|back-end|services|codebase|code\b|kod\b)/i;
const ENDS_PHRASE = /^\s*(?:$|[.,;:!?)/|]|(?:and|or|och|eller)\b)/i;

/** "Our stack: Go and Ruby" */
const STACK_BEFORE =
  /(?:stack|languages?|språk)\s*(?:is|are)?\s*:\s*(?:\p{Lu}[\p{L}#+.]*(?:\s*,\s*|\s+(?:and|och)\s+))*$/iu;
export const asLanguage = (m: Mention) =>
  STACK_BEFORE.test(m.before) ||
  DEVELOPER_AFTER.test(m.after) ||
  (LANGUAGE_BEFORE.test(m.before) && ENDS_PHRASE.test(m.after));

export const RULES: Readonly<Record<string, Readonly<Record<string, (m: Mention) => boolean>>>> = {
  go: {
    go: (m) =>
      !/^-to\b|^\s+(?:to|the|for|above|beyond|live|ahead)\b/i.test(m.after) &&
      !/(?:\bto|\bon the|-)[\s-]*$/i.test(m.before) &&
      (m.inList() || asLanguage(m)),
  },
  r: {
    r: (m) =>
      !/^\s*(?:&|\.\p{Lu}|'|’)/u.test(m.after) &&
      !/(?:&|\p{Lu}\.\s?|\/r)$/u.test(m.before) &&
      (m.inList(LANGUAGES) ||
        DEVELOPER_AFTER.test(m.after) ||
        (/\b(?:in|using|language|programming|programmering)\s+$/i.test(m.before) &&
          ENDS_PHRASE.test(m.after))),
  },
  c: {
    c: (m) =>
      !/^\s*(?:-|:|&|\.\p{L})/u.test(m.after) &&
      !/^\s*\/\s*CE\b/.test(m.after) &&
      !/(?:\b[ABD],\s*|vitamin\s+|category\s+|[&-])$/i.test(m.before) &&
      (m.inList(C_FAMILY) ||
        /^\s+(?:programming|programmering|language|development)\b/i.test(m.after) ||
        /\b(?:programming in|written in|coding in|programmering i)\s+$/i.test(m.before)),
  },
  swift: {
    swift: (m) =>
      !/payment|betaln|iso ?20022|\bbic\b|\bsepa\b|banking message|\bmt\d{3}\b/i.test(
        m.before + m.after,
      ) &&
      (m.inList(APPLE) || (m.raw === "Swift" && (m.inList(LANGUAGES) || asLanguage(m)))),
  },
  rust: {
    rust: (m) =>
      !/(?:anti|mot)[\s-]*$/i.test(m.before) &&
      !/^\s+(?:belt|protection|resistan\w*|proof|prevention|converter)\b/i.test(m.after),
  },
  spring: {
    spring: (m) =>
      !/^\s*(?:19|20)\d\d|^\s+(?:of|semester|term|season)\b/i.test(m.after) &&
      !/\b(?:in|this|next|last|the|during|early|late)\s+$/i.test(m.before) &&
      (m.inList(JVM) || (m.inAd(JVM) && DEVELOPER_AFTER.test(m.after))),
  },
  react: {
    react: (m) => {
      const verb =
        /^\s+(?:to|quickly|fast|swiftly|when|accordingly|appropriately|promptly|on|and (?:adapt|respond))\b/i.test(
          m.after,
        ) || /\b(?:to|we|you|they|must|can|will|should|not|how|quickly|snabbt)\s+$/i.test(m.before);
      return m.raw === "react" ? m.inList(JS) : !verb || m.inList(JS);
    },
  },
  express: { express: (m) => m.inList(JS) },
  nodejs: { node: (m) => m.inList(JS) },
  ruby: {
    ruby: (m) => m.inList(LANGUAGES) || /^\s+on\s+rails/i.test(m.after) || asLanguage(m),
  },
  rails: { rails: (m) => m.inList() || m.inAd(new Set(["ruby"])) },
  dart: { dart: (m) => m.inAd(new Set(["flutter"])) || m.inList(LANGUAGES) },
  elixir: { elixir: (m) => m.inList() || asLanguage(m) },
  julia: { julia: (m) => m.inList(LANGUAGES) || asLanguage(m) },
  lua: { lua: (m) => m.inList() || asLanguage(m) },
  groovy: { groovy: (m) => m.inList() || asLanguage(m) },
  solidity: {
    solidity: (m) => m.inList() || asLanguage(m) || m.inAd(new Set(["rust", "typescript"])),
  },
  "oracle-database": { oracle: (m) => m.inList(DATABASES) },
  elasticsearch: { elastic: (m) => m.inList() },
  "sap-hana": { hana: (m) => m.inList(new Set(["sap"])) || m.inAd(new Set(["sap", "abap"])) },
  chef: { chef: (m) => m.inList(set("ansible puppet terraform jenkins")) },
  puppet: { puppet: (m) => m.inList() || m.inAd(set("ansible linux")) },
  jenkins: { jenkins: (m) => m.inList() || m.inAd(set("ci-cd git docker maven")) },
  maven: {
    // Also the name of a family-health benefit.
    maven: (m) =>
      !/parental|family|fertility|health/i.test(m.before + m.after) && (m.inList() || m.inAd(JVM)),
  },
  vault: { vault: (m) => m.inList(set("terraform kubernetes ansible pki iam keycloak")) },
  beam: { beam: (m) => m.inList(set("spark flink kafka airflow bigquery")) },
  flink: { flink: (m) => m.inList(set("spark beam kafka airflow hadoop java scala")) },
  cassandra: { cassandra: (m) => m.inList() },
  spark: {
    spark: (m) =>
      // Lower case only in a list of data tools.
      (m.raw !== "spark" || m.inList(set("dbt airflow kafka hadoop databricks flink"))) &&
      !/^\s+(?:your|a|an|the|joy|innovation|new|ideas|interest|curiosity)\b/i.test(m.after),
  },
  "microsoft-fabric": {
    fabric: (m) => m.inList(set("power-bi azure-data-factory azure-synapse databricks")),
  },
  "azure-data-factory": { adf: (m) => m.inList() || m.inAd(new Set(["azure"])) },
  "azure-synapse": { synapse: (m) => m.inList() || m.inAd(new Set(["azure"])) },
  "microsoft-sentinel": { sentinel: (m) => m.inAd(set("siem azure")) },
  "entra-id": { entra: (m) => !/^\s+(?:i|in|som|to)\b/i.test(m.after) },
  "aws-lambda": {
    lambda: (m) => m.inAd(new Set(["aws"])),
    lambdas: (m) => m.inAd(new Set(["aws"])),
  },
  "amazon-ecs": { ecs: (m) => m.inAd(new Set(["aws"])) },
  "amazon-eks": { eks: (m) => m.inAd(new Set(["aws"])) },
  "amazon-s3": {
    s3: (m) =>
      m.inAd(set("aws aws-lambda")) ||
      m.inList() ||
      /(?:storage|lagring|bucket)/i.test(m.before + m.after),
  },
  "azure-aks": { aks: (m) => m.inAd(set("azure kubernetes")) },
  "azure-devops": { ado: (m) => m.inAd(new Set(["azure"])) },
  "kotlin-multiplatform": { kmp: (m) => m.inAd(set("kotlin android")) },
  sap: { s4: (m) => m.inAd(set("abap sap-hana")) },
  "dotnet-maui": { maui: (m) => m.inAd(set("dotnet c-sharp xamarin")) },
  "cloud-run": { "cloud run": (m) => m.inAd(new Set(["gcp"])) },
  remix: { remix: (m) => m.inList(JS) },
  astro: { astro: (m) => m.inList(JS) },
  expo: { expo: (m) => m.inAd(new Set(["react-native"])) },
  phoenix: { phoenix: (m) => m.inAd(new Set(["elixir"])) },
  d3: { d3: (m) => m.inList(JS) },
  "material-ui": { mui: (m) => m.inAd(new Set(["react"])) },
  bootstrap: {
    bootstrap: (m) =>
      !/^\s+(?:a|an|the|our|your|new)\b/i.test(m.after) && !/\b(?:to|we|you)\s+$/i.test(m.before),
  },
  unity: {
    unity: (m) =>
      !/^\s+catalog/i.test(m.after) && (m.inList() || m.inAd(set("c-sharp unreal-engine"))),
  },
  "rest-api": {
    rest: (m) =>
      !/\b(?:the|and|of)\s+$/i.test(m.before) ||
      /^[\s-]*(?:api|services|endpoints|interface)/i.test(m.after),
  },
  rag: { rag: (m) => !/^\s+(?:status|rating)/i.test(m.after) },
  dbt: { dbt: (m) => !/\bkbt\b|terapi|therapy/i.test(m.before + m.after) },
  "machine-learning": { ml: (m) => !/\d\s*$/.test(m.before) },
  "microsoft-teams": { teams: (m) => m.inList(MICROSOFT) || m.inList(OFFICE) },
  "microsoft-exchange": {
    exchange: (m) => !/(?:trust|stock|crypto|data) $/i.test(m.before) && m.inList(MICROSOFT),
  },
  "microsoft-office": {
    word: (m) => m.inList(OFFICE),
    outlook: (m) => m.inList(MICROSOFT) || m.inList(OFFICE),
  },
  excel: {
    excel: (m) =>
      !/^\s+(?:at|in|as|when|with)\b/i.test(m.after) &&
      !/\b(?:to|you|we|will|can|who)\s+$/i.test(m.before),
  },
  "apache-http-server": {
    apache: (m) => !/^\s+\p{Lu}/u.test(m.after) && m.inList(set("nginx iis linux")),
  },
  "windows-autopilot": { autopilot: (m) => m.inAd(set("intune windows microsoft-365 sccm")) },
  gdpr: {
    // Nearly every ad says how the applicant's data is handled.
    gdpr: (m) =>
      !/personal (?:data|information)|personuppgift|privacy|your data|dina uppgifter|in accordance with|i enlighet med|compl(?:y|ies|iance) with applicable|recruitment|rekryter|application|ansökan|dataskyddsförordningen|godkänner|samtyck|consent/i.test(
        m.before + m.after,
      ),
  },
  "dora-regulation": { dora: (m) => !/^\s+metrics/i.test(m.after) },
  "can-bus": {
    can: (m) =>
      !shouted(m) &&
      (m.inList(BUSES) ||
        /^\s*[,/]\s*(?:LIN|FlexRay|Ethernet)\b/.test(m.after) ||
        /(?:LIN|FlexRay|Ethernet)\s*[,/]\s*$/.test(m.before) ||
        /^[\s-]*(?:bus|protocols?|communication|kommunikation|interfaces?|gränssnitt|networks?|signals?|-)/i.test(
          m.after,
        ) ||
        (m.inAd(set("autosar canoe capl lin-bus")) && !/^\s+\p{Ll}/u.test(m.after))),
  },
  "lin-bus": {
    lin: (m) => !shouted(m) && (m.inList(BUSES) || m.inAd(set("can-bus autosar canoe"))),
  },
  pam: { pam: (m) => m.inAd(set("iam active-directory entra-id")) },
  mes: { mes: (m) => !shouted(m) },
  doors: { doors: (m) => !shouted(m) && !/(?:open(?:s|ing)?|our) $/i.test(m.before) },
  cad: {
    cad: (m) =>
      !/Developer \($|\bCSA\b[^.]{0,20}$/.test(m.before) &&
      !/[\d$][\s)]*$|\bUSD\b/.test(m.before) &&
      !/^\s*[\d$]/.test(m.after),
  },
  // Also master data management.
  mdm: {
    mdm: (m) =>
      !/master|produktdata|product data/i.test(m.before + m.after) &&
      m.inAd(set("intune jamf microsoft-365 windows ios android active-directory entra-id sccm")),
  },
  arm: { arm: (m) => m.inAd(DEVICE) && !/^\s+templates?/i.test(m.after) },
  spi: { spi: (m) => m.inList(BUSES) || m.inAd(DEVICE) },
  claude: { claude: (m) => m.inList(AI_TOOLS) || m.inAd(set("llm copilot cursor chatgpt mcp")) },
  cursor: { cursor: (m) => m.inList(AI_TOOLS) || m.inAd(set("claude copilot")) },
  // Also Microsoft Certified Professional, years before the protocol.
  mcp: {
    mcp: (m) =>
      !/MCSA|MCSE|MSCE|MCTS|MCITP|\bMTA\b|certifi/i.test(m.before + m.after) &&
      (/^[\s-]*servers?\b/i.test(m.after) ||
        m.inList(AI_TOOLS) ||
        m.inAd(set("llm ai-agents rag langchain langgraph generative-ai prompt-engineering"))),
  },
  // JAX-RS, JAX-WS and JAX-RPC are Java APIs.
  jax: { jax: (m) => !/^[\s-]?(?:RS|WS|RPC)\b/i.test(m.after) },
  "embedded-systems": {
    embedded: (m) =>
      !/^\s+(?:in|within|into|with|as|throughout|across|our|the|a|an)\b/i.test(m.after) &&
      !/\b(?:be|are|is|being|have|has|we['’]ve|you(?:['’]re)?|fully|deeply)\s+$/i.test(m.before),
  },
  macos: { mac: (m) => m.inList(set("windows linux ios ubuntu")) },
  "ai-agents": { agents: (m) => m.inList(set("llm rag mcp langgraph")) },
};
