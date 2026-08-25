import { z } from "zod";

export const SeveritySchema = z.enum(["P0", "P1", "P2", "P3"]);
export type Severity = z.infer<typeof SeveritySchema>;

export const ExceptionCategorySchema = z.enum([
  "runtime_error",
  "white_screen",
  "api_error",
  "resource_error",
  "performance",
  "unknown",
]);
export type ExceptionCategory = z.infer<typeof ExceptionCategorySchema>;

export const OwnerSchema = z.enum([
  "frontend",
  "backend",
  "infrastructure",
  "unknown",
]);
export type Owner = z.infer<typeof OwnerSchema>;

export const FrontendExceptionSchema = z.object({
  id: z.string(),
  fingerprint: z.string(),
  type: z.string(),
  message: z.string(),
  stack: z.string().optional(),
  pageUrl: z.string(),
  release: z.string(),
  previousRelease: z.string().optional(),
  environment: z.enum(["development", "testing", "production"]),
  severity: SeveritySchema,
  status: z.enum(["pending", "resolved", "ignored"]),
  occurredAt: z.string(),
  occurrenceCount: z.number().int().nonnegative(),
  affectedUsers: z.number().int().nonnegative(),
  browser: z.string().optional(),
  operatingSystem: z.string().optional(),
  userId: z.string().optional(),
  sessionId: z.string().optional(),
  traceId: z.string().optional(),
  projectId: z.string().default("frontend-web"),
  issueId: z.string().optional(),
  tags: z.record(z.string(), z.string()).default({}),
});
export type FrontendException = z.infer<typeof FrontendExceptionSchema>;

export const FilterResultSchema = z.object({
  shouldProcess: z.boolean(),
  category: ExceptionCategorySchema,
  owner: OwnerSchema,
  priority: SeveritySchema,
  confidence: z.number().min(0).max(1),
  needsMoreContext: z.boolean(),
  reason: z.string(),
  matchedSignals: z.array(z.string()),
});
export type FilterResult = z.infer<typeof FilterResultSchema>;

export const InvestigationTypeSchema = z.enum([
  "source_map",
  "breadcrumbs",
  "network",
  "source_code",
  "git_diff",
  "release",
]);

export const InvestigationRequestSchema = z.object({
  id: z.string(),
  type: InvestigationTypeSchema,
  reason: z.string(),
  parameters: z.object({
    filePath: z.string().optional(),
  }),
});
export type InvestigationRequest = z.infer<typeof InvestigationRequestSchema>;

export const EvidenceTypeSchema = z.enum([
  "source_location",
  "breadcrumb",
  "network_request",
  "source_code",
  "git_change",
  "release",
  "collection_error",
]);

export const DiagnosticEvidenceSchema = z.object({
  id: z.string(),
  requestId: z.string(),
  type: EvidenceTypeSchema,
  source: z.string(),
  summary: z.string(),
  content: z.unknown(),
  collectedAt: z.string(),
});
export type DiagnosticEvidence = z.infer<typeof DiagnosticEvidenceSchema>;

export const DiagnosisHypothesisSchema = z.object({
  cause: z.string(),
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
  supportingEvidenceIds: z.array(z.string()),
  contradictingEvidenceIds: z.array(z.string()),
});
export type DiagnosisHypothesis = z.infer<typeof DiagnosisHypothesisSchema>;

export const RecommendedActionSchema = z.object({
  title: z.string(),
  description: z.string(),
  risk: z.enum(["low", "medium", "high"]),
});

export const DiagnosticReportSchema = z.object({
  exceptionId: z.string(),
  summary: z.string(),
  impact: z.string(),
  probableRootCause: z.string().optional(),
  confidence: z.number().min(0).max(1),
  diagnosisComplete: z.boolean(),
  uncertaintyReason: z.string().optional(),
  hypotheses: z.array(DiagnosisHypothesisSchema),
  recommendedActions: z.array(RecommendedActionSchema),
  generatedAt: z.string(),
}).superRefine((report, context) => {
  if (report.diagnosisComplete && !report.probableRootCause?.trim()) {
    context.addIssue({ code: "custom", path: ["probableRootCause"], message: "诊断完成时必须提供明确根因" });
  }
  if (!report.diagnosisComplete && !report.uncertaintyReason?.trim()) {
    context.addIssue({ code: "custom", path: ["uncertaintyReason"], message: "诊断未完成时必须说明证据缺口" });
  }
});
export type DiagnosticReport = z.infer<typeof DiagnosticReportSchema>;

