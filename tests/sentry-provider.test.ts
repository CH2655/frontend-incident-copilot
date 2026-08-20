import { afterEach, describe, expect, it, vi } from "vitest";
import { SentryProvider } from "@fic/providers";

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
});
