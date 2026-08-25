import { DiagnosticEvidenceSchema, FilterResultSchema } from "@fic/domain";
import type { DiagnosticEvidence } from "@fic/domain";
import { createMockProviderRegistry } from "@fic/providers";
import { createIncidentGraph, createInitialState } from "@fic/workflow";
import type { IncidentModel } from "@fic/workflow";
import { goldenEvaluationCases, type EvaluationCase } from "./dataset.js";
import { scoreEvaluationCase, summarizeEvaluation } from "./scorer.js";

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
}): Promise<ReturnType<typeof summarizeEvaluation>> {
  const testCases = options.cases ?? goldenEvaluationCases;
  const results = [];
  for (const [index, testCase] of testCases.entries()) {
    const providers = createMockProviderRegistry();
    const graph = createIncidentGraph(providers, model);
    const workflowId = `eval-${index}-${testCase.id}`;
    const startedAt = performance.now();
    const state = await graph.invoke(createInitialState(workflowId, [testCase.exception]), {
      configurable: { thread_id: workflowId },
      recursionLimit: 30,
    });
    const durationMs = performance.now() - startedAt;
    const evidence: DiagnosticEvidence[] = extractEvidence(state.events);
    const filterResult = extractFilterResult(state.events);
    const processed = state.processedExceptions[0] ?? null;
    results.push(scoreEvaluationCase(testCase, { filterResult, processed, evidence, durationMs }));
  }
  return summarizeEvaluation(options.modelProvider, results);
}
