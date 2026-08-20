import { ChatOpenAI } from "@langchain/openai";
import type {
  DiagnosisDecision,
  DiagnosticEvidence,
  FilterResult,
  FrontendException,
} from "@fic/domain";
import { DiagnosisDecisionSchema, FilterResultSchema } from "@fic/domain";

export interface IncidentModel {
  classify(exception: FrontendException, ruleSignals: string[]): Promise<FilterResult>;
  diagnose(input: {
    exception: FrontendException;
    evidence: DiagnosticEvidence[];
    attempt: number;
    maxAttempts: number;
  }): Promise<DiagnosisDecision>;
}

function locationFor(exception: FrontendException) {
  if (exception.id === "evt-order-white-screen") return "src/pages/orders/OrderDetail.tsx";
  if (exception.id === "evt-chunk-load") return "src/router/lazy-routes.tsx";
  if (exception.id === "evt-api-contract") return "src/features/coupon/CouponList.tsx";
  return "";
}

export class MockIncidentModel implements IncidentModel {
  async classify(exception: FrontendException, ruleSignals: string[]): Promise<FilterResult> {
    const isChunk = exception.type === "ChunkLoadError";
    const isScriptError = exception.message === "Script error.";
    return FilterResultSchema.parse({
      shouldProcess: exception.environment === "production" && exception.status === "pending",
      category: isChunk ? "resource_error" : isScriptError ? "unknown" : "runtime_error",
      owner: isScriptError ? "unknown" : "frontend",
      priority: exception.severity,
      confidence: isScriptError ? 0.42 : 0.93,
      needsMoreContext: isScriptError,
      reason: isScriptError
        ? "错误缺少有效堆栈和来源信息，需要补充跨域脚本上下文"
        : "错误包含前端运行时堆栈、页面与发布版本，可继续自动诊断",
      matchedSignals: ruleSignals,
    });
  }

  async diagnose({ exception, evidence, attempt, maxAttempts }: Parameters<IncidentModel["diagnose"]>[0]): Promise<DiagnosisDecision> {
    const filePath = locationFor(exception);
    if (evidence.length === 0 && attempt < maxAttempts) {
      return DiagnosisDecisionSchema.parse({
        diagnosisComplete: false,
        hypotheses: [{
          cause: exception.type === "ChunkLoadError" ? "发布后旧页面仍引用失效Chunk" : "线上版本代码缺少空值保护",
          confidence: 0.62,
          reasoning: "初始异常类型和发布版本提示可能与最近前端发布相关，需要采集源码与运行上下文验证。",
          supportingEvidenceIds: [],
          contradictingEvidenceIds: [],
        }],
        investigationPlan: [
          { id: `${exception.id}-sm`, type: "source_map", reason: "将压缩堆栈还原到源码", parameters: {} },
          { id: `${exception.id}-bc`, type: "breadcrumbs", reason: "还原错误前用户行为", parameters: {} },
          { id: `${exception.id}-net`, type: "network", reason: "确认接口与资源请求状态", parameters: {} },
          { id: `${exception.id}-src`, type: "source_code", reason: "检查线上版本对应源码", parameters: { filePath } },
          { id: `${exception.id}-diff`, type: "git_diff", reason: "检查最近发布引入的相关变更", parameters: { filePath } },
          { id: `${exception.id}-rel`, type: "release", reason: "关联异常增长与发布时间", parameters: {} },
        ],
        report: null,
      });
    }

    const ids = evidence.map((item) => item.id);
    const roots: Record<string, { root: string; action: string; confidence: number }> = {
      "evt-order-white-screen": {
        root: "OrderDetail组件直接访问可能为空的order.customer.name；2.4.1版本删除了原有可选链保护。",
        action: "恢复customer空值保护并补充接口缺失customer字段的组件测试；高影响期间评估回滚2.4.1。",
        confidence: 0.94,
      },
      "evt-chunk-load": {
        root: "版本发布后，发布前打开的页面仍引用已从CDN移除的旧异步Chunk，懒加载时返回404。",
        action: "保留历史Chunk一段时间，并为ChunkLoadError增加一次刷新或版本更新提示。",
        confidence: 0.9,
      },
      "evt-api-contract": {
        root: "优惠券接口将data由数组变为null，前端CouponList直接调用map且未做空值兼容。",
        action: "前端将null归一化为空数组，同时为接口响应增加Schema校验并推动接口契约治理。",
        confidence: 0.92,
      },
    };
    const result = roots[exception.id];
    const complete = Boolean(result) && evidence.length > 0;
    const generatedAt = new Date().toISOString();
    return DiagnosisDecisionSchema.parse({
      diagnosisComplete: true,
      hypotheses: [{
        cause: result?.root ?? "现有信息不足，无法确认根因",
        confidence: result?.confidence ?? 0.35,
        reasoning: complete ? "Source Map、运行上下文、网络请求和Git变更相互印证。" : "缺少可用堆栈、源码或运行上下文。",
        supportingEvidenceIds: ids,
        contradictingEvidenceIds: [],
      }],
      investigationPlan: [],
      report: {
        exceptionId: exception.id,
        summary: `${exception.pageUrl} 发生 ${exception.type}`,
        impact: `${exception.occurrenceCount}次异常，影响${exception.affectedUsers}位用户，级别${exception.severity}`,
        probableRootCause: result?.root,
        confidence: result?.confidence ?? 0.35,
        diagnosisComplete: complete,
        uncertaintyReason: complete ? undefined : "缺少可还原的错误堆栈和上下文证据",
        hypotheses: [{
          cause: result?.root ?? "第三方脚本、跨域脚本或浏览器扩展均有可能",
          confidence: result?.confidence ?? 0.35,
          reasoning: complete ? "证据链完整" : "只有Script error通用消息，无法区分来源",
          supportingEvidenceIds: ids,
          contradictingEvidenceIds: [],
        }],
        recommendedActions: [{
          title: complete ? "修复并验证" : "补充可观测上下文",
          description: result?.action ?? "配置crossorigin并上传Source Map，补充脚本来源、Release和Breadcrumbs后重新诊断。",
          risk: complete ? "medium" : "low",
        }],
        generatedAt,
      },
    });
  }
}

export class OpenAIIncidentModel implements IncidentModel {
  private filterModel;
  private diagnoseModel;

  constructor(modelName: string) {
    const model = new ChatOpenAI({ model: modelName, temperature: 0 });
    this.filterModel = model.withStructuredOutput(FilterResultSchema, { name: "frontend_incident_filter" });
    this.diagnoseModel = model.withStructuredOutput(DiagnosisDecisionSchema, { name: "frontend_incident_diagnosis" });
  }

  async classify(exception: FrontendException, ruleSignals: string[]) {
    return this.filterModel.invoke([
      ["system", "你是前端线上异常分诊助手。结合规则信号判断是否值得诊断、异常类别和主要责任方向。证据不足时owner返回unknown，禁止虚构。"],
      ["human", JSON.stringify({ exception, ruleSignals })],
    ]);
  }

  async diagnose(input: Parameters<IncidentModel["diagnose"]>[0]) {
    return this.diagnoseModel.invoke([
      ["system", "你是前端线上异常诊断助手。首次诊断应生成调查计划；有证据后生成报告。所有结论必须引用给定evidence id，禁止虚构证据。"],
      ["human", JSON.stringify(input)],
    ]);
  }
}

export function createIncidentModel(): IncidentModel {
  return process.env.MODEL_PROVIDER === "openai"
    ? new OpenAIIncidentModel(process.env.OPENAI_MODEL ?? "gpt-4.1-mini")
    : new MockIncidentModel();
}
