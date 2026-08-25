import { describe, expect, it } from "vitest";
import { DiagnosticReportSchema, type DiagnosisDecision, type DiagnosticEvidence } from "@fic/domain";
import { mockExceptions } from "@fic/providers";
import { validateDiagnosisDecision } from "@fic/workflow";

const exception = mockExceptions[0]!;

describe("model output contract", () => {
  it("rejects a completed report without a probable root cause", () => {
    const result = DiagnosticReportSchema.safeParse({
      exceptionId: exception.id,
      summary: "summary",
      impact: "impact",
      confidence: 0.9,
      diagnosisComplete: true,
      hypotheses: [],
      recommendedActions: [],
      generatedAt: new Date().toISOString(),
    });
    expect(result.success).toBe(false);
  });

  it("requires an investigation plan before diagnosing without evidence", () => {
    const decision = { diagnosisComplete: true, hypotheses: [], investigationPlan: [], report: null } as DiagnosisDecision;
    expect(() => validateDiagnosisDecision({ exception, evidence: [], attempt: 1, maxAttempts: 3 }, decision)).toThrow("首次诊断必须先生成调查计划");
  });

  it("rejects citations that were not produced by Trace", () => {
    const evidence: DiagnosticEvidence[] = [{
      id: "ev-real",
      requestId: "request-1",
      type: "source_code",
      source: "git",
      summary: "source",
      content: {},
      collectedAt: new Date().toISOString(),
    }];
    const decision = {
      diagnosisComplete: false,
      hypotheses: [{ cause: "unknown", confidence: 0.3, reasoning: "insufficient", supportingEvidenceIds: ["ev-invented"], contradictingEvidenceIds: [] }],
      investigationPlan: [],
      report: null,
    } as DiagnosisDecision;
    expect(() => validateDiagnosisDecision({ exception, evidence, attempt: 2, maxAttempts: 3 }, decision)).toThrow("ev-invented");
  });
});
