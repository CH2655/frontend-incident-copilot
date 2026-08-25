import type { DiagnosticReport, ProcessedException } from "@fic/domain";
import type { ProviderRegistry } from "@fic/providers";
import type { IncidentStateType } from "../state.js";

export function createNotifyNode(providers: ProviderRegistry) {
  return async (state: IncidentStateType): Promise<Partial<IncidentStateType>> => {
    const current = state.currentException;
    if (!current) return { status: "completed", completedAt: new Date().toISOString() };
    let report: DiagnosticReport | null = state.diagnosticReport;
    let outcome: ProcessedException["outcome"] = "diagnosed";
    let reason = report?.probableRootCause ?? report?.uncertaintyReason ?? "诊断完成";
    if (!state.filterResult?.shouldProcess) {
      outcome = "ignored";
      reason = state.filterResult?.reason ?? "无需诊断";
    } else if (state.filterResult.owner !== "frontend" && !report?.diagnosisComplete) {
      outcome = "transferred";
      reason = `建议转交${state.filterResult.owner}方向：${state.filterResult.reason}`;
    }
    if (state.reviewDecision === "rejected") {
      outcome = "rejected";
      reason = state.reviewComment || "诊断报告未通过人工审核";
    }
    if (report && state.reviewDecision !== "rejected") await providers.notifications.send(report);
    const processed: ProcessedException = { exception: current, outcome, reason, report, processedAt: new Date().toISOString() };
    const hasRemainingExceptions = state.exceptions.length > 0;
    return {
      processedExceptions: [...state.processedExceptions, processed],
      currentException: null,
      filterResult: null,
      diagnosticReport: null,
      hypotheses: [],
      evidence: [],
      investigationPlan: [],
      reviewDecision: hasRemainingExceptions ? "pending" : state.reviewDecision,
      reviewComment: hasRemainingExceptions ? undefined : state.reviewComment,
      status: hasRemainingExceptions ? "filtering" : "completed",
      completedAt: hasRemainingExceptions ? undefined : new Date().toISOString(),
      events: [{ id: crypto.randomUUID(), workflowId: state.workflowId, type: "notify.completed", node: "notify", message: `${current.type} 已${outcome === "diagnosed" ? "生成报告并完成通知" : "完成分流"}`, timestamp: new Date().toISOString(), data: processed }],
    };
  };
}

export function routeAfterNotify(state: IncidentStateType) {
  return state.exceptions.length > 0 ? "filter" : "end";
}
