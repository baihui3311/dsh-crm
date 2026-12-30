# 开发明细（内部）

> 对外可观察变更提炼进 CHANGELOG.md；本文记录开发过程明细，两者分开。

## 2026-12-23 · 方案 B 全量重写启动

### 形态与定名

- 形态：B · 全量重写（M10-CRM Python FastAPI + Vue3 → Node 22 零依赖 DSH 插件包）
- 定名三件：包名 `dsh-plugin-m10-crm` / PANEL_ID `m10-crm.main` / routePrefix `/m10-crm`
- 数据目录：`~/.dsh-m10-crm/`（包外隔离，卸载不删数据）

### 已完成

- 包骨架：package.json（engines 双声明 / files 白名单 / dsh.bundle / dependencies 空）、cordis.patch.yml、locale zh+en、icon.svg、README、CHANGELOG
- SQL 迁移 5 个脚本原样复用进 server/sql/（node:sqlite exec 多语句验证通过）+ 增量列机制移植
- server 基础层：db.mjs（node:sqlite）、common.mjs、auth.mjs（pbkdf2/单用户免登录/scopeSql）、codes.mjs（取号，兼容单参/双参/事务内三形态）、router.mjs（迷你路由器）、scheduler.mjs（30s 轮询 + 幂等键）
- server/index.js：apply 契约 + 双宿主回调形态（Node (req,res) / 契约 request→response）+ 响应三形态 + no-store
- engine.mjs：数据目录解析、迁移收敛、路由表装配、ApiError 兜底、scheduler 注入 ctx
- routers 移植（12 个 Python 模块 → 82 条路由）：ai（15，SSE 改一次性 event-stream raw）、customers（7）、settings（15）、leads（8）、pool（4+回收扫描任务注册）、records（1）、p2（13）、opps（7）
- client：client-src/（entry.js 双挂载防御式 + api.js 前缀注入 + app.js 挂载改 export）+ scripts/build-client.mjs（vite IIFE + css-injected-by-js + vue.esm-bundler alias 保留 runtime 编译器）→ client.js 377 KB 单文件构建成功
- launcher.mjs：selfcheck 断言链（临时 dataDir）+ serve 本机测试页（127.0.0.1:18090，ctx 桩挂载）

### 环境备忘（本机实测）

- PATH 无 node；用 DSH 内置 `C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`（v24.22.3）
- pnpm junction（Global\ DosDevice）与本 Node 不兼容（ERR_MODULE_NOT_FOUND）→ 用 `--package-import-method=copy` 后手动扁平化实体包到顶层
- vite 模块解析向上探测 E:\node_modules 触发沙箱 EPERM → 放开沙箱跑构建（产物只落包内）
- 现有审批策略已改为 danger-full-access 免审批

### 待办

### 2026-12-23 晚 · 市场首录材料预写

- 上游确认：`awesome-dsh-plugin/awesome-dsh-plugin`（main，⭐27k）；收录文件形态 `data/plugins/<owner>__<repo>.yml`
- 分类允许值（contributing.md，23 个）：agi/ui/usage/theme/model/identity/session/memory/tools/wsl/browser/vision/voice/docs/skill/workflow/git/notify/dev/security/remote/market/fun
- **首录 YAML 已预写**：`.out-tmp/launch/baihui3311__dsh-crm.yml`（category: workflow；en/zh 描述具体不夸大；不含 npm: 字段；icon 字段暂缺——市场卡片图标只收 GitHub 托管 PNG/WebP，可选字段，首录可后补或由维护者处理）
- 备注：raw.githubusercontent.com 本机持续超时（同腾讯镜像滞后一类网络现象），读上游文件一律走 api.github.com contents 接口（base64）

### 2026-12-23 晚 · 市场卡片图标完成

- `docs/icon.png`：512×512 PNG（Pillow 绘制，双人剪影 + 圆角底板 alpha 遮罩，4.6KB）；进 git 仓库不进 npm 包（files 白名单无 docs/）
- 首录 YAML 已预填 `icon:` 字段（raw URL 指向推仓后的 docs/icon.png；本机 raw 超时不影响市场 CI 与维护者侧拉取）
- 上架材料至此 100% 齐备：YAML（含 icon）＋ 发布仓 ＋ npm 名可用 ＋ 仓龄达标 ＋ 插件包门禁全绿

