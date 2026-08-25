import { describe, expect, it } from "vitest";
import { createMockProviderRegistry } from "@fic/providers";
import { Command, createIncidentGraph, createInitialState, MockIncidentModel } from "@fic/workflow";

describe("frontend incident workflow", () => {
  it("完成Filter → Diagnose → Trace → Diagnose → Notify闭环", async () => {
    const providers = createMockProviderRegistry();
    const [exception] = await providers.exceptions.listPending();
    expect(exception).toBeDefined();
    const graph = createIncidentGraph(providers, new MockIncidentModel());
    const state = await graph.invoke(createInitialState("test-workflow", [exception!]), {
      configurable: { thread_id: "test-workflow" },
      recursionLimit: 30,
    });

    expect(state.status).toBe("completed");
    expect(state.processedExceptions).toHaveLength(1);
    expect(state.processedExceptions[0]?.outcome).toBe("diagnosed");
    expect(state.processedExceptions[0]?.report?.diagnosisComplete).toBe(true);
    expect(state.processedExceptions[0]?.report?.hypotheses[0]?.supportingEvidenceIds.length).toBeGreaterThan(0);
    expect(state.events.map((event) => event.type)).toEqual(expect.arrayContaining([
      "filter.completed",
      "diagnose.plan_created",
      "trace.completed",
      "diagnose.completed",
      "notify.completed",
    ]));
  });

  it("连续处理多条异常且为证据不足场景降级", async () => {
    const providers = createMockProviderRegistry();
    const exceptions = await providers.exceptions.listPending();
    const graph = createIncidentGraph(providers, new MockIncidentModel());
    const state = await graph.invoke(createInitialState("test-multiple", exceptions), {
      configurable: { thread_id: "test-multiple" },
      recursionLimit: 60,
    });

    expect(state.status).toBe("completed");
    expect(state.processedExceptions).toHaveLength(exceptions.length);
    const scriptError = state.processedExceptions.find((item) => item.exception.id === "evt-script-error");
    expect(scriptError?.outcome).toBe("transferred");
  });

  it("shouldProcess为true时即使责任方未知也继续取证", async () => {
    const providers = createMockProviderRegistry();
    const [exception] = await providers.exceptions.listPending();
    const model = new MockIncidentModel();
    model.classify = async (input, ruleSignals) => ({
      ...await new MockIncidentModel().classify(input, ruleSignals),
      owner: "unknown",
      needsMoreContext: true,
    });
    const graph = createIncidentGraph(providers, model);
    const state = await graph.invoke(createInitialState("test-unknown-owner", [exception!]), {
      configurable: { thread_id: "test-unknown-owner" },
      recursionLimit: 30,
    });

    expect(state.events.map((event) => event.type)).toEqual(expect.arrayContaining([
      "diagnose.plan_created",
      "trace.completed",
      "diagnose.completed",
    ]));
  });

  it("报告需要人工批准时暂停，并可从检查点恢复后通知", async () => {
    const providers = createMockProviderRegistry();
    const [exception] = await providers.exceptions.listPending();
    const graph = createIncidentGraph(providers, new MockIncidentModel());
    const config = { configurable: { thread_id: "test-review" }, recursionLimit: 30 };
    const paused = await graph.invoke(createInitialState("test-review", [exception!], { reviewRequired: true }), config);

    expect(paused.status).toBe("waiting_review");
    expect(paused.diagnosticReport).not.toBeNull();

    const completed = await graph.invoke(new Command({ resume: { decision: "approved", comment: "证据充分" } }) as any, config);
    expect(completed.status).toBe("completed");
    expect(completed.reviewDecision).toBe("approved");
    expect(completed.reviewComment).toBe("证据充分");
    expect(completed.processedExceptions[0]?.outcome).toBe("diagnosed");
    expect(completed.events.map((event) => event.type)).toContain("review.approved");
  });
});
