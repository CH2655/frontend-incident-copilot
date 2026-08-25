import { describe, expect, it } from "vitest";
import type { ReviewRecord, WorkflowSnapshot } from "@fic/domain";
import { calculateReviewMetrics } from "../apps/api/src/review-metrics.js";

describe("review metrics", () => {
  it("separates workflow completion from structured review quality", () => {
    const workflows = [
      { status: "completed" },
      { status: "completed" },
      { status: "failed" },
      { status: "waiting_review" },
    ] as WorkflowSnapshot[];
    const reviews = [
      {
        id: "review-1",
        workflowId: "wf-1",
        decision: "approved",
        rootCauseCorrect: true,
        evidenceSufficient: true,
        recommendationActionable: true,
        reviewedAt: "2026-08-24T00:00:00.000Z",
      },
      {
        id: "review-2",
        workflowId: "wf-2",
        decision: "rejected",
        rootCauseCorrect: false,
        recommendationActionable: false,
        correctedRootCause: "接口契约变更",
        reviewedAt: "2026-08-24T00:01:00.000Z",
      },
    ] satisfies ReviewRecord[];

    const metrics = calculateReviewMetrics(workflows, reviews);

    expect(metrics.workflowCompletionRate).toBe(0.5);
    expect(metrics.approvalRate).toBe(0.5);
    expect(metrics.rootCauseAccuracy).toBe(0.5);
    expect(metrics.evidenceSufficiencyRate).toBe(1);
    expect(metrics.recommendationActionableRate).toBe(0.5);
    expect(metrics.humanCorrectionRate).toBe(0.5);
  });

  it("returns null rates when no review has evaluated a dimension", () => {
    const metrics = calculateReviewMetrics([], []);
    expect(metrics.workflowCompletionRate).toBeNull();
    expect(metrics.approvalRate).toBeNull();
    expect(metrics.rootCauseAccuracy).toBeNull();
  });
});