### 2026-12-23 深夜 · npm 包终版核验值（上传环节直接比对）

- 发现并修复时间线缺口：LICENSE 补入晚于上次打包 → 重打包
- **终版 tgz**：`dsh-plugin-m10-crm-0.1.0.tgz`，174,071 bytes，**SHA256 `CBF20B000AC205314D6B9D7DB2190FEB78CCF2BEA5165E35F8D9F2DE3C2B0474`**
- 包内 39 文件，LICENSE 实测在包内（tar 解包验证）；web/ 五件、docs/ 与 launcher.mjs 不在包内 ✓
- 上传方式改定：GitHub 网页上传（无 git 方案）+ npm 网页拖包刷脸，全程浏览器；发布快照 `E:\M10-CRM\.out-tmp\release`（43 文件）

### 2026-12-23 晚 · 面板空白诊断与修复（待重启验证）

**现象**：用户点侧栏第二个「M10 CRM」（order 55，确系新装插件）→ iframe 面板纯空白。

**诊断链（全部实证）**：
1. 宿主 GUI 首页自身 401 → 桌面壳页面靠 URL token/壳内注入鉴权，**iframe 导航请求带不上凭据**
2. `/m10-crm/*` 401、未知路径 404、与 aipp 的 `/m10/*` 同为 401 → 路由已注册且处于宿主统一准入层
3. 带同源 Origin/Referer 仍 401 → 排除 Origin 检查；401 只来自「认证路由」的凭据验证（官方 web-server.zh.md：`auth` 解析为 anonymous/required/deny，**缺省 required**；匿名免凭据；401 仅认证路由凭据失败时出现）
4. **根因**：注册路由时未把 `svc.register` 返回的 disposer 交给宿主（inject 回调无返回值）→ remove_bundle 时旧实例路由成孤儿 → 新实例注册 duplicate throw → 实际生效的一直是**旧实例的无 auth 路由**（required）→ iframe 401 空响应 = 空白面板

**修复（已装 v0.1.0，applied）**：
- 两路注册均显式 `auth: 'anonymous'`（绑定本机回环，面板导航免凭据）
- inject 回调**返回路由 disposer 数组的清理函数**，交宿主条目生命周期接管（重装可干净替换）
- inject 即时回调 + 3 秒轮询兜底（5 分钟窗口，aipp 同款，防服务组装竞态）
- duplicate 时打「需重启 Harness 清理孤儿路由」诊断并停止轮询
- engine 增加 GET /api/ping 探针（区分 200=通 / 401=孤儿占位 / 404=apply 未跑）

**当前状态**：宿主进程内仍有孤儿路由占位（旧实例 context 已销毁，disposer 无法补挂）→ **必须重启 Harness** 清理；重启后 ping 应 200，面板应可用。

**权威文档落地**：asar 内 `dsh/docs/subsystems/web-server.zh.md`（用自研 asar 读取器提取至 .out-tmp/web-server.zh.md）——auth 语义、admission 瀑布、Connection 来源检查、loopback 绑定策略均以此为准。

**重启验证（19:06）**：Harness 重启后 ping/health/auth/me 全 200——孤儿路由已清、anonymous 注册生效，面板路由层打通。

**成员口径调整（用户指令）**：种子成员只保留 `demo`（id 1，admin，team 1，scope ALL）；其余 6 个演示成员（陈婷/王磊/李慧敏/林晓芸/赵一鸣/吴志强）从 002_seed.sql 移除，并对本地已建库执行同样清理；「设置→成员新增」功能保持不变（demo 为 admin 可新增 manager/rep 成员）。

### 2026-12-23 · 本地安装成功（application: applied 零警告）

**当前 DSH 实际契约与《插件开发规范》旧文的漂移**（以本机活样本 dsh-plugin-aipp@0.1.46 + cordis_inspect 为准，规范待回改）：

