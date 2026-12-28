import { TAXONOMY } from "../skills/taxonomy";

/** Vendors whose own product names are boilerplate in their ads rather than requirements. */
const VENDOR_PRODUCTS: readonly (readonly [company: RegExp, slugs: string])[] = [
  [/\bgitlab\b/i, "gitlab gitlab-ci devsecops"],
  [/\bgithub\b/i, "github github-actions"],
  [/\belastic\b/i, "elasticsearch elk-stack"],
  [/\bmongodb\b/i, "mongodb"],
  [/\bgrafana\b/i, "grafana"],
  [/\bdatadog\b/i, "datadog"],
  [/\bcloudflare\b/i, "cloudflare"],
  [/\bdatabricks\b/i, "databricks"],
  [/\bsnowflake\b/i, "snowflake"],
  [/\bsupabase\b/i, "supabase"],
  [/\bvercel\b/i, "vercel nextjs"],
  [/\bclickhouse\b/i, "clickhouse"],
  [/\bredis\b/i, "redis"],
  [/\bdocker\b/i, "docker"],
  [/^sap\b/i, "sap sap-hana abap sap-s4hana sap-fiori sap-ewm"],
  [/\bsalesforce\b/i, "salesforce"],
  [/\boracle\b/i, "oracle-database"],
  [/\bopenai\b/i, "openai-api"],
  [/\blangchain\b/i, "langchain"],
  [/\bhugging ?face\b/i, "hugging-face"],
  [/\bservicenow\b/i, "servicenow"],
  [/\bfigma\b/i, "figma"],
  [/\bconfluent\b/i, "kafka"],
  [/\bokta\b/i, "okta"],
  [/\bsplunk\b/i, "splunk"],
  [/\bnew relic\b/i, "new-relic"],
  [/\bpostman\b/i, "postman"],
  [/\bneo4j\b/i, "neo4j"],
  [/\bunity (?:technologies|software)\b|^unity$/i, "unity"],
  [/\batlassian\b/i, "jira confluence bitbucket"],
  [/\bamazon\b/i, "aws"],
  [/\bmicrosoft\b/i, "azure windows microsoft-365 microsoft-office microsoft-teams copilot"],
  [/\bcanonical\b/i, "ubuntu juju lxd"],
  [/\bred ?hat\b/i, "rhel"],
  [/\bcisco\b/i, "cisco"],
  [/\bnvidia\b/i, "nvidia"],
  [/\banthropic\b/i, "claude mcp"],
  [/\banysphere\b|^cursor$/i, "cursor"],
  [/\bcrowdstrike\b/i, "crowdstrike"],
];

const LEGAL_FORM = /[\s,]+(?:ab|aktiebolag|inc|ltd|llc|gmbh|group|sweden)\.?$/i;

/** A company called exactly like a skill ("Scala AB") is that skill's employer too. */
const BY_NAME = new Map(TAXONOMY.map((s) => [s.name.toLowerCase(), s.slug]));

const NONE: ReadonlySet<string> = new Set();

export function ownProducts(company: string | undefined): ReadonlySet<string> {
  if (!company) return NONE;
  const found = VENDOR_PRODUCTS.filter(([re]) => re.test(company)).flatMap(([, s]) => s.split(" "));
  let name = company.trim();
  while (LEGAL_FORM.test(name)) name = name.replace(LEGAL_FORM, "");
  const same = BY_NAME.get(name.toLowerCase());
  if (same) found.push(same);
  return found.length ? new Set(found) : NONE;
}
