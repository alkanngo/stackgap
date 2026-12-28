import { afterEach, describe, expect, it, vi } from "vitest";
import { metadataBase, requestSiteUrl } from "./site-url";

let sent: Record<string, string> = {};
vi.mock("next/headers", () => ({ headers: async () => new Headers(sent) }));

afterEach(() => vi.unstubAllEnvs());

const origin = async () => (await requestSiteUrl()).origin;

describe("the site's own address", () => {
  it("is the configured one when there is one", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://stackgap.example");
    sent = { host: "elsewhere.example" };
    expect(await origin()).toBe("https://stackgap.example");
    expect(metadataBase().origin).toBe("https://stackgap.example");
  });

  it("is otherwise the host the request came to", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    sent = { host: "localhost:3207" };
    expect(await origin()).toBe("http://localhost:3207");
    expect(metadataBase().origin).toBe("http://localhost:3000");
  });

  it("believes forwarded headers only behind a trusted proxy", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    sent = {
      host: "app:3000",
      "x-forwarded-host": "stackgap.example",
      "x-forwarded-proto": "https",
    };
    vi.stubEnv("TRUST_PROXY", "");
    expect(await origin()).toBe("http://app:3000");
    vi.stubEnv("TRUST_PROXY", "1");
    expect(await origin()).toBe("https://stackgap.example");
  });
});
