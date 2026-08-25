import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { config as loadDotEnv } from "dotenv";
import Fastify, { type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import { Command, MemorySaver } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import {
  ReviewRequestSchema,
  SentryWebhookEnvelopeSchema,
  type FrontendException,
  type ReviewRecord,
  type ReviewRequest,
  type WorkflowSnapshot,
} from "@fic/domain";
import { createProviderRegistryFromEnv } from "@fic/providers";
import { createIncidentGraph, createIncidentModel, createInitialState, type IncidentStateType } from "@fic/workflow";
import { createWorkflowDispatcher, type WorkflowTask } from "./queue.js";
import { calculateReviewMetrics } from "./review-metrics.js";
import { createWorkflowStore } from "./store.js";
import { isIncidentState } from "./workflow-state.js";

loadDotEnv({ path: process.env.ENV_FILE ?? "../../.env", quiet: true });

declare module "fastify" {
  interface FastifyRequest { rawBody?: Buffer; }
}

const app = Fastify({ logger: true });
app.addContentTypeParser("application/json", { parseAs: "buffer" }, (request, body, done) => {
  const rawBody = Buffer.isBuffer(body) ? body : Buffer.from(body);
  request.rawBody = rawBody;
  try { done(null, JSON.parse(rawBody.toString("utf8"))); } catch (error) { done(error as Error, undefined); }
});
await app.register(cors, { origin: process.env.CORS_ORIGIN?.split(",") ?? true });

const providers = createProviderRegistryFromEnv();
const store = createWorkflowStore();
const dispatcher = createWorkflowDispatcher();
await store.init();

const checkpointer = process.env.DATABASE_URL
  ? PostgresSaver.fromConnString(process.env.DATABASE_URL)
  : new MemorySaver();
if ("setup" in checkpointer && typeof checkpointer.setup === "function") await checkpointer.setup();
const graph = createIncidentGraph(providers, createIncidentModel(), checkpointer);

function toSnapshot(state: IncidentStateType): WorkflowSnapshot {
  return {
    workflowId: state.workflowId,
    status: state.status,
    currentException: state.currentException,
    processedExceptions: state.processedExceptions,
    events: state.events,
    startedAt: state.startedAt,
    completedAt: state.completedAt,
    error: state.error,
    reviewDecision: state.reviewDecision,
    reviewComment: state.reviewComment,
    filterResult: state.filterResult,
    diagnosticReport: state.diagnosticReport,
    evidence: state.evidence,
  };
}

async function markFailed(workflowId: string, error: unknown) {
  const existing = await store.get(workflowId);
  if (!existing) return;
  const message = error instanceof Error ? error.message : String(error);
  existing.status = "failed";
  existing.error = message;
  existing.events.push({ id: crypto.randomUUID(), workflowId, type: "workflow.failed", message, timestamp: new Date().toISOString() });
  await store.save(existing);
}

async function executeWorkflow(task: WorkflowTask) {
  try {
    const config = { configurable: { thread_id: task.workflowId }, streamMode: "values" as const, recursionLimit: 50 };
    const initialState = createInitialState(task.workflowId, task.exceptions ?? [], { reviewRequired: task.reviewRequired });
    if (!task.resume) await store.save(toSnapshot(initialState));
    const stream = task.resume
      ? await graph.stream(new Command({ resume: task.resume }) as any, config)
      : await graph.stream(initialState, config);
    for await (const state of stream) {
      // LangGraph emits an interrupt control chunk without the full workflow
      // state. The last complete state is already persisted before this chunk.
      if (!isIncidentState(state)) continue;
      await store.save(toSnapshot(state));
    }
  } catch (error) {
    await markFailed(task.workflowId, error);
    throw error;
  }
}

await dispatcher.start(executeWorkflow);

function signatureIsValid(request: FastifyRequest): boolean {
  const secret = process.env.SENTRY_WEBHOOK_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  const supplied = request.headers["sentry-hook-signature"];
  if (typeof supplied !== "string" || !request.rawBody) return false;
  const expected = createHmac("sha256", secret).update(request.rawBody).digest("hex");
  const left = Buffer.from(supplied.replace(/^sha256=/, ""), "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

function idempotencyKey(exception: FrontendException, action: string | undefined) {
  return [exception.projectId, exception.issueId ?? exception.fingerprint, exception.release, action ?? "triggered"].join(":");
}

function workflowIdFor(key: string) {
  return `wf-sentry-${createHash("sha256").update(key).digest("hex").slice(0, 20)}`;
}

async function exceptionFromWebhook(payload: unknown): Promise<FrontendException> {
  const envelope = SentryWebhookEnvelopeSchema.parse(payload);
  if (providers.sentryWebhook) return providers.sentryWebhook.fromWebhook(envelope);
  const source = (envelope.data?.issue ?? envelope.issue ?? envelope.data?.event ?? envelope.event ?? {}) as Record<string, unknown>;
  const id = String(source.id ?? source.eventID ?? source.groupID ?? "");
  const all = await providers.exceptions.listPending();
  const fixture = all.find((item) => item.id === id || item.issueId === id || item.fingerprint === id);
  if (!fixture) throw new Error("未配置Sentry API，且Webhook没有匹配到Mock场景");
  return fixture;
}

app.get("/", async (_request, reply) => reply.redirect(process.env.WEB_APP_URL ?? "http://localhost:5173/"));

app.get("/api/health", async () => ({
  status: "ok",
  modelProvider: process.env.MODEL_PROVIDER ?? "mock",
  dataSource: providers.sentryWebhook ? "live" : "mock",
  storage: store.kind,
  queue: dispatcher.kind,
  notification: process.env.FEISHU_WEBHOOK_URL ? "feishu" : "memory",
}));

app.get("/api/exceptions", async () => providers.exceptions.listPending());

app.get<{ Querystring: { limit?: string } }>("/api/workflows", async (request, reply) => {
  const parsedLimit = Number.parseInt(request.query.limit ?? "20", 10);
  const limit = Math.max(1, Math.min(Number.isFinite(parsedLimit) ? parsedLimit : 20, 100));
  const workflowIds = await store.listIds(limit);
  return reply.type("application/json; charset=utf-8").send(JSON.stringify(workflowIds.map((workflowId) => ({ workflowId }))));
});

app.post<{ Body: { exceptionIds?: string[]; requireReview?: boolean } }>("/api/workflows", async (request, reply) => {
  const all = await providers.exceptions.listPending();
  const requested = request.body?.exceptionIds?.length ? all.filter((item) => request.body.exceptionIds?.includes(item.id)) : all;
  if (requested.length === 0) return reply.code(400).send({ error: "没有可处理的异常" });
  const workflowId = `wf-${crypto.randomUUID()}`;
  const reviewRequired = request.body?.requireReview ?? false;
  await store.save(toSnapshot(createInitialState(workflowId, requested, { reviewRequired })));
  await dispatcher.dispatch({ workflowId, exceptions: requested, reviewRequired });
  return reply.code(202).send({ workflowId, status: "running" });
});

app.post<{ Body: unknown }>("/api/webhooks/sentry", async (request, reply) => {
  if (!signatureIsValid(request)) return reply.code(401).send({ error: "Sentry Webhook签名无效" });
  try {
    const envelope = SentryWebhookEnvelopeSchema.parse(request.body);
    const exception = await exceptionFromWebhook(envelope);
    const key = idempotencyKey(exception, envelope.action);
    const workflowId = workflowIdFor(key);
    if (!await store.registerWebhook(key, envelope)) return reply.code(200).send({ accepted: true, duplicate: true, workflowId });
    const reviewRequired = process.env.REVIEW_REQUIRED !== "false";
    await store.save(toSnapshot(createInitialState(workflowId, [exception], { reviewRequired })));
    await dispatcher.dispatch({ workflowId, exceptions: [exception], reviewRequired });
    return reply.code(202).send({ accepted: true, duplicate: false, workflowId });
  } catch (error) {
    request.log.warn({ err: error }, "invalid sentry webhook");
    return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post<{ Params: { scenario: string } }>("/api/mock/sentry-alerts/:scenario", async (request, reply) => {
  const all = await providers.exceptions.listPending();
  const exception = all.find((item) => item.id === request.params.scenario || item.issueId === request.params.scenario);
  if (!exception) return reply.code(404).send({ error: "Mock场景不存在" });
  const workflowId = `wf-sentry-${exception.issueId}-${Date.now()}`;
  const reviewRequired = process.env.REVIEW_REQUIRED === "true";
  await store.save(toSnapshot(createInitialState(workflowId, [exception], { reviewRequired })));
  await dispatcher.dispatch({ workflowId, exceptions: [exception], reviewRequired });
  return reply.code(202).send({ accepted: true, workflowId });
});

app.post<{ Params: { workflowId: string }; Body: unknown }>("/api/workflows/:workflowId/review", async (request, reply) => {
  const workflow = await store.get(request.params.workflowId);
  if (!workflow) return reply.code(404).send({ error: "工作流不存在" });
  if (workflow.status !== "waiting_review") return reply.code(409).send({ error: "工作流当前不在等待审核状态" });
  const review = ReviewRequestSchema.parse(request.body) as ReviewRequest;
  const exceptionId = workflow.currentException?.id ?? workflow.diagnosticReport?.exceptionId;
  const reviewRecord: ReviewRecord = {
    id: `review-${request.params.workflowId}-${exceptionId ?? "workflow"}`,
    workflowId: request.params.workflowId,
    exceptionId,
    ...review,
    reviewedAt: new Date().toISOString(),
  };
  await store.saveReview(reviewRecord);
  await dispatcher.dispatch({ workflowId: request.params.workflowId, resume: review });
  return reply.code(202).send({ accepted: true, workflowId: request.params.workflowId, reviewId: reviewRecord.id });
});

app.get<{ Params: { workflowId: string } }>("/api/workflows/:workflowId/reviews", async (request) => {
  const reviews = await store.listReviews(1000);
  return reviews.filter((review) => review.workflowId === request.params.workflowId);
});

app.get("/api/metrics/reviews", async () => {
  const [workflows, reviews] = await Promise.all([store.list(100), store.listReviews(1000)]);
  return calculateReviewMetrics(workflows, reviews);
});

app.get<{ Params: { workflowId: string } }>("/api/workflows/:workflowId", async (request, reply) => {
  const workflow = await store.get(request.params.workflowId);
  return workflow ?? reply.code(404).send({ error: "工作流不存在" });
});

app.get<{ Params: { workflowId: string } }>("/api/workflows/:workflowId/reports", async (request, reply) => {
  const workflow = await store.get(request.params.workflowId);
  if (!workflow) return reply.code(404).send({ error: "工作流不存在" });
  return workflow.processedExceptions.flatMap((item) => item.report ? [item.report] : []);
});

app.get<{ Params: { workflowId: string } }>("/api/workflows/:workflowId/events", async (request, reply) => {
  const workflowId = request.params.workflowId;
  if (!await store.get(workflowId)) return reply.code(404).send({ error: "工作流不存在" });
  reply.hijack();
  reply.raw.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "Access-Control-Allow-Origin": "*" });
  let sent = 0;
  let reading = false;
  const timer = setInterval(async () => {
    if (reading) return;
    reading = true;
    try {
      const workflow = await store.get(workflowId);
      if (!workflow) return;
      for (const event of workflow.events.slice(sent)) reply.raw.write(`event: workflow\ndata: ${JSON.stringify(event)}\n\n`);
      sent = workflow.events.length;
      reply.raw.write(`event: snapshot\ndata: ${JSON.stringify(workflow)}\n\n`);
      if (["completed", "failed", "waiting_review"].includes(workflow.status)) { clearInterval(timer); reply.raw.end(); }
    } finally { reading = false; }
  }, 350);
  request.raw.on("close", () => clearInterval(timer));
});

let shutdownPromise: Promise<void> | undefined;
function shutdown() {
  shutdownPromise ??= (async () => {
    await app.close();
    await dispatcher.close();
    await store.close();
    if ("end" in checkpointer && typeof checkpointer.end === "function") await checkpointer.end();
  })();
  return shutdownPromise;
}
process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());

const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: "0.0.0.0" });
