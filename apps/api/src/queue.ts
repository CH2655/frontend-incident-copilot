import { Queue, QueueEvents, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import type { FrontendException, ReviewRequest } from "@fic/domain";

export interface WorkflowTask {
  workflowId: string;
  exceptions?: FrontendException[];
  reviewRequired?: boolean;
  resume?: ReviewRequest;
}

export interface WorkflowDispatcher {
  readonly kind: "in-process" | "redis";
  start(handler: (task: WorkflowTask) => Promise<void>): Promise<void>;
  dispatch(task: WorkflowTask): Promise<void>;
  close(): Promise<void>;
}

export class InProcessWorkflowDispatcher implements WorkflowDispatcher {
  readonly kind = "in-process" as const;
  private handler?: (task: WorkflowTask) => Promise<void>;
  async start(handler: (task: WorkflowTask) => Promise<void>) { this.handler = handler; }
  async dispatch(task: WorkflowTask) {
    if (!this.handler) throw new Error("Workflow dispatcher尚未启动");
    queueMicrotask(() => {
      void this.handler?.(task).catch((error) => {
        console.error("in-process workflow failed", { workflowId: task.workflowId, error });
      });
    });
  }
  async close() {}
}

export class RedisWorkflowDispatcher implements WorkflowDispatcher {
  readonly kind = "redis" as const;
  private producer: IORedis;
  private consumer: IORedis;
  private eventsConnection: IORedis;
  private queue: Queue<WorkflowTask>;
  private queueEvents: QueueEvents;
  private worker?: Worker<WorkflowTask>;
  constructor(redisUrl: string, private readonly startWorker: boolean) {
    this.producer = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    this.consumer = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    this.eventsConnection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    this.queue = new Queue<WorkflowTask>("frontend-incident-workflows", { connection: this.producer });
    this.queueEvents = new QueueEvents("frontend-incident-workflows", { connection: this.eventsConnection });
  }
  async start(handler: (task: WorkflowTask) => Promise<void>) {
    if (!this.startWorker) return;
    this.worker = new Worker<WorkflowTask>("frontend-incident-workflows", (job: Job<WorkflowTask>) => handler(job.data), {
      connection: this.consumer,
      concurrency: Number(process.env.WORKER_CONCURRENCY ?? 4),
    });
  }
  async dispatch(task: WorkflowTask) {
    if (task.resume) {
      const initialJob = await this.queue.getJob(task.workflowId);
      if (initialJob) {
        const state = await initialJob.getState();
        if (state === "failed") throw new Error(`初始工作流任务失败：${initialJob.failedReason}`);
        if (state !== "completed") await initialJob.waitUntilFinished(this.queueEvents, 30_000);
      }
    }
    await this.queue.add(task.resume ? "resume-workflow" : "start-workflow", task, {
      jobId: task.resume ? `${task.workflowId}-${Date.now()}` : task.workflowId,
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
  }
  async close() {
    await this.worker?.close();
    await this.queueEvents.close();
    await this.queue.close();
    this.producer.disconnect();
    this.consumer.disconnect();
    this.eventsConnection.disconnect();
  }
}

export function createWorkflowDispatcher(env: NodeJS.ProcessEnv = process.env): WorkflowDispatcher {
  return env.REDIS_URL
    ? new RedisWorkflowDispatcher(env.REDIS_URL, env.START_WORKER !== "false")
    : new InProcessWorkflowDispatcher();
}
