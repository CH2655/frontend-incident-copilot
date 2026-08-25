import type { IncidentModel } from "../model.js";
import type { IncidentStateType } from "../state.js";
import type { FilterResult } from "@fic/domain";

const severityRank = { P0: 0, P1: 1, P2: 2, P3: 3 } as const;
const frontendPatterns = ["TypeError", "ReferenceError", "ChunkLoadError", "UnhandledPromiseRejection", "Script error"];

function event(state: IncidentStateType, type: string, message: string, data?: unknown) {
  return [{ id: crypto.randomUUID(), workflowId: state.workflowId, type, node: "filter" as const, message, timestamp: new Date().toISOString(), data }];
}

export function createFilterNode(model: IncidentModel) {
  return async (state: IncidentStateType): Promise<Partial<IncidentStateType>> => {
    const candidates = state.exceptions
      .filter((item) => item.status === "pending")
      .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.affectedUsers - a.affectedUsers);
    const selected = candidates[0];
    if (!selected) {
      return { currentException: null, status: "completed", completedAt: new Date().toISOString(), events: event(state, "filter.empty", "没有剩余待处理异常") };
    }
    const remaining = state.exceptions.filter((item) => item.id !== selected.id);
    if (selected.environment !== "production" || selected.status !== "pending") {
      const filterResult: FilterResult = { shouldProcess: false, category: "unknown", owner: "unknown", priority: selected.severity, confidence: 1, needsMoreContext: false, reason: "非生产环境或异常已结束", matchedSignals: [] };
      return { exceptions: remaining, currentException: selected, filterResult, status: "notifying", events: event(state, "filter.ignored", "规则过滤：无需诊断", filterResult) };
    }
    const signals = frontendPatterns.filter((pattern) => `${selected.type} ${selected.message}`.includes(pattern));
    const result = await model.classify(selected, signals);
    return {
      exceptions: remaining,
      currentException: selected,
      filterResult: result,
      diagnosticReport: null,
      hypotheses: [],
      investigationPlan: [],
      evidence: [],
      diagnosticAttempts: 0,
      status: result.shouldProcess ? "diagnosing" : "notifying",
      events: event(state, "filter.completed", `${selected.type} 已完成智能分诊`, result),
    };
  };
}

export function routeAfterFilter(state: IncidentStateType) {
  if (!state.currentException) return "end";
  if (state.filterResult?.shouldProcess) return "diagnose";
  return "notify";
}