export const DiagnosisDecisionSchema = z.object({
  diagnosisComplete: z.boolean(),
  hypotheses: z.array(DiagnosisHypothesisSchema),
  investigationPlan: z.array(InvestigationRequestSchema),
  report: DiagnosticReportSchema.nullable(),
});
export type DiagnosisDecision = z.infer<typeof DiagnosisDecisionSchema>;

export const ReviewDecisionSchema = z.enum(["pending", "approved", "rejected"]);
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;

export const DataSourceModeSchema = z.enum(["mock", "live"]);
export type DataSourceMode = z.infer<typeof DataSourceModeSchema>;

export const WorkflowStatusSchema = z.enum([
  "idle",
  "filtering",
  "diagnosing",
  "tracing",
  "waiting_review",
  "reviewing",
  "notifying",
  "completed",
  "failed",
]);
export type WorkflowStatus = z.infer<typeof WorkflowStatusSchema>;

export const ProcessedExceptionSchema = z.object({
  exception: FrontendExceptionSchema,
  outcome: z.enum(["diagnosed", "ignored", "transferred", "rejected", "failed"]),
  reason: z.string(),
  report: DiagnosticReportSchema.nullable(),
  processedAt: z.string(),
});
export type ProcessedException = z.infer<typeof ProcessedExceptionSchema>;

export interface WorkflowEvent {
  id: string;
  workflowId: string;
  type: string;
  node?: "filter" | "diagnose" | "trace" | "review" | "notify";
  message: string;
  timestamp: string;
  data?: unknown;
}

export interface WorkflowSnapshot {
  workflowId: string;
  status: WorkflowStatus;
  currentException: FrontendException | null;
  processedExceptions: ProcessedException[];
  events: WorkflowEvent[];
  startedAt: string;
  completedAt?: string;
  error?: string;
  reviewDecision?: ReviewDecision;
  reviewComment?: string;
  filterResult?: FilterResult | null;
  diagnosticReport?: DiagnosticReport | null;
  evidence?: DiagnosticEvidence[];
}

export const SentryWebhookEnvelopeSchema = z.object({
  action: z.string().optional(),
  installation: z.unknown().optional(),
  actor: z.unknown().optional(),
  data: z.object({
    issue: z.record(z.string(), z.unknown()).optional(),
    event: z.record(z.string(), z.unknown()).optional(),
  }).passthrough().optional(),
  issue: z.record(z.string(), z.unknown()).optional(),
  event: z.record(z.string(), z.unknown()).optional(),
  triggered_rule: z.string().optional(),
  triggered_rule_url: z.string().optional(),
}).passthrough();
export type SentryWebhookEnvelope = z.infer<typeof SentryWebhookEnvelopeSchema>;

export const ReviewRequestSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().max(1000).optional(),
  rootCauseCorrect: z.boolean().optional(),
  evidenceSufficient: z.boolean().optional(),
  recommendationActionable: z.boolean().optional(),
  correctedOwner: OwnerSchema.optional(),
  correctedRootCause: z.string().max(2000).optional(),
  rejectionReason: z.enum([
    "incorrect_root_cause",
    "insufficient_evidence",
    "wrong_owner",
    "unactionable_recommendation",
    "missing_context",
    "security_risk",
    "other",
  ]).optional(),
  reviewer: z.string().max(100).optional(),
});
export type ReviewRequest = z.infer<typeof ReviewRequestSchema>;

export const ReviewRecordSchema = ReviewRequestSchema.extend({
  id: z.string(),
  workflowId: z.string(),
  exceptionId: z.string().optional(),
  reviewedAt: z.string(),
});
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>;
