import type { IncidentModel } from "../model.js";
import type { IncidentStateType } from "../state.js";

export function createDiagnoseNode(model: IncidentModel) {
  return async (state: IncidentStateType): Promise<Partial<IncidentStateType>> => {
    if (!state.currentException) return { status: "failed", error: "诊断节点缺少currentException" };
    const attempt = state.diagnosticAttempts + 1;
    const result = await model.diagnose({ exception: state.currentException, evidence: state.evidence, attempt, maxAttempts: state.maxDiagnosticAttempts });
    return {
      diagnosticAttempts: attempt,
      hypotheses: result.hypotheses,
      investigationPlan: result.investigationPlan,
      diagnosticReport: result.report,
      status: result.diagnosisComplete
        ? (state.reviewRequired ? "waiting_review" : "reviewing")
        : attempt >= state.maxDiagnosticAttempts ? "notifying" : "tracing",
      events: [{ id: crypto.randomUUID(), workflowId: state.workflowId, type: result.diagnosisComplete ? "diagnose.completed" : "diagnose.plan_created", node: "diagnose", message: result.diagnosisComplete ? "诊断报告已生成" : `已生成${result.investigationPlan.length}项调查计划`, timestamp: new Date().toISOString(), data: result }],
    };
  };
}

export function routeAfterDiagnose(state: IncidentStateType) {
  if (state.diagnosticReport) return "review";
  if (state.diagnosticAttempts >= state.maxDiagnosticAttempts) return "notify";
  return "trace";
}
