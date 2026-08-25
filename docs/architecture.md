# 线上架构与关键设计

## 请求链路

```text
Browser → Sentry Event → Sentry Issue/Alert → POST /api/webhooks/sentry
        → 验签 → Payload标准化 → 幂等登记 → Redis队列 → LangGraph Worker
        → Filter → Diagnose → Trace → Diagnose → Review → Notify
```

API在接收Webhook后返回202，耗时诊断由Worker执行。`REDIS_URL`为空时使用进程内队列；配置后切换BullMQ。`DATABASE_URL`为空时使用内存存储和MemorySaver；配置后工作流快照与LangGraph Checkpoint都写入PostgreSQL。

## 模型与确定性代码边界

- Filter：确定性规则完成硬过滤，模型处理归属、类别和模糊场景。
- Diagnose：模型生成调查计划，并基于证据生成结构化报告。
- Trace：只执行Provider，不允许模型伪造Source Map、网络请求或Git变更。
- Review：生产告警通过LangGraph Interrupt暂停，人工批准后恢复。
- Notify：只发送审核后的报告，模型不直接操作外部系统。

## 幂等

Webhook幂等键：`projectId:issueId或fingerprint:release:action`。

同一Issue、Release和告警动作只启动一次诊断。PostgreSQL使用`webhook_events.idempotency_key`唯一主键保证并发下也不会重复；内存模式用于本地演示。

## 数据源切换

`createProviderRegistryFromEnv()`先创建Mock Registry，再根据环境变量覆盖真实Provider：

- Sentry：Issue/Event、Source Map解混淆堆栈、Breadcrumb、网络上下文、Release及`lastCommit`。
- GitHub：按事件`release.commit`或Sentry Release `lastCommit`读取对应版本源码及前后版本Diff。
- 飞书：Interactive Card通知。

StateGraph不依赖具体外部平台，因此更换GitLab、企业微信或自建监控时只需要实现Provider接口。

## 安全边界

- 生产环境没有`SENTRY_WEBHOOK_SECRET`时不接受未签名Webhook。
- Token只通过环境变量注入，不下发浏览器。
- Demo Shop默认关闭PII上报。
- 自动修复、提PR和回滚不在当前授权范围内，报告必须人工批准后才能通知。

## Agent评测闭环

```text
Golden Case（异常 + 人工标签）
  → 完整StateGraph回放
  → 提取Filter结果、Trace证据、最终报告和Outcome
  → 确定性评分
  → 版本基线与回归差异
```

评测不直接比较整段自然语言是否完全相同，而是拆成可解释维度：是否进入诊断、异常类别、主要责任方、处理结果、诊断是否完成、根因/建议关键词召回、必要证据覆盖率、证据引用有效性、置信度范围和Brier Score。

`golden-v1`包含10条合成黄金用例，覆盖空值白屏、发布Chunk失效、接口契约变化、跨域Script error，以及测试环境、影响量和Release上下文变体。接口契约用例故意保留当前模型的分类差距，避免评测退化成“必然100%”的实现自测。

Mock基线只用于验证工作流和评分器的确定性回归。真实模型指标必须通过`eval:live`单独运行，并在扩大为真实脱敏样本、经过人工复核后才能作为生产效果数据。
