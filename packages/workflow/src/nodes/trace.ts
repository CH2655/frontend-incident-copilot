import type { ProviderRegistry } from "@fic/providers";
import type { DiagnosticEvidence } from "@fic/domain";
import type { IncidentStateType } from "../state.js";

export function createTraceNode(providers: ProviderRegistry) {
  return async (state: IncidentStateType): Promise<Partial<IncidentStateType>> => {
    if (!state.currentException) return { status: "failed", error: "调查节点缺少currentException" };
    const collected: DiagnosticEvidence[] = [];
    for (const request of state.investigationPlan) {
      try {
        collected.push(...await providers.collect(state.currentException, request));
      } catch (error) {
        collected.push({ id: `ev-error-${request.id}`, requestId: request.id, type: "collection_error", source: request.type, summary: "证据获取失败", content: error instanceof Error ? error.message : String(error), collectedAt: new Date().toISOString() });
      }
    }
    return {
      evidence: [...state.evidence, ...collected],
      investigationPlan: [],
      status: "diagnosing",
      events: [{ id: crypto.randomUUID(), workflowId: state.workflowId, type: "trace.completed", node: "trace", message: `已收集${collected.length}条证据`, timestamp: new Date().toISOString(), data: collected }],
    };
  };
}
