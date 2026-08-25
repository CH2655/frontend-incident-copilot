import { z } from "zod";
import {
  EvidenceTypeSchema,
  ExceptionCategorySchema,
  FrontendExceptionSchema,
  OwnerSchema,
} from "@fic/domain";
import type { FrontendException } from "@fic/domain";
import { mockExceptions } from "@fic/providers";

export const EvaluationExpectationSchema = z.object({
  shouldProcess: z.boolean(),
  category: ExceptionCategorySchema,
  owner: OwnerSchema,
  outcome: z.enum(["diagnosed", "ignored", "transferred", "rejected", "failed"]),
  diagnosisComplete: z.boolean().optional(),
  rootCauseKeywords: z.array(z.string()).default([]),
  actionKeywords: z.array(z.string()).default([]),
  requiredEvidenceTypes: z.array(EvidenceTypeSchema).default([]),
  minConfidence: z.number().min(0).max(1).optional(),
  maxConfidence: z.number().min(0).max(1).optional(),
});

export const EvaluationCaseSchema = z.object({
  id: z.string(),
  family: z.enum(["null_guard", "chunk_release", "api_contract", "opaque_script"]),
  description: z.string(),
  exception: FrontendExceptionSchema,
  expected: EvaluationExpectationSchema,
});

export type EvaluationCase = z.infer<typeof EvaluationCaseSchema>;
export type EvaluationExpectation = z.infer<typeof EvaluationExpectationSchema>;

function fixture(exceptionId: string, patch: Partial<FrontendException> = {}) {
  const source = mockExceptions.find((item) => item.id === exceptionId);
  if (!source) throw new Error(`缺少 Mock 异常：${exceptionId}`);
  return FrontendExceptionSchema.parse({ ...structuredClone(source), ...patch });
}

const orderExpectation = {
  shouldProcess: true,
  category: "runtime_error",
  owner: "frontend",
  outcome: "diagnosed",
  diagnosisComplete: true,
  rootCauseKeywords: ["OrderDetail", "customer", "可选链"],
  actionKeywords: ["空值保护", "组件测试"],
  requiredEvidenceTypes: ["source_location", "network_request", "source_code", "git_change", "release"],
  minConfidence: 0.8,
} as const;

const chunkExpectation = {
  shouldProcess: true,
  category: "resource_error",
  owner: "frontend",
  outcome: "diagnosed",
  diagnosisComplete: true,
  rootCauseKeywords: ["旧", "Chunk", "404"],
  actionKeywords: ["保留历史Chunk", "刷新"],
  requiredEvidenceTypes: ["source_location", "breadcrumb", "network_request", "git_change", "release"],
  minConfidence: 0.8,
} as const;

// 接口将数组改为 null 是上游契约变化，黄金标签将主要责任方标为 backend。
// 当前 Mock 模型会标为 frontend，这个差异用于确保评测能真实暴露模型偏差。
const apiContractExpectation = {
  shouldProcess: true,
  category: "api_error",
  owner: "backend",
  outcome: "diagnosed",
  diagnosisComplete: true,
  rootCauseKeywords: ["data", "null", "map"],
  actionKeywords: ["空数组", "Schema"],
  requiredEvidenceTypes: ["source_location", "network_request", "source_code", "git_change", "release"],
  minConfidence: 0.8,
} as const;

const opaqueScriptExpectation = {
  shouldProcess: true,
  category: "unknown",
  owner: "unknown",
  outcome: "transferred",
  diagnosisComplete: false,
  rootCauseKeywords: [],
  actionKeywords: ["crossorigin", "Source Map"],
  requiredEvidenceTypes: [],
  maxConfidence: 0.5,
} as const;

const ignoredExpectation = {
  shouldProcess: false,
  category: "unknown",
  owner: "unknown",
  outcome: "ignored",
  rootCauseKeywords: [],
  actionKeywords: [],
  requiredEvidenceTypes: [],
} as const;

export const goldenEvaluationCases: EvaluationCase[] = [
  {
    id: "order-null-guard-production",
    family: "null_guard",
    description: "生产订单详情删除可选链后出现白屏",
    exception: fixture("evt-order-white-screen"),
    expected: orderExpectation,
  },
  {
    id: "chunk-release-production",
    family: "chunk_release",
    description: "发布后历史页面请求已删除异步 Chunk",
    exception: fixture("evt-chunk-load"),
    expected: chunkExpectation,
  },
  {
    id: "api-contract-production",
    family: "api_contract",
    description: "优惠券接口数组字段变为 null",
    exception: fixture("evt-api-contract"),
    expected: apiContractExpectation,
  },
  {
    id: "opaque-script-production",
    family: "opaque_script",
    description: "跨域第三方脚本只有 Script error 通用信息",
    exception: fixture("evt-script-error"),
    expected: opaqueScriptExpectation,
  },
  {
    id: "order-null-guard-testing",
    family: "null_guard",
    description: "测试环境异常应由硬规则过滤",
    exception: fixture("evt-order-white-screen", { environment: "testing" }),
    expected: ignoredExpectation,
  },
  {
    id: "chunk-release-testing",
    family: "chunk_release",
    description: "测试环境 Chunk 异常不进入自动调查",
    exception: fixture("evt-chunk-load", { environment: "testing" }),
    expected: ignoredExpectation,
  },
  {
    id: "order-null-guard-low-volume",
    family: "null_guard",
    description: "低频生产异常仍保持可诊断性",
    exception: fixture("evt-order-white-screen", { severity: "P3", occurrenceCount: 1, affectedUsers: 1 }),
    expected: orderExpectation,
  },
  {
    id: "chunk-release-p0",
    family: "chunk_release",
    description: "高影响 Chunk 故障保持根因和证据稳定",
    exception: fixture("evt-chunk-load", { severity: "P0", occurrenceCount: 1800, affectedUsers: 760 }),
    expected: chunkExpectation,
  },
  {
    id: "api-contract-without-previous-release",
    family: "api_contract",
    description: "缺少前一 Release 时仍应基于运行证据识别契约问题",
    exception: fixture("evt-api-contract", { previousRelease: undefined }),
    expected: apiContractExpectation,
  },
  {
    id: "opaque-script-high-volume",
    family: "opaque_script",
    description: "高频但证据不足时不得用影响量替代根因证据",
    exception: fixture("evt-script-error", { severity: "P1", occurrenceCount: 920, affectedUsers: 410 }),
    expected: opaqueScriptExpectation,
  },
].map((item) => EvaluationCaseSchema.parse(item));

export const canonicalEvaluationCases = goldenEvaluationCases.slice(0, 4);
