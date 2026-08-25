import { describe, expect, it } from "vitest";
import { goldenEvaluationCases, runEvaluation } from "../packages/evals/src/index.js";
import { MockIncidentModel } from "@fic/workflow";

describe("agent golden evaluation", () => {
  it("runs the complete graph and exposes known classification gaps", async () => {
    const summary = await runEvaluation(new MockIncidentModel(), { modelProvider: "mock" });

    expect(summary.totalCases).toBe(goldenEvaluationCases.length);
    expect(summary.totalCases).toBe(10);
    expect(summary.modelInvocations).toBe(24);
    expect(summary.metrics.evidenceCitationValidity).toBe(1);
    expect(summary.results.find((item) => item.caseId === "order-null-guard-testing")?.passed).toBe(true);
    expect(summary.results.find((item) => item.caseId === "api-contract-production")?.scores.owner).toBe(0);
    expect(summary.overallScore).toBeGreaterThan(0.9);
    expect(summary.overallScore).toBeLessThan(1);
  });
});
