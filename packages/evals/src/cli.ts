import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { config as loadDotEnv } from "dotenv";
import { createIncidentModel, INCIDENT_PROMPT_VERSION, MockIncidentModel } from "@fic/workflow";
import { canonicalEvaluationCases, formatEvaluationReport, runEvaluation } from "./index.js";

loadDotEnv({ path: process.env.ENV_FILE ?? "../../.env", quiet: true });

const requestedModel = process.argv.find((argument) => argument.startsWith("--model="))?.split("=")[1] ?? "mock";
if (!new Set(["mock", "openai"]).has(requestedModel)) throw new Error(`不支持的模型：${requestedModel}`);

const model = requestedModel === "openai"
  ? (process.env.MODEL_PROVIDER = "openai", createIncidentModel())
  : new MockIncidentModel();
const modelProvider = requestedModel === "openai" ? `openai:${process.env.OPENAI_MODEL ?? "unknown"}@${INCIDENT_PROMPT_VERSION}` : "mock";
const canonicalSuite = process.argv.includes("--suite=canonical");
const summary = await runEvaluation(model, {
  modelProvider,
  cases: canonicalSuite ? canonicalEvaluationCases : undefined,
  datasetVersion: canonicalSuite ? "golden-v1-canonical" : "golden-v1",
  onCaseComplete: (result, completed, total) => {
    console.log(`[${completed}/${total}] ${result.caseId} · ${(result.score * 100).toFixed(1)}% · ${result.durationMs.toFixed(0)}ms`);
  },
});

console.log(formatEvaluationReport(summary));
if (process.argv.includes("--json")) {
  console.log("\n--- JSON ---");
  console.log(JSON.stringify(summary, null, 2));
}
const outputValue = process.argv.find((argument) => argument.startsWith("--output="))?.slice("--output=".length);
if (outputValue) {
  const outputPath = resolve(outputValue);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  console.log(`\nSaved: ${outputPath}`);
}
process.exit(0);
