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
type ReviewRating = "" | "yes" | "no";
interface ReviewMetrics {
  workflowCompletionRate: number | null;
  approvalRate: number | null;
  rootCauseAccuracy: number | null;
  evidenceSufficiencyRate: number | null;
  totalReviews: number;
}

const initialReviewForm = {
  rootCauseCorrect: "" as ReviewRating,
  evidenceSufficient: "" as ReviewRating,
  recommendationActionable: "" as ReviewRating,
  correctedOwner: "",
  correctedRootCause: "",
  rejectionReason: "",
  reviewer: "",
  comment: "",
};

function ratingValue(value: ReviewRating) { return value === "" ? undefined : value === "yes"; }
function metricLabel(value: number | null | undefined) { return value == null ? "--" : `${Math.round(value * 100)}%`; }
async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  if (!response.ok) throw new Error(`API ${response.status}: ${response.statusText}`);
  return response.json() as Promise<T>;
}

export function App() {
  const [exceptions, setExceptions] = useState<FrontendException[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [workflow, setWorkflow] = useState<WorkflowSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [metrics, setMetrics] = useState<ReviewMetrics | null>(null);
  const [reviewForm, setReviewForm] = useState(initialReviewForm);
  const [apiUnavailable, setApiUnavailable] = useState(false);

  const refreshMetrics = () => void fetchJson<ReviewMetrics>("/api/metrics/reviews").then(setMetrics).catch(() => setApiUnavailable(true));

  useEffect(() => {
    void fetchJson<FrontendException[]>("/api/exceptions").then((data) => { setExceptions(data); setSelected(data.map((item) => item.id)); setApiUnavailable(false); }).catch(() => setApiUnavailable(true));
    void fetchJson<HealthInfo>("/api/health").then((data) => { setHealth(data); setApiUnavailable(false); }).catch(() => setApiUnavailable(true));
    refreshMetrics();
    const discoverLatestWorkflow = () => {
      void fetchJson<WorkflowSummary[]>("/api/workflows?limit=1")
        .then((items: WorkflowSummary[]) => {
          const summary = items[0];
          if (!summary) return null;
          return fetchJson<WorkflowSnapshot>(`/api/workflows/${summary.workflowId}`);
        })
        .then((latest) => {
          if (!latest) return;
          setApiUnavailable(false);
          setWorkflow((current) => !current || latest.workflowId === current.workflowId || latest.startedAt >= current.startedAt ? latest : current);
        })
        .catch(() => setApiUnavailable(true));
    };
    discoverLatestWorkflow();
    const timer = window.setInterval(discoverLatestWorkflow, 1500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (workflow && ["completed", "failed", "waiting_review"].includes(workflow.status)) {
      setLoading(false);
      refreshMetrics();
    }
  }, [workflow?.status]);

  function subscribe(workflowId: string) {
    const source = new EventSource(`/api/workflows/${workflowId}/events`);
    source.addEventListener("snapshot", (event) => setWorkflow(JSON.parse((event as MessageEvent).data)));
    source.onerror = () => { source.close(); setLoading(false); };
  }

  async function runDiagnosis() {
    setLoading(true);
    try {
      const { workflowId } = await fetchJson<{ workflowId: string }>("/api/workflows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ exceptionIds: selected, requireReview: true }) });
      setApiUnavailable(false);
      subscribe(workflowId);
    } catch {
      setApiUnavailable(true);
      setLoading(false);
    }
  }

  async function review(decision: "approved" | "rejected") {
    if (!workflow) return;
    setLoading(true);
    try {
      await fetchJson(`/api/workflows/${workflow.workflowId}/review`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          rootCauseCorrect: ratingValue(reviewForm.rootCauseCorrect),
          evidenceSufficient: ratingValue(reviewForm.evidenceSufficient),
          recommendationActionable: ratingValue(reviewForm.recommendationActionable),
          correctedOwner: reviewForm.correctedOwner || undefined,
          correctedRootCause: reviewForm.correctedRootCause || undefined,
          rejectionReason: decision === "rejected" ? reviewForm.rejectionReason || "other" : undefined,
          reviewer: reviewForm.reviewer || undefined,
          comment: reviewForm.comment || undefined,
        }),
      });
      setApiUnavailable(false);
      subscribe(workflow.workflowId);
    } catch {
      setApiUnavailable(true);
      setLoading(false);
    }
  }

  const reports = useMemo(() => workflow?.processedExceptions.flatMap((item) => item.report ? [item.report] : []) ?? [], [workflow]);
  const activeNode = workflow?.events.at(-1)?.node;
  const currentReport = workflow?.diagnosticReport ?? reports.at(-1);
  const currentProcessed = workflow?.processedExceptions.at(-1);

  return <main>
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Activity size={19}/></div><div><strong>Incident Copilot</strong><span>Frontend Intelligence</span></div></div>
      <div className={`live-pill ${apiUnavailable ? "offline" : ""}`}><span className="live-dot"/> {apiUnavailable ? "API unavailable" : health?.dataSource === "live" ? "Live Sentry" : "Mock environment"} · {health?.storage ?? "memory"}</div>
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

    <section className="metrics-strip">
      <div><span>闭环完成率</span><strong>{metricLabel(metrics?.workflowCompletionRate)}</strong></div>
      <div><span>审核通过率</span><strong>{metricLabel(metrics?.approvalRate)}</strong></div>
      <div><span>根因正确率</span><strong>{metricLabel(metrics?.rootCauseAccuracy)}</strong></div>
      <div><span>证据充分率</span><strong>{metricLabel(metrics?.evidenceSufficiencyRate)}</strong></div>
      <small>{metrics?.totalReviews ?? 0} 条结构化审核</small>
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
          {workflow?.status === "waiting_review" && <div className="review-card">
            <div className="review-heading"><strong>结构化人工审核</strong><span>审核通过后才会发送飞书等外部通知</span></div>
            <div className="review-quality-grid">
              <label>根因判断<select value={reviewForm.rootCauseCorrect} onChange={(event) => setReviewForm((value) => ({ ...value, rootCauseCorrect: event.target.value as ReviewRating }))}><option value="">未评价</option><option value="yes">正确</option><option value="no">不正确</option></select></label>
              <label>证据充分<select value={reviewForm.evidenceSufficient} onChange={(event) => setReviewForm((value) => ({ ...value, evidenceSufficient: event.target.value as ReviewRating }))}><option value="">未评价</option><option value="yes">充分</option><option value="no">不足</option></select></label>
              <label>建议可执行<select value={reviewForm.recommendationActionable} onChange={(event) => setReviewForm((value) => ({ ...value, recommendationActionable: event.target.value as ReviewRating }))}><option value="">未评价</option><option value="yes">可执行</option><option value="no">不可执行</option></select></label>
            </div>
            <div className="review-detail-grid">
              <label>纠正责任方<select value={reviewForm.correctedOwner} onChange={(event) => setReviewForm((value) => ({ ...value, correctedOwner: event.target.value }))}><option value="">无需纠正</option><option value="frontend">前端</option><option value="backend">服务端</option><option value="infrastructure">运维</option><option value="unknown">未知</option></select></label>
              <label>驳回原因<select value={reviewForm.rejectionReason} onChange={(event) => setReviewForm((value) => ({ ...value, rejectionReason: event.target.value }))}><option value="">请选择</option><option value="incorrect_root_cause">根因错误</option><option value="insufficient_evidence">证据不足</option><option value="wrong_owner">责任方错误</option><option value="unactionable_recommendation">建议不可执行</option><option value="missing_context">缺少上下文</option><option value="security_risk">安全风险</option><option value="other">其他</option></select></label>
            </div>
            <input className="review-input" placeholder="审核人（可选）" value={reviewForm.reviewer} onChange={(event) => setReviewForm((value) => ({ ...value, reviewer: event.target.value }))}/>
            <input className="review-input" placeholder="修正后的根因（可选）" value={reviewForm.correctedRootCause} onChange={(event) => setReviewForm((value) => ({ ...value, correctedRootCause: event.target.value }))}/>
            <textarea className="review-input" placeholder="审核意见（可选）" value={reviewForm.comment} onChange={(event) => setReviewForm((value) => ({ ...value, comment: event.target.value }))}/>
            <div className="review-actions"><button className="reject-button" disabled={loading} onClick={() => review("rejected")}><ThumbsDown size={14}/>驳回</button><button className="approve-button" disabled={loading} onClick={() => review("approved")}><ThumbsUp size={14}/>批准并通知</button></div>
          </div>}
          <div className="report-footer"><GitCommit size={14}/> 线上版本 {currentProcessed?.exception.release ?? workflow?.currentException?.release} · {currentReport.generatedAt.slice(0, 19).replace("T", " ")}</div>
        </div> : <div className="empty-state report-empty"><Bot size={34}/><p>等待诊断结果</p><span>根因、证据与修复建议将在这里汇总</span></div>}
      </section>
    </div>
  </main>;
}