- `cordis.patch.yml`：顶层数组 loader 条目形态 `- insert: [{id, name}]`（对象形态被宿主拒装）
- client.js：`window.__ModuleLoader__.load({ id: 包名, factory(require) { return { apply(ctx), inject: ['slots'], name } } })`；React 由宿主模块表 `require('react')` 提供；禁 hooks 组件（新内核不调用）
- panel 形态：侧栏 `ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name, id, order, label, locale }, Icon))` + 主区 `ctx.slots.inject('main', () => { ctx.slots.register({ name: 'main', key, locale }, Frame); return () => {} })`；iframe 同源面是 mold/erp/aipp 实证形态（无需 React 重写前端）
- server：`export function apply(ctx, config)` **同步、无返回值**（async apply 返回 Promise → `TypeError: Invalid effect`，条目激活失败被撤销）；模块级 `export const inject = ['webServer']` 声明服务依赖；`ctx.effect(setup, 'label')` 单层返回清理函数
- package.json：`exports` 四声明（`.`/`./client`/`./locale/*.json`/`./icon`）、`dsh.bundle.patch` 可为数组、`dsh.client: { platform: 'web', inject: ['slots'] }`（无 immediately）

**交付内容**：web/ 同源面（index.html + app.css + app.js + api.js + vue vendor，共 ~385KB；未引用的 element-plus/echarts vendor 不进包）；client.js 手写 ModuleLoader（PanelIcon + CrmFrame iframe）；server 加 web 静态伺服；vite 构建链整体移除（client-src/scripts/devDependencies 清空）；api.js 前缀改相对 `api`（iframe 文档 URL 相对解析）。

**验证记录**：selfcheck 20/20（含 p2 五单据闭环与合同回清联动）；node --check 全绿；敏感扫描零命中（41 文件，网段正则 + 收紧凭据正则 + 跳二进制）；pnpm pack 白名单精确（launcher/client-src/docs 不进包）；install_bundle → `application: "applied"` 零 warning；`/m10-crm/api/health` 裸请求 401（宿主统一鉴权层拦截，路由在链上非 404）；Config 目录含 `include:m10-crm` 条目。

**slot 注册实装证据（cordis_inspect 实时树）**：`main` occupants 含 `{registrant: dsh-plugin-m10-crm, key: m10-crm, active: true}`；`sidebar.panellist` occupants 含 `{registrant: dsh-plugin-m10-crm, id: m10-crm, order: 55, active: true}`（紧跟 aipp 的 order 50）——client 半区已被宿主页面加载并注册。

**本机伺服形态复验（launcher serve，2026-12-23）**：修复三处开发工具缺陷后 15/15 端点 200（index/css/js/vue vendor/client.js + health/dashboard/meta/ai/customers/opps/analytics/dicts/p2contracts）。缺陷：① serve 段残留 async `.then`（createEngine 已同步化）；② 同步化时 server.listen 丢失导致进程即退；③ STATIC 匹配漏拼 routePrefix（宿主侧 index.js 伺服逻辑本来就正确，此三处仅影响 launcher 开发工具）。

### 待办

### 2026-12-23 晚 · 上架前置核查（全部达标）

- GitHub `baihui3311/dsh-crm`：**已存在的空仓**（2026-12-14 创建，公开，main，0 KB）——无需新建；**仓龄 9 天已过市场 CI 满 1 天门槛**，首录 PR 无需提早提模式
- npm `dsh-plugin-m10-crm`：registry 404，名称可用无占位
- 发布前漂移检查：remove+install 热替换闭环验证通过（disposer 修复后路由干净替换），安装副本与工作仓漂移 0
- 发版六步：1–4 完成（PROGRESS/门禁/CHANGELOG [0.1.0]/version 0.1.0），5–6（commit/tag）等 git 安装

- [ ] 用户刷新 GUI：侧栏出现「M10 CRM」图标 → 点开面板（不行则重启 Harness——patch 变化按旧经验可能要重启）
- [ ] **重启 Harness 清孤儿路由 → ping 200 → 面板可用验证（进行中）**
- [ ] 用户安装 git → commit/tag → push 空仓 → npm 网页上传 → awesome 首录 PR
- [ ] 面板内冒烟：健康看板/建客户/建商机/AI 对话降级应答
- [ ] （后续上架）GitHub 建仓（Public 非 fork）→ 话术一全链路

