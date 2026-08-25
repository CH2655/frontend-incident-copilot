import type {
  DiagnosticEvidence,
  DiagnosticReport,
  FrontendException,
  InvestigationRequest,
  SentryWebhookEnvelope,
} from "@fic/domain";

export interface SourceLocation {
  filePath: string;
  line: number;
  column: number;
  functionName?: string;
}

export interface Breadcrumb {
  timestamp: string;
  category: "navigation" | "ui.click" | "http" | "console";
  message: string;
  data?: Record<string, unknown>;
}

export interface NetworkRequest {
  timestamp: string;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  requestBody?: unknown;
  responseBody?: unknown;
}

export interface GitChange {
  commit: string;
  author: string;
  message: string;
  filePath: string;
  diff: string;
}

export interface ReleaseInfo {
  release: string;
  commit?: string;
  deployedAt: string;
  previousRelease?: string;
}

export interface ExceptionProvider {
  listPending(): Promise<FrontendException[]>;
  getById(id: string): Promise<FrontendException | null>;
}

export interface SourceMapProvider {
  resolve(input: {
    exception: FrontendException;
    request: InvestigationRequest;
  }): Promise<SourceLocation | null>;
}

export interface BreadcrumbProvider {
  listBySession(sessionId: string): Promise<Breadcrumb[]>;
}

export interface NetworkProvider {
  listBySession(sessionId: string): Promise<NetworkRequest[]>;
}

export interface GitProvider {
  getFile(input: {
    release: string;
    filePath: string;
  }): Promise<string | null>;
  compareReleases(input: {
    baseRelease?: string;
    currentRelease: string;
    filePath?: string;
  }): Promise<GitChange[]>;
}

export interface ReleaseProvider {
  getByRelease(release: string): Promise<ReleaseInfo | null>;
}

export interface NotificationProvider {
  send(report: DiagnosticReport): Promise<void>;
  list(): Promise<DiagnosticReport[]>;
}

export interface SentryWebhookIngestor {
  fromWebhook(payload: SentryWebhookEnvelope): Promise<FrontendException>;
}

export interface ProviderRegistry {
  exceptions: ExceptionProvider;
  sourceMap: SourceMapProvider;
  breadcrumbs: BreadcrumbProvider;
  network: NetworkProvider;
  git: GitProvider;
  releases: ReleaseProvider;
  notifications: NotificationProvider;
  sentryWebhook?: SentryWebhookIngestor;
  collect(
    exception: FrontendException,
    request: InvestigationRequest,
  ): Promise<DiagnosticEvidence[]>;
}

const now = "2026-08-12T09:00:00.000Z";

