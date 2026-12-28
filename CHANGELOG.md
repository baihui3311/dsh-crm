# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
