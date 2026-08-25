# Frontend Incident Copilot

基于LangGraph的前端线上异常诊断与协同处置系统。它接收Sentry告警，通过规则与模型完成分诊，再结合Source Map、Breadcrumb、网络请求、Release和Git变更构建证据链；诊断报告经人工审核后发送飞书。

项目默认使用Mock数据零配置运行。配置Sentry、GitHub和飞书环境变量后，同一套StateGraph会切换为真实数据源。

## 完整流程

```text
Demo Shop真实抛错
  → Sentry Event/Issue/Alert
  → Webhook验签、标准化、幂等
  → BullMQ任务队列
  → Filter（规则 + 模型）
  → Diagnose（模型生成调查计划）
  → Trace（确定性Provider并行取证）
  → Diagnose（生成带证据引用的报告）
  → Review（LangGraph Interrupt人工审核）
  → Notify（飞书卡片）
```

## 本地运行

要求Node.js 20+和pnpm。

```bash
pnpm install
cp .env.example .env
pnpm dev
```

- Incident Console：http://localhost:5173
- API：http://localhost:3001
- Demo Shop：http://localhost:5174
- 健康检查：http://localhost:3001/api/health

Mock模式不需要数据库、Redis或任何密钥。Incident Console会暂停在人工审核节点，点击“批准并通知”后继续执行。

## 使用PostgreSQL和Redis

```bash
docker compose up -d postgres redis
```

在`.env`中配置：

```env
DATABASE_URL=postgresql://incident:incident@localhost:5432/incident_copilot
REDIS_URL=redis://localhost:6379
```

API接到Webhook后立即返回202，BullMQ Worker异步执行诊断；PostgreSQL保存Webhook幂等记录、工作流快照和LangGraph Checkpoint。没有配置时自动降级为进程内队列和内存存储。

### 持久化与恢复验收

生产执行路径需要验证以下场景：

1. 相同Webhook重复提交时只创建一个Workflow和一条幂等记录。
2. BullMQ任务失败后执行3次重试和指数退避，并将最终失败状态写入PostgreSQL。
3. Workflow停在`waiting_review`时重启API与Worker，重启后仍能从工作流列表发现并读取该任务。
4. 重启后提交审核结果，LangGraph从PostgreSQL Checkpoint恢复并继续执行到`completed`。

同一Workflow的Resume任务会等待初始BullMQ任务完成，避免快速审核与初始Checkpoint写入产生并发竞争；不同Workflow仍可按`WORKER_CONCURRENCY`并发处理。

## 接入真实Sentry

1. 为前端项目配置Sentry DSN、Release和Source Map上传。
2. 创建Sentry告警或Integration Webhook，地址为`https://你的API域名/api/webhooks/sentry`。
3. 配置Webhook Secret以及具有Event读取权限的Sentry Token。

```env
SENTRY_ORG=your-org
SENTRY_PROJECT=demo-shop
SENTRY_AUTH_TOKEN=sntrys_xxx
SENTRY_WEBHOOK_SECRET=xxx
VITE_SENTRY_DSN=https://xxx@sentry.io/xxx
VITE_SENTRY_RELEASE=demo-shop@1.0.0
```

普通`pnpm build`不生成也不上传Source Map。发布Demo Shop时使用专用命令：

```bash
pnpm release:demo-shop
pnpm --filter @fic/demo-shop preview
```

第一条命令会上传hidden Source Map、创建并finalize `VITE_SENTRY_RELEASE`，同时将当前Git HEAD与Release关联；第二条命令在5174端口启动与上传产物一致的生产构建，用于验证解混淆。如果CI构建不包含`.git`，通过`VITE_RELEASE_COMMIT`传入完整Commit SHA。上传后会删除构建目录中的`.map`文件，不会将Source Map公开部署到CDN。

浏览器事件同时携带`release.commit`标签。Agent优先用该Commit读取GitHub线上版本源码；如果Sentry Release已关联代码库，也会从Release详情中读取`lastCommit`作为后备。

生产环境未配置Webhook Secret时会拒绝未签名请求。Webhook只负责触发，Agent会通过Sentry API读取推荐Event的完整堆栈、Breadcrumb、Tags和Release上下文。

