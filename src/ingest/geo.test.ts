import { describe, expect, it } from "vitest";
import { saysRemote } from "./geo";


describe("remote written plainly in a title or a location", () => {
  it.each([
    "Senior Software Engineer - Cloud Infrastructure - (US Remote)",
    "Engineering Director (100% Remote within Spain)",
    "Database Support Engineer (AMERICAS - Remote)",
    "Infra Agent Systems Remote India",
    "Data Scientist (Remoto)",
    "Integrationsarkitekt (distans)",
    "US-GA-Remote",
    "New York, NY or Remote",
    "Canada (Remote); Toronto (Hybrid); United States (Remote)",
  ])("is seen in: %s", (value) => {
    expect(saysRemote(value)).toBe(true);
  });

  it.each([
    "Tech Lead - Remote Assist, Robotaxi",
    "Remote Sensing Engineer",
    "Remote-Control Systems Engineer",
    "Backend Engineer (Hybrid/Remote)",
    "London, hybrid or remote",
    "Developer, no remote",
    "Senior Projektledare (50% distans)",
    "Distributed Systems Engineer",
  ])("is not seen in: %s", (value) => {
    expect(saysRemote(value)).toBe(false);
  });
});
