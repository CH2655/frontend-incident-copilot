import { Pool } from "pg";
import type { ReviewRecord, WorkflowSnapshot } from "@fic/domain";

export interface WorkflowStore {
  readonly kind: "memory" | "postgres";
  init(): Promise<void>;
  save(snapshot: WorkflowSnapshot): Promise<void>;
  get(workflowId: string): Promise<WorkflowSnapshot | null>;
  list(limit?: number): Promise<WorkflowSnapshot[]>;
  listIds(limit?: number): Promise<string[]>;
  saveReview(review: ReviewRecord): Promise<void>;
  listReviews(limit?: number): Promise<ReviewRecord[]>;
  registerWebhook(idempotencyKey: string, payload: unknown): Promise<boolean>;
  close(): Promise<void>;
}

export class MemoryWorkflowStore implements WorkflowStore {
  readonly kind = "memory" as const;
  private workflows = new Map<string, WorkflowSnapshot>();
  private reviews = new Map<string, ReviewRecord>();
  private webhookKeys = new Set<string>();
  async init() {}
  async save(snapshot: WorkflowSnapshot) { this.workflows.set(snapshot.workflowId, structuredClone(snapshot)); }
  async get(workflowId: string) { return structuredClone(this.workflows.get(workflowId) ?? null); }
  async list(limit = 20) {
    const snapshots = await Promise.all([...this.workflows.keys()].map((workflowId) => this.get(workflowId)));
    return snapshots
      .filter((snapshot): snapshot is WorkflowSnapshot => snapshot !== null)
      .sort((left, right) => right.startedAt.localeCompare(left.startedAt))
      .slice(0, Math.max(1, Math.min(limit, 100)))
      .map((snapshot) => structuredClone(snapshot));
  }
  async listIds(limit = 20) {
    return [...this.workflows.entries()]
      .sort(([, left], [, right]) => right.startedAt.localeCompare(left.startedAt))
      .slice(0, Math.max(1, Math.min(limit, 100)))
      .map(([workflowId]) => workflowId);
  }
  async saveReview(review: ReviewRecord) { this.reviews.set(review.id, structuredClone(review)); }
  async listReviews(limit = 100) {
    return [...this.reviews.values()]
      .sort((left, right) => right.reviewedAt.localeCompare(left.reviewedAt))
      .slice(0, Math.max(1, Math.min(limit, 1000)))
      .map((review) => structuredClone(review));
  }
  async registerWebhook(idempotencyKey: string) {
    if (this.webhookKeys.has(idempotencyKey)) return false;
    this.webhookKeys.add(idempotencyKey);
    return true;
  }
  async close() {}
}

export class PostgresWorkflowStore implements WorkflowStore {
  readonly kind = "postgres" as const;
  private pool: Pool;
  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString, max: 10 });
  }
  async init() {
    await this.pool.query(`
      create table if not exists workflow_snapshots (
        workflow_id text primary key,
        status text not null,
        snapshot jsonb not null,
        updated_at timestamptz not null default now()
      );
      create table if not exists webhook_events (
        idempotency_key text primary key,
        payload jsonb not null,
        received_at timestamptz not null default now()
      );
      create table if not exists workflow_reviews (
        review_id text primary key,
        workflow_id text not null,
        exception_id text,
        decision text not null,
        review jsonb not null,
        reviewed_at timestamptz not null
      );
      create index if not exists workflow_reviews_workflow_id_idx on workflow_reviews (workflow_id);
      create index if not exists workflow_reviews_reviewed_at_idx on workflow_reviews (reviewed_at desc);
    `);
  }
  async save(snapshot: WorkflowSnapshot) {
    await this.pool.query(
      `insert into workflow_snapshots (workflow_id, status, snapshot, updated_at)
       values ($1, $2, $3::jsonb, now())
       on conflict (workflow_id) do update set status = excluded.status, snapshot = excluded.snapshot, updated_at = now()`,
      [snapshot.workflowId, snapshot.status, JSON.stringify(snapshot)],
    );
  }
  async get(workflowId: string) {
    const result = await this.pool.query<{ snapshot: WorkflowSnapshot }>("select snapshot from workflow_snapshots where workflow_id = $1", [workflowId]);
    return result.rows[0]?.snapshot ?? null;
  }
  async list(limit = 20) {
    const result = await this.pool.query<{ snapshot: WorkflowSnapshot }>(
      "select snapshot from workflow_snapshots order by updated_at desc limit $1",
      [Math.max(1, Math.min(limit, 100))],
    );
    return result.rows.map((row) => row.snapshot);
  }
  async listIds(limit = 20) {
    const result = await this.pool.query<{ workflow_id: string }>(
      "select workflow_id from workflow_snapshots order by updated_at desc limit $1",
      [Math.max(1, Math.min(limit, 100))],
    );
    return result.rows.map((row) => row.workflow_id);
  }
  async saveReview(review: ReviewRecord) {
    await this.pool.query(
      `insert into workflow_reviews (review_id, workflow_id, exception_id, decision, review, reviewed_at)
       values ($1, $2, $3, $4, $5::jsonb, $6::timestamptz)
       on conflict (review_id) do update set review = excluded.review, decision = excluded.decision, reviewed_at = excluded.reviewed_at`,
      [review.id, review.workflowId, review.exceptionId ?? null, review.decision, JSON.stringify(review), review.reviewedAt],
    );
  }
  async listReviews(limit = 100) {
    const result = await this.pool.query<{ review: ReviewRecord }>(
      "select review from workflow_reviews order by reviewed_at desc limit $1",
      [Math.max(1, Math.min(limit, 1000))],
    );
    return result.rows.map((row) => row.review);
  }
  async registerWebhook(idempotencyKey: string, payload: unknown) {
    const result = await this.pool.query(
      `insert into webhook_events (idempotency_key, payload) values ($1, $2::jsonb)
       on conflict (idempotency_key) do nothing returning idempotency_key`,
      [idempotencyKey, JSON.stringify(payload)],
    );
    return result.rowCount === 1;
  }
  async close() { await this.pool.end(); }
}

export function createWorkflowStore(env: NodeJS.ProcessEnv = process.env): WorkflowStore {
  return env.DATABASE_URL ? new PostgresWorkflowStore(env.DATABASE_URL) : new MemoryWorkflowStore();
}