## 接入GitHub和飞书

```env
GITHUB_TOKEN=github_pat_xxx
GITHUB_REPOSITORY=owner/repository
GITHUB_SOURCE_ROOT=apps/demo-shop
RELEASE_REF_MAP={"demo-shop@1.0.0":"v1.0.0","demo-shop@0.9.0":"v0.9.0"}
FEISHU_WEBHOOK_URL=https://open.feishu.cn/open-apis/bot/v2/hook/xxx
```

`GITHUB_SOURCE_ROOT`用于将Sentry源码路径映射到Monorepo子目录。Agent优先使用事件中的`release.commit`和Sentry Release `lastCommit`；`RELEASE_REF_MAP`只是旧Release未关联Commit时的兼容方案。真实Provider会读取线上版本源码、比较前后Release，并将Diff作为诊断证据；如果没有上一Release，则至少读取当前Commit自身的文件变更。飞书只接收人工批准后的报告。

## 模型

```env
MODEL_PROVIDER=openai
OPENAI_API_KEY=your-key
OPENAI_MODEL=gpt-4.1-mini
# 使用百炼等OpenAI兼容服务时配置
OPENAI_BASE_URL=https://your-provider.example.com/compatible-mode/v1
```

项目通过`@langchain/openai`的`ChatOpenAI.withStructuredOutput()`约束Filter和Diagnose输出。`OPENAI_BASE_URL`用于接入百炼等OpenAI兼容服务；Trace和Notify节点不允许模型直接伪造或执行外部操作。

## API

```text
GET  /api/health
GET  /api/exceptions
POST /api/workflows
POST /api/workflows/:workflowId/review
GET  /api/workflows/:workflowId/reviews
GET  /api/workflows/:workflowId
GET  /api/workflows/:workflowId/reports
GET  /api/workflows/:workflowId/events
GET  /api/metrics/reviews
POST /api/webhooks/sentry
POST /api/mock/sentry-alerts/:scenario
```

## 结构化审核与效果度量

人工审核不仅记录“通过/驳回”，还可独立评价根因是否正确、证据是否充分、修复建议是否可执行，并记录责任方纠正、修正后的根因、驳回原因和审核人。审核记录持久化到PostgreSQL，工作流快照只保留当前执行状态，两者职责分离。

`GET /api/metrics/reviews`基于真实工作流和审核记录计算闭环完成率、审核通过率、根因正确率、证据充分率、建议可执行率和人工纠正率。没有有效样本时返回`null`而不是伪造`0%`，便于后续按Release、团队和时间窗口扩展评估看板。

## Monorepo

```text
apps/api              Fastify Webhook、SSE、队列和持久化
apps/web              Incident Console与人工审核界面
apps/demo-shop        可真实上报Sentry的故障实验商城
packages/domain       Zod Schema与领域类型
packages/providers    Mock/Sentry/GitHub/飞书Provider
packages/workflow     LangGraph State、节点、路由与模型适配
packages/evals        黄金样本、完整工作流Runner与多维评分器
tests                 Workflow集成测试
docs                  架构说明与面试演示脚本
```

更多设计取舍见[线上架构与关键设计](docs/architecture.md)，评测口径见[Agent评测说明](docs/evaluation.md)，面试演示步骤见[三分钟演示脚本](docs/demo-script.md)。

## 验证

```bash
pnpm test
pnpm typecheck
pnpm build
pnpm eval:mock
```

`pnpm eval:mock`会用10条黄金回归用例执行完整StateGraph，并计算严格通过率、综合得分、分类/责任方准确率、根因与建议关键词召回、证据覆盖、证据引用有效性、延迟和Brier Score。`pnpm eval:live`会调用配置的OpenAI兼容模型并产生费用，只应在明确需要真实模型评测时运行。

当前`golden-v1`的Mock回归基线为：严格通过率80%、综合得分96%、证据引用有效性100%。这组数字用于验证评测链路和暴露已知差距，不代表生产AI准确率；可用于简历的数据应来自扩大后的真实脱敏样本和人工复核。

当前版本不会自动修改代码、创建PR或回滚发布；低置信度、证据不足或人工驳回的报告不会发送外部通知。
