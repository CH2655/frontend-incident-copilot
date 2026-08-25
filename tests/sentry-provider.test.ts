import { afterEach, describe, expect, it, vi } from "vitest";
import { GitHubProvider, SentryProvider } from "@fic/providers";

afterEach(() => vi.unstubAllGlobals());

describe("SentryProvider", () => {
  it("兼容Alert Rule Webhook的snake_case事件字段并拉取完整Issue", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/issues/7682166758/")) {
        return new Response(JSON.stringify({
          id: "7682166758",
          count: "1",
          userCount: 0,
          status: "unresolved",
          project: { id: "4511941003444224", slug: "javascript-react" },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (url.endsWith("/issues/7682166758/events/29ce7145db7248edb076fed58339b585/")) {
        return new Response(JSON.stringify({
          eventID: "29ce7145db7248edb076fed58339b585",
          groupID: "7682166758",
          environment: "production",
          release: { version: "demo-shop@1.0.0" },
          level: "error",
          dateCreated: "2026-08-20T04:50:00.000Z",
          exception: { values: [{
            type: "TypeError",
            value: "Cannot read properties of null (reading 'map')",
            stacktrace: { frames: [{ filename: "/src/main.tsx", function: "throwScenario", lineNo: 76, colNo: 23, inApp: true }] },
          }] },
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const provider = new SentryProvider({ baseUrl: "https://us.sentry.io/api/0", organization: "vic-i2", authToken: "test-token" });
    const exception = await provider.fromWebhook({
      action: "triggered",
      data: { event: {
        event_id: "29ce7145db7248edb076fed58339b585",
        group_id: "7682166758",
        project: "4511941003444224",
        release: "demo-shop@1.0.0",
      } },
    });

    expect(exception).toMatchObject({
      id: "29ce7145db7248edb076fed58339b585",
      issueId: "7682166758",
      projectId: "javascript-react",
      environment: "production",
      release: "demo-shop@1.0.0",
      type: "TypeError",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("从Release详情读取真实Commit并缓存结果", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      version: "demo-shop@1.0.0",
      dateReleased: "2026-08-25T08:00:00.000Z",
      lastCommit: { id: "884fc10abcdef1234567890" },
      previousRelease: { version: "demo-shop@0.9.0" },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new SentryProvider({ baseUrl: "https://us.sentry.io/api/0", organization: "vic-i2", authToken: "test-token" });
    await expect(provider.getByRelease("demo-shop@1.0.0")).resolves.toEqual({
      release: "demo-shop@1.0.0",
      commit: "884fc10abcdef1234567890",
      deployedAt: "2026-08-25T08:00:00.000Z",
      previousRelease: "demo-shop@0.9.0",
    });
    await provider.getByRelease("demo-shop@1.0.0");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("GitHubProvider", () => {
  it("将Sentry源码路径规范化为Monorepo文件路径", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      content: Buffer.from("export const release = true;", "utf8").toString("base64"),
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new GitHubProvider({ token: "test-token", repository: "owner/repository", sourceRoot: "apps/demo-shop" });
    await expect(provider.getFile({ release: "884fc10abcdef", filePath: "app:///src/main.tsx?debug=true" })).resolves.toBe("export const release = true;");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/contents/apps/demo-shop/src/main.tsx?ref=884fc10abcdef");
  });

  it("没有上一Release时使用当前Commit的文件变更", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      sha: "884fc10abcdef",
      author: { login: "chenhe" },
      commit: { message: "fix: guard null", author: { name: "Chen" } },
      files: [{ filename: "apps/demo-shop/src/main.tsx", patch: "+ guard null" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new GitHubProvider({ token: "test-token", repository: "owner/repository", sourceRoot: "apps/demo-shop" });
    await expect(provider.compareReleases({ currentRelease: "884fc10abcdef", filePath: "src/main.tsx" })).resolves.toEqual([{
      commit: "884fc10abcdef",
      author: "chenhe",
      message: "fix: guard null",
      filePath: "apps/demo-shop/src/main.tsx",
      diff: "+ guard null",
    }]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/commits/884fc10abcdef");
  });
});
