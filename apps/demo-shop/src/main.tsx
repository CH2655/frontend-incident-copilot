import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import * as Sentry from "@sentry/react";
import "./styles.css";

const release = import.meta.env.VITE_SENTRY_RELEASE || "demo-shop@local";
const releaseCommit = import.meta.env.VITE_RELEASE_COMMIT || "unknown";
const dsn = import.meta.env.VITE_SENTRY_DSN;
const sentryEnvironment = import.meta.env.VITE_SENTRY_ENVIRONMENT || (import.meta.env.MODE === "production" ? "production" : "testing");
const errorSampleRate = Number(import.meta.env.VITE_SENTRY_ERROR_SAMPLE_RATE ?? 1);
const tracesSampleRate = Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE || 0);
const sentryDebug = import.meta.env.VITE_SENTRY_DEBUG === "true";

if (dsn) {
  Sentry.init({
    dsn,
    release,
    environment: sentryEnvironment,
    sampleRate: errorSampleRate,
    tracesSampleRate,
    debug: sentryDebug,
    sendDefaultPii: false,
    beforeSend(event) {
      event.tags = { ...event.tags, demo: "frontend-incident-copilot", "release.commit": releaseCommit };
      return event;
    },
  });
}

const scenarios = [
  { id: "white-screen", title: "订单详情白屏", description: "customer字段缺失，组件直接读取name", route: "/orders/20260812001", level: "P1" },
  { id: "chunk-load", title: "异步Chunk加载失败", description: "发布后旧页面请求已删除的资源", route: "/checkout", level: "P2" },
  { id: "api-contract", title: "接口契约变化", description: "优惠券data由数组变成null", route: "/checkout", level: "P2" },
] as const;

function throwScenario(id: typeof scenarios[number]["id"]) {
  Sentry.addBreadcrumb({ category: "ui.click", message: `触发演示故障：${id}`, level: "info" });
  if (id === "white-screen") {
    const order = { id: "20260812001", customer: undefined } as unknown as { id: string; customer: { name: string } };
    return order.customer.name;
  }
  if (id === "chunk-load") {
    const error = new Error("Loading chunk 328 failed (404: /assets/checkout.328.old.js)");
    error.name = "ChunkLoadError";
    throw error;
  }
  const response = { data: null } as unknown as { data: Array<{ id: string }> };
  return response.data.map((item) => item.id).join(",");
}

function App() {
  const [lastEventId, setLastEventId] = useState<string>();
  const [message, setMessage] = useState("等待触发故障");
  const [sending, setSending] = useState(false);
  async function trigger(id: typeof scenarios[number]["id"]) {
    if (sending) return;
    setSending(true);
    setLastEventId(undefined);
    try {
      throwScenario(id);
    } catch (error) {
      if (!dsn) {
        setMessage("异常已捕获；配置VITE_SENTRY_DSN后会发送到Sentry");
        setSending(false);
        return;
      }
      let eventId = "";
      Sentry.withScope((scope) => {
        scope.setTag("scenario", id);
        scope.setTag("route", scenarios.find((item) => item.id === id)?.route ?? "/");
        scope.setFingerprint(["frontend-incident-copilot", id]);
        eventId = Sentry.captureException(error);
      });
      setLastEventId(eventId);
      setMessage("异常已捕获，正在发送到Sentry...");
      const flushed = await Sentry.flush(5_000);
      setMessage(flushed
        ? "Sentry发送队列已完成，等待服务端处理与告警"
        : "Sentry发送超时；请检查网络、浏览器拦截或Sentry限流");
    } finally {
      setSending(false);
    }
  }
  return <main>
    <header><div><span className="logo">DS</span><strong>Demo Shop</strong></div><span className={dsn ? "connected" : "offline"}>{dsn ? "Sentry已连接" : "本地演示"}</span></header>
    <section className="intro"><p>INCIDENT LAB · {release} · {releaseCommit.slice(0, 8)}</p><h1>前端故障实验商店</h1><span>点击场景会执行真实的错误代码；页面保留用于观察上报结果。</span></section>
    <section className="scenarios">{scenarios.map((scenario) => <article key={scenario.id}>
      <div className="card-top"><span>{scenario.level}</span><code>{scenario.route}</code></div>
      <h2>{scenario.title}</h2><p>{scenario.description}</p>
      <button disabled={sending} onClick={() => void trigger(scenario.id)}>{sending ? "发送中..." : "触发异常"}</button>
    </article>)}</section>
    <section className="result"><span className="pulse"/><div><strong>{message}</strong>{lastEventId && <code>Event ID · {lastEventId}</code>}</div></section>
  </main>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App/></StrictMode>);
