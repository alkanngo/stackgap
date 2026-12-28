export interface Board {
  source: "greenhouse" | "ashby";
  /** Board name in the source's URL. */
  token: string;
  company: string;
}

/** Boards that answered with at least one eligible job on 2026-12-28. */
export const BOARDS: readonly Board[] = [
  { source: "greenhouse", token: "datadog", company: "Datadog" },
  { source: "greenhouse", token: "cloudflare", company: "Cloudflare" },
  { source: "greenhouse", token: "elastic", company: "Elastic" },
  { source: "greenhouse", token: "grafanalabs", company: "Grafana Labs" },
  { source: "greenhouse", token: "mongodb", company: "MongoDB" },
  { source: "greenhouse", token: "stripe", company: "Stripe" },
  { source: "greenhouse", token: "n26", company: "N26" },
  { source: "greenhouse", token: "typeform", company: "Typeform" },
  { source: "greenhouse", token: "wallapop", company: "Wallapop" },
  { source: "greenhouse", token: "celonis", company: "Celonis" },
  { source: "greenhouse", token: "monzo", company: "Monzo" },
  { source: "greenhouse", token: "algolia", company: "Algolia" },
  { source: "greenhouse", token: "dataiku", company: "Dataiku" },
  { source: "greenhouse", token: "canonical", company: "Canonical" },
  { source: "greenhouse", token: "wikimedia", company: "Wikimedia Foundation" },
  { source: "greenhouse", token: "gitlab", company: "GitLab" },
  { source: "greenhouse", token: "affirm", company: "Affirm" },
  { source: "greenhouse", token: "sumup", company: "SumUp" },
  { source: "greenhouse", token: "databricks", company: "Databricks" },
  { source: "greenhouse", token: "binance", company: "Binance" },
  { source: "ashby", token: "supabase", company: "Supabase" },
  { source: "ashby", token: "linear", company: "Linear" },
  { source: "ashby", token: "lovable", company: "Lovable" },
  { source: "ashby", token: "elevenlabs", company: "ElevenLabs" },
  { source: "ashby", token: "synthesia", company: "Synthesia" },
  { source: "ashby", token: "n8n", company: "n8n" },
  { source: "ashby", token: "sanity", company: "Sanity" },
  { source: "ashby", token: "railway", company: "Railway" },
  { source: "ashby", token: "clickhouse", company: "ClickHouse" },
  { source: "ashby", token: "cohere", company: "Cohere" },
  { source: "ashby", token: "langchain", company: "LangChain" },
  { source: "ashby", token: "poolside", company: "Poolside" },
  { source: "ashby", token: "perplexity", company: "Perplexity" },
  { source: "ashby", token: "pleo", company: "Pleo" },
  { source: "ashby", token: "alan", company: "Alan" },
  { source: "ashby", token: "qonto", company: "Qonto" },
  { source: "ashby", token: "buffer", company: "Buffer" },
  { source: "ashby", token: "kraken.com", company: "Kraken" },
  { source: "ashby", token: "docker", company: "Docker" },
  { source: "ashby", token: "snowflake", company: "Snowflake" },
  { source: "ashby", token: "openai", company: "OpenAI" },
  { source: "ashby", token: "1password", company: "1Password" },
];
