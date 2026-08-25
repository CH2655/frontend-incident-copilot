import type { ReviewRecord, WorkflowSnapshot } from "@fic/domain";

export interface ReviewMetrics {
  totalWorkflows: number;
  completedWorkflows: number;
  failedWorkflows: number;
  waitingReviewWorkflows: number;
  workflowCompletionRate: number | null;
  totalReviews: number;
  approvedReviews: number;
  rejectedReviews: number;
  approvalRate: number | null;
  rootCauseEvaluated: number;
  rootCauseCorrect: number;
  rootCauseAccuracy: number | null;
  evidenceEvaluated: number;
  evidenceSufficient: number;
  evidenceSufficiencyRate: number | null;
  recommendationEvaluated: number;
  recommendationActionable: number;
  recommendationActionableRate: number | null;
  humanCorrections: number;
  humanCorrectionRate: number | null;
}

function ratio(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : null;
}

export function calculateReviewMetrics(workflows: WorkflowSnapshot[], reviews: ReviewRecord[]): ReviewMetrics {
  const completedWorkflows = workflows.filter((workflow) => workflow.status === "completed").length;
  const failedWorkflows = workflows.filter((workflow) => workflow.status === "failed").length;
  const waitingReviewWorkflows = workflows.filter((workflow) => workflow.status === "waiting_review").length;
  const approvedReviews = reviews.filter((review) => review.decision === "approved").length;
  const rejectedReviews = reviews.filter((review) => review.decision === "rejected").length;
  const rootCauseReviews = reviews.filter((review) => review.rootCauseCorrect !== undefined);
  const evidenceReviews = reviews.filter((review) => review.evidenceSufficient !== undefined);
  const recommendationReviews = reviews.filter((review) => review.recommendationActionable !== undefined);
  const humanCorrections = reviews.filter((review) => review.correctedOwner || review.correctedRootCause).length;

  return {
    totalWorkflows: workflows.length,
    completedWorkflows,
    failedWorkflows,
    waitingReviewWorkflows,
    workflowCompletionRate: ratio(completedWorkflows, workflows.length),
    totalReviews: reviews.length,
    approvedReviews,
    rejectedReviews,
    approvalRate: ratio(approvedReviews, reviews.length),
    rootCauseEvaluated: rootCauseReviews.length,
    rootCauseCorrect: rootCauseReviews.filter((review) => review.rootCauseCorrect).length,
    rootCauseAccuracy: ratio(rootCauseReviews.filter((review) => review.rootCauseCorrect).length, rootCauseReviews.length),
    evidenceEvaluated: evidenceReviews.length,
    evidenceSufficient: evidenceReviews.filter((review) => review.evidenceSufficient).length,
    evidenceSufficiencyRate: ratio(evidenceReviews.filter((review) => review.evidenceSufficient).length, evidenceReviews.length),
    recommendationEvaluated: recommendationReviews.length,
    recommendationActionable: recommendationReviews.filter((review) => review.recommendationActionable).length,
    recommendationActionableRate: ratio(recommendationReviews.filter((review) => review.recommendationActionable).length, recommendationReviews.length),
    humanCorrections,
    humanCorrectionRate: ratio(humanCorrections, reviews.length),
  };
}
