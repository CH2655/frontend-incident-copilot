import type { DiagnosticEvidence, DiagnosticReport, FilterResult, ProcessedException } from "@fic/domain";
import type { EvaluationCase } from "./dataset.js";

export type ScoreName =
  | "filterDecision"
  | "category"
  | "owner"
  | "outcome"
  | "diagnosisComplete"
  | "rootCauseKeywordRecall"
  | "actionKeywordRecall"
  | "evidenceCoverage"
  | "evidenceCitationValidity"
  | "confidenceRange";

export interface EvaluationObservation {
  filterResult: FilterResult | null;
  processed: ProcessedException | null;
  evidence: DiagnosticEvidence[];
  durationMs: number;
}

export interface CaseEvaluationResult {
  caseId: string;
  family: EvaluationCase["family"];
  description: string;
  error?: string;
  passed: boolean;
  score: number;
  durationMs: number;
  scores: Record<ScoreName, number | null>;
  actual: {
    shouldProcess?: boolean;
    category?: string;
    owner?: string;
    outcome?: string;
    diagnosisComplete?: boolean;
    confidence?: number;
    probableRootCause?: string;
    citedEvidenceIds: string[];
  };
}

export function scoreEvaluationFailure(testCase: EvaluationCase, durationMs: number, error: unknown): CaseEvaluationResult {
  const { expected } = testCase;
  const scores: Record<ScoreName, number | null> = {
    filterDecision: 0,
    category: 0,
    owner: 0,
    outcome: 0,
    diagnosisComplete: expected.diagnosisComplete === undefined ? null : 0,
    rootCauseKeywordRecall: expected.rootCauseKeywords.length > 0 ? 0 : null,
    actionKeywordRecall: expected.actionKeywords.length > 0 ? 0 : null,
    evidenceCoverage: expected.requiredEvidenceTypes.length > 0 ? 0 : null,
    evidenceCitationValidity: expected.shouldProcess ? 0 : null,
    confidenceRange: expected.minConfidence !== undefined || expected.maxConfidence !== undefined ? 0 : null,
  };
  return {
    caseId: testCase.id,
    family: testCase.family,
    description: testCase.description,
    error: error instanceof Error ? error.message : String(error),
    passed: false,
    score: 0,
    durationMs,
    scores,
    actual: { citedEvidenceIds: [] },
  };
}

export interface EvaluationSummary {
  modelProvider: string;
  datasetVersion: string;
  generatedAt: string;
  modelInvocations: number;
  totalCases: number;
  passedCases: number;
  passRate: number;
  overallScore: number;
  averageDurationMs: number;
  brierScore: number | null;
  metrics: Record<ScoreName, number | null>;
  results: CaseEvaluationResult[];
}

function normalize(value: string) {
  return value.toLocaleLowerCase().replaceAll(/\s+/g, "");
}

function keywordRecall(text: string | undefined, keywords: string[]) {
  if (keywords.length === 0) return null;
  const normalized = normalize(text ?? "");
  return keywords.filter((keyword) => normalized.includes(normalize(keyword))).length / keywords.length;
}

function average(values: Array<number | null | undefined>) {
  const applicable = values.filter((value): value is number => typeof value === "number");
  return applicable.length > 0 ? applicable.reduce((sum, value) => sum + value, 0) / applicable.length : null;
}

function reportCitations(report: DiagnosticReport | null | undefined) {
  if (!report) return [];
  return [...new Set(report.hypotheses.flatMap((hypothesis) => [
    ...hypothesis.supportingEvidenceIds,
    ...hypothesis.contradictingEvidenceIds,
  ]))];
}

