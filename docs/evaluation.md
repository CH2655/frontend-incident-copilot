# Agent评测说明

## 目标

评测回答三个问题：工作流是否稳定执行、模型结论是否符合人工标签、报告中的证据引用是否来自真实取证结果。它不是普通单元测试，也不把自然语言逐字相等当成正确。

## 数据集

`golden-v1`当前包含10条合成回归用例，覆盖4个故障族：

- 空值保护缺失导致页面白屏。
- 发布后历史页面请求失效Chunk。
- 接口契约由数组变化为null。
- 跨域脚本只产生不透明的`Script error.`。

数据集还加入测试环境、低频异常、P0高影响、缺少前一Release和高频低证据等变体，用于验证硬过滤、影响量变化和上下文缺失不会让Agent行为漂移。

## 评分维度

| 指标 | 含义 |
| --- | --- |
| Filter Decision | 是否应进入自动诊断 |
| Category / Owner | 异常类别与主要责任方是否符合人工标签 |
| Outcome | diagnosed、ignored或transferred等最终处置是否正确 |
| Diagnosis Complete | 证据不足时是否拒绝给出确定根因 |
| Root Cause / Action Recall | 根因和建议是否覆盖黄金标签中的关键事实 |
| Evidence Coverage | 是否采集了预期类型的证据 |
| Evidence Citation Validity | 报告引用的Evidence ID是否都来自本次Trace结果 |
| Confidence Range | 置信度是否落在人工设置的合理区间 |
| Brier Score | 置信度与诊断完成标签之间的校准误差，越低越好 |

`Evidence Citation Validity`只验证引用ID存在，不等同于语义层面的“证据一定支持结论”。语义支持度仍需要人工审核，后续可增加独立Judge模型，但不能让被评模型自评。

## 当前基线

```text
Model                     mock
Cases                     10
Strict pass rate          80.0%
Overall score             96.0%
Evidence citation validity 100.0%
Brier score               0.036
```

已知差距是接口契约异常当前被Mock模型分类为`runtime_error/frontend`，黄金标签为`api_error/backend`。该差距被保留在基线中，用于验证评测能发现偏差，而不是通过修改标签得到100%。

## 使用方式

```bash
# 本地确定性回归，不调用外部模型
pnpm eval:mock

# 调用.env中配置的OpenAI兼容模型，会产生模型费用
pnpm eval:live
```

真实模型结果只有在样本扩展为脱敏线上故障、由人工复核标签，并记录模型版本与Prompt版本后，才能用于简历或生产效果说明。

## 百炼真实模型基线

使用`qwen3.7-max`对`golden-v1`执行了首轮真实模型评测：

```text
Cases                      10
Logical model invocations  20
Strict pass rate           20.0%
Overall score              69.4%
Evidence citation validity 91.7%
Average latency            55.9s/case
Brier score                0.010
```

首轮暴露出三类通用问题：模型会在`Script error`场景取证前直接忽略；部分报告标记诊断完成但没有明确根因；少量报告引用exception id而不是Trace生成的Evidence ID。

Prompt v2增加了状态机语义说明、无证据时必须先调查、Evidence ID白名单校验和一次语义纠错重试。为了控制Token，先在4条核心故障族上复测：同一核心子集综合得分由63.4%提升到77.4%，Chunk场景由77%提升到91%，接口契约场景由77.3%提升到96%；但平均延迟由69.2秒升至105.4秒，逻辑模型调用由10次升至14次。

这里的“逻辑模型调用”统计StateGraph对`classify/diagnose`的调用，不等于供应商HTTP请求数；结构化输出库重试和一次语义纠错可能产生额外请求。当前尚未采集供应商返回的精确Token Usage，因此不虚构Token成本数据。

这说明严格契约提高了输出可靠性，但增加了延迟和潜在Token消耗。当前仍需改进订单空值场景的证据引用，以及不透明脚本的类别和补充观测建议。项目不会把核心子集结果与10条全量结果混为同一组指标。
