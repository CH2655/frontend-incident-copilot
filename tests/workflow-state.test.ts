import { describe, expect, it } from "vitest";
import { isIncidentState } from "../apps/api/src/workflow-state.js";

describe("workflow stream state guard", () => {
  it("accepts complete state chunks", () => {
    expect(isIncidentState({ workflowId: "wf-1", status: "diagnosing" })).toBe(true);
  });

  it("ignores LangGraph interrupt control chunks", () => {
    expect(isIncidentState({ __interrupt__: [{ value: { decision: "approved" } }] })).toBe(false);
    expect(isIncidentState(null)).toBe(false);
  });
});
