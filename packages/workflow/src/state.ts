import { Annotation } from "@langchain/langgraph";
import type {
  DiagnosticEvidence,
  DiagnosticReport,
  DiagnosisHypothesis,
  FilterResult,
  FrontendException,
  InvestigationRequest,
  ProcessedException,
  WorkflowEvent,
  WorkflowStatus,
  ReviewDecision,
} from "@fic/domain";

export const IncidentState = Annotation.Root({
  exceptions: Annotation<FrontendException[]>({ reducer: (_, update) => update, default: () => [] }),
  currentException: Annotation<FrontendException | null>({ reducer: (_, update) => update, default: () => null }),
  diagnosticReport: Annotation<DiagnosticReport | null>({ reducer: (_, update) => update, default: () => null }),
  status: Annotation<WorkflowStatus>({ reducer: (_, update) => update, default: () => "idle" }),
  filterResult: Annotation<FilterResult | null>({ reducer: (_, update) => update, default: () => null }),
  hypotheses: Annotation<DiagnosisHypothesis[]>({ reducer: (_, update) => update, default: () => [] }),
  investigationPlan: Annotation<InvestigationRequest[]>({ reducer: (_, update) => update, default: () => [] }),
  evidence: Annotation<DiagnosticEvidence[]>({ reducer: (_, update) => update, default: () => [] }),
  diagnosticAttempts: Annotation<number>({ reducer: (_, update) => update, default: () => 0 }),
  maxDiagnosticAttempts: Annotation<number>({ reducer: (_, update) => update, default: () => 3 }),
  processedExceptions: Annotation<ProcessedException[]>({ reducer: (_, update) => update, default: () => [] }),
  workflowId: Annotation<string>(),
  startedAt: Annotation<string>(),
  completedAt: Annotation<string | undefined>({ reducer: (_, update) => update, default: () => undefined }),
  error: Annotation<string | undefined>({ reducer: (_, update) => update, default: () => undefined }),
  reviewRequired: Annotation<boolean>({ reducer: (_, update) => update, default: () => false }),
  reviewDecision: Annotation<ReviewDecision>({ reducer: (_, update) => update, default: () => "pending" }),
  reviewComment: Annotation<string | undefined>({ reducer: (_, update) => update, default: () => undefined }),
  events: Annotation<WorkflowEvent[]>({ reducer: (current, update) => [...current, ...update], default: () => [] }),
});

export type IncidentStateType = typeof IncidentState.State;
