import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Bot, CheckCircle2, ChevronRight, GitCommit, Play, Radio, SearchCode, TerminalSquare, ThumbsDown, ThumbsUp, Users } from "lucide-react";
import type { FrontendException, WorkflowSnapshot } from "@fic/domain";

const nodes = ["Filter", "Diagnose", "Trace", "Review", "Notify"];

function severityClass(severity: string) { return `severity severity-${severity.toLowerCase()}`; }
function statusLabel(status: string) {
  return ({ idle: "等待中", filtering: "正在分诊", diagnosing: "正在诊断", tracing: "正在取证", reviewing: "正在审核", waiting_review: "等待人工审核", notifying: "生成通知", completed: "已完成", failed: "失败" } as Record<string, string>)[status] ?? status;
}

interface HealthInfo { dataSource: "mock" | "live"; storage: string; queue: string; notification: string; }
interface WorkflowSummary { workflowId: string; }

export function App() {
  const [exceptions, setExceptions] = useState<FrontendException[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [workflow, setWorkflow] = useState<WorkflowSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    void fetch("/api/exceptions").then((r) => r.json()).then((data) => { setExceptions(data); setSelected(data.map((item: FrontendException) => item.id)); });
    void fetch("/api/health").then((r) => r.json()).then(setHealth);
    const discoverLatestWorkflow = () => {
      void fetch("/api/workflows?limit=1")
        .then((r) => r.json())
        .then((items: WorkflowSummary[]) => {
          const summary = items[0];
          if (!summary) return null;
          return fetch(`/api/workflows/${summary.workflowId}`).then((r) => r.json() as Promise<WorkflowSnapshot>);
        })
        .then((latest) => {
          if (!latest) return;
          setWorkflow((current) => !current || latest.workflowId === current.workflowId || latest.startedAt >= current.startedAt ? latest : current);
        });
    };
    discoverLatestWorkflow();
    const timer = window.setInterval(discoverLatestWorkflow, 1500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (workflow && ["completed", "failed", "waiting_review"].includes(workflow.status)) setLoading(false);
  }, [workflow?.status]);

  function subscribe(workflowId: string) {
    const source = new EventSource(`/api/workflows/${workflowId}/events`);
    source.addEventListener("snapshot", (event) => setWorkflow(JSON.parse((event as MessageEvent).data)));
    source.onerror = () => { source.close(); setLoading(false); };
  }

  async function runDiagnosis() {
    setLoading(true);
    const response = await fetch("/api/workflows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ exceptionIds: selected, requireReview: true }) });
    const { workflowId } = await response.json();
    subscribe(workflowId);
  }

  async function review(decision: "approved" | "rejected") {
    if (!workflow) return;
    setLoading(true);
    await fetch(`/api/workflows/${workflow.workflowId}/review`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, comment: decision === "approved" ? "诊断证据充分，同意发送通知" : "证据不足，需要人工继续排查" }),
    });
    subscribe(workflow.workflowId);
  }

  const reports = useMemo(() => workflow?.processedExceptions.flatMap((item) => item.report ? [item.report] : []) ?? [], [workflow]);
  const activeNode = workflow?.events.at(-1)?.node;
  const currentReport = workflow?.diagnosticReport ?? reports.at(-1);
  const currentProcessed = workflow?.processedExceptions.at(-1);

  return <main>
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Activity size={19}/></div><div><strong>Incident Copilot</strong><span>Frontend Intelligence</span></div></div>
      <div className="live-pill"><span className="live-dot"/> {health?.dataSource === "live" ? "Live Sentry" : "Mock environment"} · {health?.storage ?? "memory"}</div>
    </header>

    <section className="hero">
      <div><p className="eyebrow"><Bot size={15}/> LANGGRAPH DIAGNOSTIC AGENT</p><h1>让每一次前端异常<br/><em>都有迹可循。</em></h1><p className="subtitle">从 Sentry 告警到源码定位，用结构化证据还原故障现场。</p></div>
      <div className="hero-metric"><span>今日异常</span><strong>{exceptions.reduce((sum, item) => sum + item.occurrenceCount, 0)}</strong><small>影响 {exceptions.reduce((sum, item) => sum + item.affectedUsers, 0)} 位用户</small></div>
    </section>

    <section className="workflow-strip">
      <div className="workflow-title"><Radio size={16}/><span>STATEGRAPH</span></div>
      <div className="node-flow">{nodes.map((node, index) => <div className="node-wrap" key={`${node}-${index}`}><div className={`flow-node ${activeNode === node.toLowerCase() ? "active" : ""} ${workflow?.status === "completed" ? "done" : ""}`}><span>{index + 1}</span>{node}</div>{index < nodes.length - 1 && <ChevronRight size={15}/>}</div>)}</div>
      <div className={`workflow-status ${workflow?.status ?? "idle"}`}>{workflow ? statusLabel(workflow.status) : "尚未运行"}</div>
    </section>

    <div className="workspace-grid">
      <section className="panel incident-panel">
        <div className="panel-head"><div><span className="kicker">INCOMING SIGNALS</span><h2>待处理异常</h2></div><button className="run-button" disabled={loading || selected.length === 0} onClick={runDiagnosis}><Play size={15} fill="currentColor"/>{loading ? "诊断中" : "启动诊断"}</button></div>
        <div className="incident-list">{exceptions.map((item) => <button key={item.id} className={`incident-card ${selected.includes(item.id) ? "selected" : ""}`} onClick={() => setSelected((value) => value.includes(item.id) ? value.filter((id) => id !== item.id) : [...value, item.id])}>
          <div className="incident-top"><span className={severityClass(item.severity)}>{item.severity}</span><span className="incident-time">{new Date(item.occurredAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span></div>
          <h3>{item.type}</h3><p>{item.message}</p><div className="incident-meta"><span>{item.pageUrl}</span><span><Users size={12}/>{item.affectedUsers}</span></div>
        </button>)}</div>
      </section>

      <section className="panel activity-panel">
        <div className="panel-head"><div><span className="kicker">AGENT TIMELINE</span><h2>诊断轨迹</h2></div><TerminalSquare size={19}/></div>
        <div className="timeline">{workflow?.events.length ? workflow.events.map((event, index) => <div className="timeline-item" key={event.id}><div className={`timeline-dot ${index === workflow.events.length - 1 ? "current" : ""}`}>{index === workflow.events.length - 1 ? <Activity size={12}/> : <CheckCircle2 size={12}/>}</div><div><div className="timeline-row"><strong>{event.node?.toUpperCase() ?? "SYSTEM"}</strong><time>{new Date(event.timestamp).toLocaleTimeString("zh-CN")}</time></div><p>{event.message}</p></div></div>) : <div className="empty-state"><Activity size={28}/><p>选择异常并启动诊断</p><span>Agent 的每一步状态流转会实时显示在这里</span></div>}</div>
      </section>

      <section className="panel report-panel">
        <div className="panel-head"><div><span className="kicker">DIAGNOSTIC REPORT</span><h2>智能诊断报告</h2></div>{currentReport && <span className="confidence">{Math.round(currentReport.confidence * 100)}% 置信度</span>}</div>
        {currentReport ? <div className="report-content">
          <div className="report-summary"><AlertTriangle size={20}/><div><span>可能根因</span><strong>{currentReport.probableRootCause ?? currentReport.uncertaintyReason}</strong></div></div>
          <div className="report-section"><h4>影响范围</h4><p>{currentReport.impact}</p></div>
          <div className="report-section"><h4>证据链</h4><div className="evidence-tags">{currentReport.hypotheses[0]?.supportingEvidenceIds.map((id) => <span key={id}><SearchCode size={13}/>{id.replace("ev-", "")}</span>)}</div></div>
          <div className="report-section"><h4>建议动作</h4>{currentReport.recommendedActions.map((action) => <div className="action" key={action.title}><div><CheckCircle2 size={16}/></div><p><strong>{action.title}</strong>{action.description}</p><span>{action.risk}</span></div>)}</div>
          {workflow?.status === "waiting_review" && <div className="review-actions"><div><strong>需要人工确认</strong><span>批准后才会发送飞书等外部通知</span></div><button className="reject-button" onClick={() => review("rejected")}><ThumbsDown size={14}/>驳回</button><button className="approve-button" onClick={() => review("approved")}><ThumbsUp size={14}/>批准并通知</button></div>}
          <div className="report-footer"><GitCommit size={14}/> 线上版本 {currentProcessed?.exception.release ?? workflow?.currentException?.release} · {currentReport.generatedAt.slice(0, 19).replace("T", " ")}</div>
        </div> : <div className="empty-state report-empty"><Bot size={34}/><p>等待诊断结果</p><span>根因、证据与修复建议将在这里汇总</span></div>}
      </section>
    </div>
  </main>;
}
