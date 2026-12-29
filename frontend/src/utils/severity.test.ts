import { describe, expect, it } from "vitest";
import { getRiskSeverity } from "./severity";
describe("getRiskSeverity", () => {
  it("matches the spec bands", () => {
    expect([0, 30, 31, 60, 61, 80, 81, 100].map(getRiskSeverity)).toEqual(["LOW", "LOW", "MEDIUM", "MEDIUM", "HIGH", "HIGH", "CRITICAL", "CRITICAL"]);
  });
});