export const mockExceptions: FrontendException[] = [
  {
    id: "evt-order-white-screen",
    issueId: "SENTRY-FE-101",
    projectId: "shop-web",
    fingerprint: "order-detail-customer-undefined",
    type: "TypeError",
    message: "Cannot read properties of undefined (reading 'name')",
    stack: "at renderOrder (https://cdn.acme.test/assets/app.83df.js:1:18293)",
    pageUrl: "/orders/20260812001",
    release: "shop-web@2.4.1",
    previousRelease: "shop-web@2.4.0",
    environment: "production",
    severity: "P1",
    status: "pending",
    occurredAt: "2026-08-12T08:52:00.000Z",
    occurrenceCount: 328,
    affectedUsers: 86,
    browser: "Chrome 140",
    operatingSystem: "macOS",
    sessionId: "session-order-001",
    traceId: "trace-order-001",
    tags: { team: "checkout", route: "order-detail" },
  },
  {
    id: "evt-chunk-load",
    issueId: "SENTRY-FE-102",
    projectId: "shop-web",
    fingerprint: "chunk-load-checkout",
    type: "ChunkLoadError",
    message: "Loading chunk 328 failed",
    stack: "at __webpack_require__.f.j (runtime.11ad.js:1:928)",
    pageUrl: "/checkout",
    release: "shop-web@2.4.1",
    previousRelease: "shop-web@2.4.0",
    environment: "production",
    severity: "P2",
    status: "pending",
    occurredAt: "2026-08-12T08:48:00.000Z",
    occurrenceCount: 77,
    affectedUsers: 41,
    browser: "Safari 19",
    operatingSystem: "iOS",
    sessionId: "session-chunk-001",
    tags: { team: "checkout", route: "checkout" },
  },
  {
    id: "evt-api-contract",
    issueId: "SENTRY-FE-103",
    projectId: "shop-web",
    fingerprint: "coupon-list-null",
    type: "TypeError",
    message: "Cannot read properties of null (reading 'map')",
    stack: "at CouponList (https://cdn.acme.test/assets/checkout.21fe.js:1:6021)",
    pageUrl: "/checkout",
    release: "shop-web@2.4.1",
    previousRelease: "shop-web@2.4.0",
    environment: "production",
    severity: "P2",
    status: "pending",
    occurredAt: "2026-08-12T08:40:00.000Z",
    occurrenceCount: 54,
    affectedUsers: 25,
    browser: "Chrome 140",
    operatingSystem: "Windows",
    sessionId: "session-api-001",
    tags: { team: "growth", route: "checkout" },
  },
  {
    id: "evt-script-error",
    issueId: "SENTRY-FE-104",
    projectId: "shop-web",
    fingerprint: "third-party-script-error",
    type: "Error",
    message: "Script error.",
    pageUrl: "/campaign/summer",
    release: "shop-web@2.4.1",
    environment: "production",
    severity: "P3",
    status: "pending",
    occurredAt: "2026-08-12T08:30:00.000Z",
    occurrenceCount: 14,
    affectedUsers: 12,
    browser: "Safari 19",
    sessionId: "session-script-001",
    tags: { team: "growth", source: "third-party" },
  },
];

class MockExceptionProvider implements ExceptionProvider {
  async listPending() {
    return structuredClone(mockExceptions.filter((item) => item.status === "pending"));
  }
  async getById(id: string) {
    return structuredClone(mockExceptions.find((item) => item.id === id) ?? null);
  }
}

class MockSourceMapProvider implements SourceMapProvider {
  async resolve({ exception }: { exception: FrontendException }) {
    const locations: Record<string, SourceLocation> = {
      "evt-order-white-screen": {
        filePath: "src/pages/orders/OrderDetail.tsx",
        line: 86,
        column: 24,
        functionName: "OrderDetail",
      },
      "evt-chunk-load": {
        filePath: "src/router/lazy-routes.tsx",
        line: 42,
        column: 18,
        functionName: "loadCheckoutPage",
      },
      "evt-api-contract": {
        filePath: "src/features/coupon/CouponList.tsx",
        line: 31,
        column: 17,
        functionName: "CouponList",
      },
    };
    return locations[exception.id] ?? null;
  }
}

const breadcrumbFixtures: Record<string, Breadcrumb[]> = {
  "session-order-001": [
    { timestamp: "2026-08-12T08:51:55Z", category: "navigation", message: "/orders → /orders/20260812001" },
    { timestamp: "2026-08-12T08:51:57Z", category: "http", message: "GET /api/orders/20260812001 200" },
    { timestamp: "2026-08-12T08:51:58Z", category: "ui.click", message: "点击“查看订单详情”" },
  ],
  "session-chunk-001": [
    { timestamp: "2026-08-12T08:47:51Z", category: "navigation", message: "/cart → /checkout" },
    { timestamp: "2026-08-12T08:47:52Z", category: "console", message: "Failed to fetch dynamically imported module chunk 328" },
  ],
  "session-api-001": [
    { timestamp: "2026-08-12T08:39:54Z", category: "navigation", message: "/cart → /checkout" },
    { timestamp: "2026-08-12T08:39:56Z", category: "http", message: "GET /api/coupons/available 200" },
  ],
};

