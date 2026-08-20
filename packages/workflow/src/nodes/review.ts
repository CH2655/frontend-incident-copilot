import { interrupt } from "@langchain/langgraph";
import type { ReviewRequest } from "@fic/domain";
import type { IncidentStateType } from "../state.js";

export function createReviewNode() {
  return async (state: IncidentStateType): Promise<Partial<IncidentStateType>> => {
    if (!state.diagnosticReport || !state.currentException) {
      return { status: "notifying" };
    }
    if (!state.reviewRequired) {
      return {
        reviewDecision: "approved",
        status: "notifying",
        events: [{
          id: crypto.randomUUID(), workflowId: state.workflowId, type: "review.auto_approved", node: "review",
          message: "演示模式已自动批准诊断报告", timestamp: new Date().toISOString(),
        }],
      };
    }
    const result = interrupt<ReviewRequest, ReviewRequest>({
      decision: "approved",
      comment: "请审核诊断结论和建议动作",
    });
    return {
      reviewDecision: result.decision,
      reviewComment: result.comment,
      status: "notifying",
      events: [{
        id: crypto.randomUUID(), workflowId: state.workflowId, type: `review.${result.decision}`, node: "review",
        message: result.decision === "approved" ? "诊断报告已通过人工审核" : "诊断报告被驳回，不发送外部通知",
        timestamp: new Date().toISOString(), data: result,
      }],
    };
  };
}

export function routeAfterReview() {
  return "notify";
}
