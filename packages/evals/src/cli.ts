import { config as loadDotEnv } from "dotenv";
import { createIncidentModel, MockIncidentModel } from "@fic/workflow";
import { formatEvaluationReport, runEvaluation } from "./index.js";

loadDotEnv({ path: process.env.ENV_FILE ?? "../../.env", quiet: true });

const requestedModel = process.argv.find((argument) => argument.startsWith("--model="))?.split("=")[1] ?? "mock";
if (!new Set(["mock", "openai"]).has(requestedModel)) throw new Error(`不支持的模型：${requestedModel}`);

const model = requestedModel === "openai"
  ? (process.env.MODEL_PROVIDER = "openai", createIncidentModel())
  : new MockIncidentModel();
const summary = await runEvaluation(model, { modelProvider: requestedModel });

console.log(formatEvaluationReport(summary));
if (process.argv.includes("--json")) {
  console.log("\n--- JSON ---");
  console.log(JSON.stringify(summary, null, 2));
}