class MockBreadcrumbProvider implements BreadcrumbProvider {
  async listBySession(sessionId: string) {
    return structuredClone(breadcrumbFixtures[sessionId] ?? []);
  }
}

const networkFixtures: Record<string, NetworkRequest[]> = {
  "session-order-001": [{
    timestamp: "2026-08-12T08:51:57Z", method: "GET", url: "/api/orders/20260812001",
    status: 200, durationMs: 183, responseBody: { id: "20260812001", customer: undefined, amount: 299 },
  }],
  "session-chunk-001": [{
    timestamp: "2026-08-12T08:47:52Z", method: "GET", url: "/assets/checkout.328.old.js",
    status: 404, durationMs: 91,
  }],
  "session-api-001": [{
    timestamp: "2026-08-12T08:39:56Z", method: "GET", url: "/api/coupons/available",
    status: 200, durationMs: 122, responseBody: { data: null },
  }],
};

class MockNetworkProvider implements NetworkProvider {
  async listBySession(sessionId: string) {
    return structuredClone(networkFixtures[sessionId] ?? []);
  }
}

const sourceFixtures: Record<string, string> = {
  "src/pages/orders/OrderDetail.tsx": "export function OrderDetail({ order }: Props) {\n  return <CustomerName>{order.customer.name}</CustomerName>;\n}",
  "src/router/lazy-routes.tsx": "export const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));",
  "src/features/coupon/CouponList.tsx": "export function CouponList({ coupons }: Props) {\n  return coupons.map((coupon) => <Coupon key={coupon.id} {...coupon} />);\n}",
};

class MockGitProvider implements GitProvider {
  async getFile({ filePath }: { release: string; filePath: string }) {
    return sourceFixtures[filePath] ?? null;
  }
  async compareReleases(input: { baseRelease?: string; currentRelease: string; filePath?: string }) {
    const changes: Record<string, GitChange[]> = {
      "src/pages/orders/OrderDetail.tsx": [{
        commit: "a8f320c", author: "Chen", message: "refactor: simplify order detail render",
        filePath: "src/pages/orders/OrderDetail.tsx",
        diff: "- order.customer?.name ?? '未知客户'\n+ order.customer.name",
      }],
      "src/router/lazy-routes.tsx": [{
        commit: "d12bc77", author: "Lin", message: "feat: split checkout bundle",
        filePath: "src/router/lazy-routes.tsx",
        diff: "+ export const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));",
      }],
      "src/features/coupon/CouponList.tsx": [{
        commit: "91e4c2d", author: "Zhao", message: "refactor: consume coupon v2 response",
        filePath: "src/features/coupon/CouponList.tsx",
        diff: "- return (coupons ?? []).map(renderCoupon)\n+ return coupons.map(renderCoupon)",
      }],
    };
    return structuredClone(input.filePath ? changes[input.filePath] ?? [] : Object.values(changes).flat());
  }
}

class MockReleaseProvider implements ReleaseProvider {
  async getByRelease(release: string) {
    if (release !== "shop-web@2.4.1") return null;
    return { release, commit: "a8f320c", deployedAt: "2026-08-12T08:20:00Z", previousRelease: "shop-web@2.4.0" };
  }
}

class MemoryNotificationProvider implements NotificationProvider {
  private reports: DiagnosticReport[] = [];
  async send(report: DiagnosticReport) {
    this.reports.push(structuredClone(report));
  }
  async list() {
    return structuredClone(this.reports);
  }
}

function evidence(request: InvestigationRequest, type: DiagnosticEvidence["type"], source: string, summary: string, content: unknown): DiagnosticEvidence {
  return { id: `ev-${request.id}`, requestId: request.id, type, source, summary, content, collectedAt: now };
}