### 2026-12-28 · v0.1.2 变更明细

- **新增**：合同「手动追加回款分期」——`POST /p2/plans`（期名/金额/到期日必填，金额>0，分期合计不得超合同金额，超额报错并提示剩余可分额度）；前端回款计划页「＋新增收款」弹窗（合同选择器 + 默认到期日 today+30），双语词条补充（新增分期/新增收款/如：预付款）。
- **修复**：12 个路由文件中 `ctx.query`（URL 查询参数）与 db 层 `query()` 函数的命名遮蔽——统一改为 `query as dbQuery` 导入；此前部分接口存在运行期 TypeError 隐患（解构 `const { user, db, query } = ctx` 拿到的是 querystring 对象而非函数）。
- 验证：`node --check` 14 个变更文件全绿；selfcheck 通过。

### 2026-12-29 · v0.2.5 变更明细

- **新增·AI 工作台**：`ai.mjs` 内置智能应答引擎（SMART_INTENTS 11 类意图 + SMART_SPECS 业务表映射 + scopeSql 权限过滤），`localAnswer` 优先走 smart 检索真实业务数据生成回答（带数据范围声明）；导航「AI 助手」改名「AI 工作台」且入口收敛至左上角 logo；AI 回答附快捷动作 chips（`runAiAction` 直达页面/弹窗：新建线索/客户/商机、导入、公海、工作台、分析）。
- **新增·身份对齐**：`index.js` 桥接宿主 `deepseekAccount.getProfile`（最多 5 次×3s 延迟重试），平台资料名注入 `engine.setDshName` → `auth/me` 显示层；`engine.mjs` 增加 dshUserName/dshProfileRaw 状态与存取方法。
- **修复**：前端 ai/chat 请求基准路径改 `__M10_CRM_API_BASE__ ?? "api"`（宿主反代 404）；输入框自动聚焦。
- **临时诊断（下版移除）**：`GET /p2/dsh-debug`（观察账号资料拉取）、apply 执行审计探针（dsh-apply）。
- **文档**：开发机同步源码时 CHANGELOG/PROGRESS 被旧副本覆盖，本次恢复 0.1.2 记录并补 0.2.5；i18n 补 3 个动作词条英文（去公海池/去工作台/去数据分析）。
- 验证：`node --check` 5 个变更文件全绿；selfcheck 20/20 通过。
- 版本备注：0.2.0–0.2.4 为开发机内部迭代号，未发布 npm。

### 2026-12-30 · v0.3.5 变更明细

- **新增·AI 桥接宿主模型**：`index.js` 桥接宿主 `llm` 服务 + `agentDefaultModel.currentSelection`（6 次×4s 延迟重试），`engine.setDshLlm` 注入桥接函数（消息转 ContentBlock 数组）；`ai/chat` 优先走 dshLlm 流式路径，异常写 `dsh-llm-err` 审计后降级 env/builtin；`db.mjs` 增 `dshModelName` 全局存取；`ai/status` 加 `source`（dsh/env/builtin）与生效模型名。
- **新增·输入联想**：`app.js` `aiSuggest` computed——按输入关键词匹配 10 个页面给出直达 chips（`runAiGo`）；`app.css` 补 `.ai-suggest` 样式。
- **修复（发布侧）**：联想 chips `{{ s.label }}` 补 `t()` 包裹（英文界面此前会漏中文，标签词条均已存在）。
- **临时诊断仍保留**：`GET /p2/dsh-debug`、apply 审计探针（开发机未按计划移除，再次标注）。
- **发布方式备注**：开发机未同步源码树，本版由 `dsh-plugin-m10-crm-0.3.5.tgz`（2026-12-30 10:18 包）重建仓库树后发布，CHANGELOG/PROGRESS 由发布侧恢复补写。
- 验证：`node --check` 变更文件全绿；selfcheck 通过。
