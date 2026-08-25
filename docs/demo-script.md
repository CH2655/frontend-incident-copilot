# 三分钟面试演示脚本

演示前用唯一`VITE_SENTRY_RELEASE`执行`pnpm release:demo-shop`，再用`pnpm --filter @fic/demo-shop preview`启动与Source Map匹配的生产产物。确保该Release对应的Commit已推送到GitHub，否则Agent无法读取同版本源码。

1. 打开Demo Shop（5174），说明它是一个配置了Release和Source Map的真实前端应用。
2. 点击“订单详情白屏”，展示浏览器真实执行空值访问并将Event发给Sentry。
3. 打开Sentry Issue，说明Event如何聚合，并展示Release、原始源码堆栈和影响用户。
4. 告警Webhook触发后切换Incident Console（5173），展示Filter、Diagnose、Trace的实时状态。
5. 展开诊断报告，指出根因结论引用了Source Map、Breadcrumb、网络请求和Git Diff证据ID。
6. 点击“批准并通知”，展示LangGraph从Interrupt检查点恢复以及飞书卡片。
7. 最后展示健康接口中的`live/postgres/redis/feishu`，说明本地无密钥时仍可用Mock模式复现。

面试时主动说明当前边界：系统提供辅助诊断，不直接回滚或修改线上代码；低置信度和证据不足的异常转人工处理。
