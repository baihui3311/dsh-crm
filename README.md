# M10 CRM for DeepSeek Harness

M10 CRM 个人版：线索 → 公海 → 客户 → 商机 → 合同 → 订单 → 发货 → 回款全流程，内置 AI 助手（跨会话记忆 + CRM 事实注入），数据全部落本地 SQLite，装上即用、零外部依赖。

**English**: A personal CRM that runs fully local on SQLite — lead pool with recycle rules, opportunity pipeline, contracts pushed down to orders, shipments, payment write-offs, and an AI assistant that answers from your own data (falls back to built-in replies without an API key). Zero dependencies, works offline, data survives uninstall.

## 安装

在 DeepSeek Harness「设置 → 插件市场」搜索 `dsh-crm` 或 `M10 CRM` 安装。

## 特性

- 完整 CRM 闭环：公海规则引擎、线索转化、商机阶段看板、合同下推订单、发货签收、回款核销
- AI 助手：未配置模型 Key 时自动降级为内置规则应答；配置后支持流式对话与跨会话记忆
- 数据本地化：`~/.dsh-m10-crm/`，卸载插件不删数据
- 管理端：数据字典、商机阶段、用户与角色、公海参数、审计日志

## 说明

- 首次启动自动建库并初始化基础配置（行业/来源等数据字典、商机阶段、公海参数、产品线）与 demo 管理员成员；更多成员可在「系统设置 → 成员」新增
- 模型 Key 只从环境变量 `M10_CRM_LLM_KEY` 读取，不入库、不回显

## License

MIT
