import { config as loadDotEnv } from "dotenv";
import Fastify from "fastify";

loadDotEnv({ path: process.env.ENV_FILE ?? "../../.env", quiet: true });

const app = Fastify({ logger: true, bodyLimit: 1_048_576 });
const internalApiUrl = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:3101";
const port = Number(process.env.WEBHOOK_GATEWAY_PORT ?? 3102);

app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_request, body, done) => {
  done(null, Buffer.isBuffer(body) ? body : Buffer.from(body));
});

app.post<{ Body: Buffer }>("/api/webhooks/sentry", async (request, reply) => {
  const signature = request.headers["sentry-hook-signature"];
  if (typeof signature !== "string") {
    return reply.code(401).send({ error: "缺少Sentry Webhook签名" });
  }

  try {
    const response = await fetch(`${internalApiUrl}/api/webhooks/sentry`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sentry-hook-signature": signature,
      },
      body: request.body.toString("utf8"),
    });
    const contentType = response.headers.get("content-type") ?? "application/json; charset=utf-8";
    return reply.code(response.status).header("content-type", contentType).send(await response.text());
  } catch (error) {
    request.log.error({ err: error }, "failed to forward Sentry webhook");
    return reply.code(502).send({ error: "Agent API暂时不可用" });
  }
});

app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "Not Found" }));

await app.listen({ port, host: "127.0.0.1" });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
