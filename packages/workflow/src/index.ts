import { END, MemorySaver, START, StateGraph } from "@langchain/langgraph";
import type { FrontendException } from "@fic/domain";
import type { ProviderRegistry } from "@fic/providers";
import { createIncidentModel, type IncidentModel } from "./model.js";
import { createDiagnoseNode, routeAfterDiagnose } from "./nodes/diagnose.js";
import { createFilterNode, routeAfterFilter } from "./nodes/filter.js";
import { createNotifyNode, routeAfterNotify } from "./nodes/notify.js";
import { createReviewNode, routeAfterReview } from "./nodes/review.js";
import { createTraceNode } from "./nodes/trace.js";
import { IncidentState, type IncidentStateType } from "./state.js";

export * from "./model.js";
export * from "./state.js";
export { Command } from "@langchain/langgraph";

export function createIncidentGraph(providers: ProviderRegistry, model: IncidentModel = createIncidentModel(), checkpointer: any = new MemorySaver()) {
  return new StateGraph(IncidentState)
    .addNode("filter", createFilterNode(model))
    .addNode("diagnose", createDiagnoseNode(model))
    .addNode("trace", createTraceNode(providers))
    .addNode("review", createReviewNode())
    .addNode("notify", createNotifyNode(providers))
    .addEdge(START, "filter")
    .addConditionalEdges("filter", routeAfterFilter, { diagnose: "diagnose", notify: "notify", end: END })
    .addConditionalEdges("diagnose", routeAfterDiagnose, { trace: "trace", review: "review", notify: "notify" })
    .addEdge("trace", "diagnose")
    .addConditionalEdges("review", routeAfterReview, { notify: "notify" })
    .addConditionalEdges("notify", routeAfterNotify, { filter: "filter", end: END })
    .compile({ checkpointer });
}

export function createInitialState(workflowId: string, exceptions: FrontendException[], options: { reviewRequired?: boolean } = {}): IncidentStateType {
  return {
    workflowId,
    exceptions,
    currentException: null,
    diagnosticReport: null,
    status: "idle",
    filterResult: null,
    hypotheses: [],
    investigationPlan: [],
    evidence: [],
    diagnosticAttempts: 0,
    maxDiagnosticAttempts: 3,
    processedExceptions: [],
    startedAt: new Date().toISOString(),
    completedAt: undefined,
    error: undefined,
    reviewRequired: options.reviewRequired ?? false,
    reviewDecision: "pending",
    reviewComment: undefined,
    events: [{ id: crypto.randomUUID(), workflowId, type: "workflow.started", message: `工作流已启动，共${exceptions.length}条异常`, timestamp: new Date().toISOString() }],
  };
}