export function scoreEvaluationCase(testCase: EvaluationCase, observation: EvaluationObservation): CaseEvaluationResult {
  const { expected } = testCase;
  const report = observation.processed?.report;
  const citations = reportCitations(report);
  const evidenceIds = new Set(observation.evidence.map((item) => item.id));
  const evidenceTypes = new Set(observation.evidence.map((item) => item.type));
  const actionText = report?.recommendedActions.map((action) => `${action.title} ${action.description}`).join("\n");
  const confidenceInRange = report && (expected.minConfidence !== undefined || expected.maxConfidence !== undefined)
    ? Number(
      (expected.minConfidence === undefined || report.confidence >= expected.minConfidence)
      && (expected.maxConfidence === undefined || report.confidence <= expected.maxConfidence),
    )
    : null;
  const groundedness = citations.length > 0
    ? citations.filter((id) => evidenceIds.has(id)).length / citations.length
    : report?.diagnosisComplete === true ? 0 : null;

  const scores: Record<ScoreName, number | null> = {
    filterDecision: Number(observation.filterResult?.shouldProcess === expected.shouldProcess),
    category: Number(observation.filterResult?.category === expected.category),
    owner: Number(observation.filterResult?.owner === expected.owner),
    outcome: Number(observation.processed?.outcome === expected.outcome),
    diagnosisComplete: expected.diagnosisComplete === undefined ? null : Number(report?.diagnosisComplete === expected.diagnosisComplete),
    rootCauseKeywordRecall: keywordRecall(report?.probableRootCause, expected.rootCauseKeywords),
    actionKeywordRecall: keywordRecall(actionText, expected.actionKeywords),
    evidenceCoverage: expected.requiredEvidenceTypes.length === 0
      ? null
      : expected.requiredEvidenceTypes.filter((type) => evidenceTypes.has(type)).length / expected.requiredEvidenceTypes.length,
    evidenceCitationValidity: groundedness,
    confidenceRange: confidenceInRange,
  };
  const score = average(Object.values(scores)) ?? 0;

  return {
    caseId: testCase.id,
    family: testCase.family,
    description: testCase.description,
    passed: score === 1,
    score,
    durationMs: observation.durationMs,
    scores,
    actual: {
      shouldProcess: observation.filterResult?.shouldProcess,
      category: observation.filterResult?.category,
      owner: observation.filterResult?.owner,
      outcome: observation.processed?.outcome,
      diagnosisComplete: report?.diagnosisComplete,
      confidence: report?.confidence,
      probableRootCause: report?.probableRootCause,
      citedEvidenceIds: citations,
    },
  };
}

export function summarizeEvaluation(modelProvider: string, results: CaseEvaluationResult[], modelInvocations = 0, datasetVersion = "golden-v1"): EvaluationSummary {
  const scoreNames: ScoreName[] = [
    "filterDecision", "category", "owner", "outcome", "diagnosisComplete",
    "rootCauseKeywordRecall", "actionKeywordRecall", "evidenceCoverage",
    "evidenceCitationValidity", "confidenceRange",
  ];
  const calibrationCases = results.filter((result) => (
    result.actual.diagnosisComplete !== undefined && result.actual.confidence !== undefined
  ));
  const brierScore = average(calibrationCases.map((result) => {
    const expected = result.scores.diagnosisComplete === 1 ? Number(result.actual.diagnosisComplete) : Number(!result.actual.diagnosisComplete);
    return (result.actual.confidence! - expected) ** 2;
  }));

  return {
    modelProvider,
    datasetVersion,
    generatedAt: new Date().toISOString(),
    modelInvocations,
    totalCases: results.length,
    passedCases: results.filter((result) => result.passed).length,
    passRate: results.length > 0 ? results.filter((result) => result.passed).length / results.length : 0,
    overallScore: average(results.map((result) => result.score)) ?? 0,
    averageDurationMs: average(results.map((result) => result.durationMs)) ?? 0,
    brierScore,
    metrics: Object.fromEntries(scoreNames.map((name) => [name, average(results.map((result) => result.scores[name]))])) as Record<ScoreName, number | null>,
    results,
  };
}

export function formatEvaluationReport(summary: EvaluationSummary) {
  const percent = (value: number | null) => value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
  const lines = [
    `# Agent Evaluation · ${summary.datasetVersion}`,
    "",
    `- Model: ${summary.modelProvider}`,
    `- Cases: ${summary.totalCases}`,
    `- Logical model invocations: ${summary.modelInvocations}`,
    `- Strict pass rate: ${percent(summary.passRate)}`,
    `- Overall score: ${percent(summary.overallScore)}`,
    `- Evidence citation validity: ${percent(summary.metrics.evidenceCitationValidity)}`,
    `- Average latency: ${summary.averageDurationMs.toFixed(0)}ms`,
    `- Brier score: ${summary.brierScore?.toFixed(3) ?? "N/A"}`,
    "",
    "| Case | Family | Score | Status |",
    "| --- | --- | ---: | --- |",
    ...summary.results.map((result) => `| ${result.caseId} | ${result.family} | ${percent(result.score)} | ${result.passed ? "PASS" : "CHECK"} |`),
  ];
  return lines.join("\n");
}
