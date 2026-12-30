# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.5] - 2026-12-30

### Added

- AI 问答桥接 Harness 模型接入：优先走宿主 `llm` 服务（模型池适配器 + `agentDefaultModel` 默认模型选择）流式回答，无需自配 API Key；失败降级回自配 Key / 内置规则应答，桥接错误写入审计
- AI 工作台输入框实时联想：按关键词给出页面直达建议 chips（线索/公海/客户/商机/合同/订单/发货/回款/工作台/分析），中英双语
- `ai/status` 增加 `source` 字段（dsh / env / builtin）与当前生效模型名展示

### Notes

- 0.3.0–0.3.4 为内部迭代版本号，未发布 npm
- 临时诊断（`GET /p2/dsh-debug`、apply 审计探针）本版仍保留，计划后续版本移除

## [0.2.5] - 2026-12-29

### Added

- AI 工作台（原「AI 助手」改名）：未配置模型 Key 时升级为「内置智能应答」——按问题意图（逾期/回款/合同/订单/发货/商机/待办/跟进/公海/客户/线索）在当前用户数据权限范围内检索真实业务数据生成中文回答，并标注数据范围
- AI 回答附带快捷操作按钮：新建线索/客户/商机、导入线索、去公海池/工作台/数据分析，点击直达对应页面或弹窗
- 左下角用户名与 Harness 登录身份对齐（读取宿主 `deepseekAccount` 平台资料名注入显示层，未登录时保持库内用户名）

### Fixed

- AI 聊天请求改用 `__M10_CRM_API_BASE__` 相对基准路径，修复宿主反向代理场景下的接口 404

### Notes

- 0.2.0–0.2.4 为内部迭代版本号，未发布 npm；本版为 0.1.2 之后首个公开发布
- 附两处临时诊断（后续版本移除）：`GET /p2/dsh-debug`（账号资料拉取状态观察）与 apply 执行审计探针

## [0.1.2] - 2026-12-28

### Added

- 合同手动追加回款分期（`POST /p2/plans`）：期名/金额/到期日必填，分期合计超合同金额时报错并提示剩余可分额度；回款计划页新增「＋新增收款」弹窗，中英双语

### Fixed

- 12 个路由文件中 URL 查询参数 `ctx.query` 与数据层 `query()` 函数的命名遮蔽，统一改为 `query as dbQuery` 导入，消除相关接口运行期 TypeError 隐患

## [0.1.0] - 2026-12-23

### Added

- 完整 CRM 闭环：公海规则引擎（超期回收/认领保护/在持上限）、线索转化、商机阶段看板、合同下推订单、发货签收、回款核销与合同回清联动
- AI 助手：未配置模型 Key 时自动降级为内置规则应答；配置后支持流式对话、四层上下文与跨会话记忆
- 数据本地化：全部数据落 `~/.dsh-m10-crm/`，卸载插件不删数据，装上即用
- 管理端：数据字典、商机阶段、成员与角色（demo 管理员可新增成员）、公海参数、审计日志、数据层自检
- 全局搜索（FTS 中文分词）、工作台指标、销售漏斗、月度趋势、业绩排行
- DeepSeek Harness 集成：侧栏「M10 CRM」图标 + 中央面板（宿主同源面，引擎随宿主进程）
