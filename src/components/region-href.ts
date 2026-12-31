/** `?region=` on the links between /, /jobs and reports: left out for Worldwide (SPEC 11.3). */
import type { Region } from "@/contract";

export function withRegion(href: string, region: Region): string {
  const [path = "", query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  if (region === "worldwide") params.delete("region");
  else params.set("region", region);
  // Commas stay readable in the lists of skills.
  const text = params.toString().replaceAll("%2C", ",");
  return text ? `${path}?${text}` : path;
}
