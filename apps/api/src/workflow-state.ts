import type { IncidentStateType } from "@fic/workflow";

export function isIncidentState(value: unknown): value is IncidentStateType {
  return typeof value === "object"
    && value !== null
    && typeof (value as { workflowId?: unknown }).workflowId === "string";
}