export function createMockProviderRegistry(): ProviderRegistry {
  const registry: ProviderRegistry = {
    exceptions: new MockExceptionProvider(),
    sourceMap: new MockSourceMapProvider(),
    breadcrumbs: new MockBreadcrumbProvider(),
    network: new MockNetworkProvider(),
    git: new MockGitProvider(),
    releases: new MockReleaseProvider(),
    notifications: new MemoryNotificationProvider(),
    async collect(exception, request) {
      switch (request.type) {
        case "source_map": {
          const result = await registry.sourceMap.resolve({ exception, request });
          return [evidence(request, "source_location", "sourcemap", result ? `${result.filePath}:${result.line}:${result.column}` : "未找到Source Map映射", result)];
        }
        case "breadcrumbs": {
          const result = exception.sessionId ? await registry.breadcrumbs.listBySession(exception.sessionId) : [];
          return [evidence(request, "breadcrumb", "sentry", `获取到${result.length}条用户行为轨迹`, result)];
        }
        case "network": {
          const result = exception.sessionId ? await registry.network.listBySession(exception.sessionId) : [];
          return [evidence(request, "network_request", "sentry", `获取到${result.length}条网络请求`, result)];
        }
        case "source_code": {
          const filePath = String(request.parameters.filePath ?? "");
          const releaseInfo = await registry.releases.getByRelease(exception.release);
          const releaseRef = exception.tags["release.commit"] ?? releaseInfo?.commit ?? exception.release;
          const result = await registry.git.getFile({ release: releaseRef, filePath });
          return [evidence(request, "source_code", "git", result ? `读取线上版本源码 ${filePath}` : "未找到对应源码", { filePath, releaseRef, source: result })];
        }
        case "git_diff": {
          const filePath = String(request.parameters.filePath ?? "");
          const releaseInfo = await registry.releases.getByRelease(exception.release);
          const previousRelease = exception.previousRelease ?? releaseInfo?.previousRelease;
          const previousReleaseInfo = previousRelease ? await registry.releases.getByRelease(previousRelease) : null;
          const currentRelease = exception.tags["release.commit"] ?? releaseInfo?.commit ?? exception.release;
          const baseRelease = exception.tags["release.previous_commit"] ?? previousReleaseInfo?.commit ?? previousRelease;
          const result = await registry.git.compareReleases({ baseRelease, currentRelease, filePath });
          return [evidence(request, "git_change", "git", `发现${result.length}条相关代码变更`, result)];
        }
        case "release": {
          const result = await registry.releases.getByRelease(exception.release);
          return [evidence(request, "release", "release", result ? `版本${result.release}于${result.deployedAt}发布` : "未找到发布信息", result)];
        }
      }
    },
  };
  return registry;
}

export class GitTreeProviderPlaceholder implements GitProvider {
  async getFile(): Promise<string | null> {
    throw new Error("GitTree provider尚未配置，请提供API地址和鉴权方式");
  }
  async compareReleases(): Promise<GitChange[]> {
    throw new Error("GitTree provider尚未配置，请提供API地址和鉴权方式");
  }
}

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function textValue(...values: unknown[]): string | undefined {
  return values.find((value) => typeof value === "string" && value.length > 0) as string | undefined;
}

