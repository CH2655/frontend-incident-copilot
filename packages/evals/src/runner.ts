import { DiagnosticEvidenceSchema, FilterResultSchema } from "@fic/domain";
import type { DiagnosticEvidence } from "@fic/domain";
import { createMockProviderRegistry } from "@fic/providers";
import { createIncidentGraph, createInitialState } from "@fic/workflow";
import type { IncidentModel } from "@fic/workflow";
import { goldenEvaluationCases, type EvaluationCase } from "./dataset.js";
import { scoreEvaluationCase, scoreEvaluationFailure, summarizeEvaluation } from "./scorer.js";

function extractEvidence(events: Array<{ type: string; data?: unknown }>) {
  return events
    .filter((event) => event.type === "trace.completed" && Array.isArray(event.data))
    .flatMap((event) => (event.data as unknown[]).flatMap((item) => {
      const parsed = DiagnosticEvidenceSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }));
}

function extractFilterResult(events: Array<{ type: string; data?: unknown }>) {
  const event = events.find((item) => item.type === "filter.completed" || item.type === "filter.ignored");
  const parsed = FilterResultSchema.safeParse(event?.data);
  return parsed.success ? parsed.data : null;
}

export async function runEvaluation(model: IncidentModel, options: {
  modelProvider: string;
  cases?: EvaluationCase[];
  datasetVersion?: string;
  onCaseComplete?: (result: ReturnType<typeof scoreEvaluationCase>, completed: number, total: number) => void;
}): Promise<ReturnType<typeof summarizeEvaluation>> {
  const testCases = options.cases ?? goldenEvaluationCases;
  const results = [];
  let modelInvocations = 0;
  const countedModel: IncidentModel = {
    classify: (...args) => { modelInvocations += 1; return model.classify(...args); },
    diagnose: (...args) => { modelInvocations += 1; return model.diagnose(...args); },
  };
  for (const [index, testCase] of testCases.entries()) {
    const providers = createMockProviderRegistry();
    const graph = createIncidentGraph(providers, countedModel);
    const workflowId = `eval-${index}-${testCase.id}`;
    const startedAt = performance.now();
    let result;
    try {
      const state = await graph.invoke(createInitialState(workflowId, [testCase.exception]), {
        configurable: { thread_id: workflowId },
        recursionLimit: 30,
      });
      const durationMs = performance.now() - startedAt;
      const evidence: DiagnosticEvidence[] = extractEvidence(state.events);
      const filterResult = extractFilterResult(state.events);
      const processed = state.processedExceptions[0] ?? null;
      result = scoreEvaluationCase(testCase, { filterResult, processed, evidence, durationMs });
    } catch (error) {
      result = scoreEvaluationFailure(testCase, performance.now() - startedAt, error);
    }
    results.push(result);
    options.onCaseComplete?.(result, index + 1, testCases.length);
  }
  return summarizeEvaluation(options.modelProvider, results, modelInvocations, options.datasetVersion);
}