function numberValue(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function tagsFromEvent(event: JsonRecord): Record<string, string> {
  const source = event.tags;
  if (Array.isArray(source)) {
    return Object.fromEntries(source.flatMap((item) => {
      const entry = record(item);
      const key = textValue(entry.key);
      const value = textValue(entry.value);
      return key && value ? [[key, value]] : [];
    }));
  }
  return Object.fromEntries(Object.entries(record(source)).map(([key, value]) => [key, String(value)]));
}

function eventEntries(event: JsonRecord): JsonRecord[] {
  return Array.isArray(event.entries) ? event.entries.map(record) : [];
}

function exceptionValue(event: JsonRecord): JsonRecord {
  const entry = eventEntries(event).find((item) => item.type === "exception");
  const entryValues = record(entry?.data).values;
  const values = Array.isArray(entryValues) ? entryValues : record(event.exception).values;
  return Array.isArray(values) ? record(values.at(-1)) : {};
}

function sourceFrame(event: JsonRecord): JsonRecord {
  const frames = record(exceptionValue(event).stacktrace).frames;
  if (!Array.isArray(frames)) return {};
  return record([...frames].reverse().find((item) => record(item).inApp !== false) ?? frames.at(-1));
}

function normalizePageUrl(value: string | undefined): string {
  if (!value) return "/unknown";
  try {
    const url = new URL(value);
    return `${url.pathname}${url.search}`;
  } catch {
    return value;
  }
}

function severityFor(level: string | undefined, occurrences: number, users: number): FrontendException["severity"] {
  if (level === "fatal" || users >= 500) return "P0";
  if (users >= 50 || occurrences >= 200) return "P1";
  if (users >= 10 || occurrences >= 20) return "P2";
  return "P3";
}

export interface SentryProviderConfig {
  baseUrl: string;
  organization: string;
  authToken: string;
}

export class SentryProvider implements ExceptionProvider, SourceMapProvider, BreadcrumbProvider, ReleaseProvider, SentryWebhookIngestor {
  private exceptions = new Map<string, FrontendException>();
  private eventsBySession = new Map<string, JsonRecord>();
  private releases = new Map<string, ReleaseInfo | null>();

  constructor(private readonly config: SentryProviderConfig) {}

  private async request(path: string): Promise<JsonRecord> {
    const response = await fetch(`${this.config.baseUrl.replace(/\/$/, "")}${path}`, {
      headers: { Authorization: `Bearer ${this.config.authToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Sentry API ${response.status}: ${await response.text()}`);
    return record(await response.json());
  }

  async fromWebhook(payload: SentryWebhookEnvelope): Promise<FrontendException> {
    const payloadRecord = record(payload);
    const data = record(payloadRecord.data);
    let issue = record(data.issue ?? payloadRecord.issue);
    let event = record(data.event ?? payloadRecord.event);
    const issueId = textValue(issue.id, event.groupID, event.groupId, event.group_id);
    const eventId = textValue(event.eventID, event.eventId, event.event_id, event.id);
    if (issueId) {
      try { issue = { ...issue, ...await this.request(`/organizations/${encodeURIComponent(this.config.organization)}/issues/${encodeURIComponent(issueId)}/`) }; } catch { /* Webhook payload remains the fallback. */ }
      try {
        const selectedEvent = eventId || "recommended";
        event = { ...event, ...await this.request(`/organizations/${encodeURIComponent(this.config.organization)}/issues/${encodeURIComponent(issueId)}/events/${encodeURIComponent(selectedEvent)}/`) };
      } catch { /* Some webhook types already contain the complete event. */ }
    }
    const exception = this.toException(issue, event);
    this.exceptions.set(exception.id, exception);
    if (exception.sessionId) this.eventsBySession.set(exception.sessionId, event);
    return structuredClone(exception);
  }

  private toException(issue: JsonRecord, event: JsonRecord): FrontendException {
    const exception = exceptionValue(event);
    const frame = sourceFrame(event);
    const eventTags = tagsFromEvent(event);
    const contexts = record(event.contexts);
    const browser = record(contexts.browser);
    const os = record(contexts.os);
    const request = record(event.request);
    const release = record(event.release);
    const issueId = textValue(issue.id, event.groupID, event.groupId, event.group_id);
    const eventId = textValue(event.eventID, event.eventId, event.event_id, event.id) ?? crypto.randomUUID();
    const occurrences = numberValue(issue.count, 1);
    const users = numberValue(issue.userCount, 0);
    const type = textValue(exception.type, record(event.metadata).type, event.type, issue.title?.toString().split(":")[0]) ?? "Error";
    const message = textValue(exception.value, record(event.metadata).value, event.message, issue.title) ?? "Unknown frontend error";
    const sessionId = `sentry-${eventId}`;
    const filePath = textValue(frame.filename, frame.absPath);
    const project = record(issue.project);
    const level = textValue(event.level, issue.level);
    return {
      id: eventId,
      issueId,
      projectId: textValue(project.slug, project.id, event.projectSlug, event.project_slug, event.project) ?? "sentry-frontend",
      fingerprint: textValue(Array.isArray(event.fingerprints) ? event.fingerprints[0] : undefined, issueId, eventId) ?? eventId,
      type,
      message,
      stack: textValue(exception.stacktrace, event.stacktrace, filePath ? `${textValue(frame.function) ?? "anonymous"} (${filePath}:${numberValue(frame.lineNo)}:${numberValue(frame.colNo)})` : undefined),
      pageUrl: normalizePageUrl(textValue(request.url, event.transaction, issue.culprit)),
      release: textValue(release.version, event.release, issue.firstRelease, "unknown") ?? "unknown",
      environment: textValue(event.environment, eventTags.environment) === "production" ? "production" : "testing",
      severity: severityFor(level, occurrences, users),
      status: issue.status === "resolved" ? "resolved" : issue.status === "ignored" ? "ignored" : "pending",
      occurredAt: textValue(event.dateCreated, event.date_created, event.timestamp, issue.lastSeen, new Date().toISOString()) ?? new Date().toISOString(),
      occurrenceCount: occurrences,
      affectedUsers: users,
      browser: textValue(browser.name) ? `${textValue(browser.name)} ${textValue(browser.version) ?? ""}`.trim() : undefined,
      operatingSystem: textValue(os.name) ? `${textValue(os.name)} ${textValue(os.version) ?? ""}`.trim() : undefined,
      userId: textValue(record(event.user).id),
      sessionId,
      traceId: textValue(record(record(contexts.trace)).trace_id, eventTags.trace),
      tags: {
        ...eventTags,
        ...(filePath ? { "source.file": filePath } : {}),
        ...(frame.lineNo ? { "source.line": String(frame.lineNo) } : {}),
        ...(frame.colNo ? { "source.column": String(frame.colNo) } : {}),
        ...(textValue(frame.function) ? { "source.function": textValue(frame.function)! } : {}),
      },
    };
  }

  async listPending() { return [...this.exceptions.values()].filter((item) => item.status === "pending").map((item) => structuredClone(item)); }
  async getById(id: string) { return structuredClone(this.exceptions.get(id) ?? null); }

  async resolve({ exception }: { exception: FrontendException; request: InvestigationRequest }): Promise<SourceLocation | null> {
    const filePath = exception.tags["source.file"];
    if (!filePath) return null;
    return {
      filePath,
      line: numberValue(exception.tags["source.line"]),
      column: numberValue(exception.tags["source.column"]),
      functionName: exception.tags["source.function"],
    };
  }

  async listBySession(sessionId: string): Promise<Breadcrumb[]> {
    const event = this.eventsBySession.get(sessionId);
    const entry = eventEntries(event ?? {}).find((item) => item.type === "breadcrumbs");
    const values = record(entry?.data).values;
    if (!Array.isArray(values)) return [];
    return values.map((value) => {
      const item = record(value);
      const category = textValue(item.category, item.type) ?? "console";
      const normalized: Breadcrumb["category"] = category.includes("navigation") ? "navigation" : category.includes("click") ? "ui.click" : category.includes("http") || category.includes("xhr") || category.includes("fetch") ? "http" : "console";
      return { timestamp: textValue(item.timestamp, new Date().toISOString())!, category: normalized, message: textValue(item.message, record(item.data).url, category)!, data: record(item.data) };
    });
  }

  async listBySessionNetwork(sessionId: string): Promise<NetworkRequest[]> {
    const breadcrumbs = await this.listBySession(sessionId);
    return breadcrumbs.filter((item) => item.category === "http").map((item) => ({
      timestamp: item.timestamp,
      method: textValue(item.data?.method, "GET")!,
      url: textValue(item.data?.url, item.message)!,
      status: numberValue(item.data?.status_code ?? item.data?.status),
      durationMs: numberValue(item.data?.duration),
      requestBody: item.data?.request_body,
      responseBody: item.data?.response_body,
    }));
  }

  async getByRelease(release: string): Promise<ReleaseInfo | null> {
    if (this.releases.has(release)) return structuredClone(this.releases.get(release) ?? null);
    try {
      const data = await this.request(`/organizations/${encodeURIComponent(this.config.organization)}/releases/${encodeURIComponent(release)}/`);
      const lastDeploy = record(data.lastDeploy ?? (Array.isArray(data.deploys) ? data.deploys.at(-1) : undefined));
      const lastCommit = record(data.lastCommit);
      const previousRelease = record(data.previousRelease);
      const result: ReleaseInfo = {
        release,
        deployedAt: textValue(lastDeploy.dateFinished, lastDeploy.dateStarted, data.dateReleased, data.dateCreated, new Date().toISOString())!,
        ...(textValue(lastCommit.id, lastCommit.key, data.ref) ? { commit: textValue(lastCommit.id, lastCommit.key, data.ref)! } : {}),
        ...(textValue(previousRelease.version, typeof data.previousRelease === "string" ? data.previousRelease : undefined) ? { previousRelease: textValue(previousRelease.version, data.previousRelease)! } : {}),
      };
      this.releases.set(release, result);
      return structuredClone(result);
    } catch {
      this.releases.set(release, null);
      return null;
    }
  }
}

export class SentryNetworkProvider implements NetworkProvider {
  constructor(private readonly sentry: SentryProvider) {}
  listBySession(sessionId: string) { return this.sentry.listBySessionNetwork(sessionId); }
}

export interface GitHubProviderConfig { token: string; repository: string; releaseRefMap?: Record<string, string>; sourceRoot?: string; }

export class GitHubProvider implements GitProvider {
  constructor(private readonly config: GitHubProviderConfig) {}
  private ref(release: string | undefined) { return release ? this.config.releaseRefMap?.[release] ?? release.replace(/^[^@]+@/, "v") : undefined; }
  private sourcePath(filePath: string) {
    const withoutQuery = filePath.split(/[?#]/, 1)[0] ?? filePath;
    const normalized = withoutQuery
      .replace(/^(?:webpack|vite):\/\/[^/]*\//, "")
      .replace(/^app:\/\/\//, "")
      .replace(/^file:\/\/\//, "")
      .replace(/^(?:\.\.\/)+/, "")
      .replace(/^\/+/, "");
    const root = this.config.sourceRoot?.replace(/^\/+|\/+$/g, "");
    if (!root || normalized.startsWith(`${root}/`)) return normalized;
    return `${root}/${normalized}`;
  }
  private async request(path: string): Promise<any> {
    const response = await fetch(`https://api.github.com/repos/${this.config.repository}${path}`, {
      headers: { Authorization: `Bearer ${this.config.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`GitHub API ${response.status}: ${await response.text()}`);
    return response.json();
  }
  async getFile({ release, filePath }: { release: string; filePath: string }): Promise<string | null> {
    try {
      const sourcePath = this.sourcePath(filePath);
      const data = record(await this.request(`/contents/${sourcePath.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(this.ref(release) ?? release)}`));
      return typeof data.content === "string" ? Buffer.from(data.content, "base64").toString("utf8") : null;
    } catch { return null; }
  }
  async compareReleases(input: { baseRelease?: string; currentRelease: string; filePath?: string }): Promise<GitChange[]> {
    const base = this.ref(input.baseRelease);
    const head = this.ref(input.currentRelease);
    if (!head) return [];
    const sourcePath = input.filePath ? this.sourcePath(input.filePath) : undefined;
    if (!base) {
      const commit = record(await this.request(`/commits/${encodeURIComponent(head)}`));
      const commitData = record(commit.commit);
      const files = Array.isArray(commit.files) ? commit.files.map(record) : [];
      return files.filter((file) => !sourcePath || file.filename === sourcePath).map((file) => ({
        commit: textValue(commit.sha, head)!,
        author: textValue(record(commit.author).login, record(commitData.author).name, "unknown")!,
        message: textValue(commitData.message, "release change")!,
        filePath: textValue(file.filename, sourcePath, "unknown")!,
        diff: textValue(file.patch, "Binary or oversized diff")!,
      }));
    }
    const data = record(await this.request(`/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`));
    const commits = Array.isArray(data.commits) ? data.commits.map(record) : [];
    const files = Array.isArray(data.files) ? data.files.map(record) : [];
    return files.filter((file) => !sourcePath || file.filename === sourcePath).map((file) => {
      const commit = record(commits.at(-1));
      const commitData = record(commit.commit);
      return {
        commit: textValue(commit.sha, head)!, author: textValue(record(commit.author).login, record(commitData.author).name, "unknown")!,
        message: textValue(commitData.message, "release change")!, filePath: textValue(file.filename, sourcePath, "unknown")!, diff: textValue(file.patch, "Binary or oversized diff")!,
      };
    });
  }
}

export class FeishuNotificationProvider implements NotificationProvider {
  private reports: DiagnosticReport[] = [];
  constructor(private readonly webhookUrl: string) {}
  async send(report: DiagnosticReport) {
    const response = await fetch(this.webhookUrl, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ msg_type: "interactive", card: { header: { title: { tag: "plain_text", content: `前端异常诊断 · ${Math.round(report.confidence * 100)}%` }, template: report.confidence >= 0.8 ? "orange" : "blue" }, elements: [
        { tag: "markdown", content: `**摘要**\n${report.summary}\n\n**影响**\n${report.impact}\n\n**可能根因**\n${report.probableRootCause ?? report.uncertaintyReason ?? "证据不足"}` },
        { tag: "hr" },
        { tag: "markdown", content: `**建议动作**\n${report.recommendedActions.map((item, index) => `${index + 1}. ${item.title}：${item.description}`).join("\n")}` },
      ] } }),
    });
    if (!response.ok) throw new Error(`Feishu webhook ${response.status}: ${await response.text()}`);
    this.reports.push(structuredClone(report));
  }
  async list() { return structuredClone(this.reports); }
}

function parseReleaseRefMap(value: string | undefined): Record<string, string> {
  if (!value) return {};
  try { return record(JSON.parse(value)) as Record<string, string>; } catch { return {}; }
}

export function createProviderRegistryFromEnv(env: NodeJS.ProcessEnv = process.env): ProviderRegistry {
  const registry = createMockProviderRegistry();
  if (env.SENTRY_AUTH_TOKEN && env.SENTRY_ORG) {
    const sentry = new SentryProvider({ baseUrl: env.SENTRY_BASE_URL ?? "https://sentry.io/api/0", organization: env.SENTRY_ORG, authToken: env.SENTRY_AUTH_TOKEN });
    registry.exceptions = sentry;
    registry.sourceMap = sentry;
    registry.breadcrumbs = sentry;
    registry.network = new SentryNetworkProvider(sentry);
    registry.releases = sentry;
    registry.sentryWebhook = sentry;
  }
  if (env.GITHUB_TOKEN && env.GITHUB_REPOSITORY) registry.git = new GitHubProvider({ token: env.GITHUB_TOKEN, repository: env.GITHUB_REPOSITORY, releaseRefMap: parseReleaseRefMap(env.RELEASE_REF_MAP), sourceRoot: env.GITHUB_SOURCE_ROOT });
  if (env.FEISHU_WEBHOOK_URL) registry.notifications = new FeishuNotificationProvider(env.FEISHU_WEBHOOK_URL);
  return registry;
}
