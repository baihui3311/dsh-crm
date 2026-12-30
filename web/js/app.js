import { createApp } from "vue";
import { api, fmtFen } from "./api.js";

const COLS = {
  pool: [["code","编号"],["name","名称"],["phone","电话"],["pool_reason","入池原因"],["pool_in_at","入池时间"]],
  opportunities: [["code","编号"],["name","名称"],["stage","阶段"],["amount_fen","金额"],["expect_close_date","预计成交"],["owner_id","负责人"]],
  contracts: [["code","编号"],["project_name","项目"],["amount_fen","金额"],["status","状态"],["sign_date","签约日"]],
  orders: [["code","编号"],["amount_fen","金额"],["status","状态"],["created_at","创建"]],
  shipments: [["code","发货单"],["so_code","订单"],["qty","数量"],["logistics","方式"],["status","状态"]],
  payments: [["code","计划编号"],["period_name","期次"],["plan_amount_fen","计划金额"],["due_date","到期日"],["status","状态"]],
  follows: [["obj_type","对象"],["way","方式"],["content","内容"],["follow_at","时间"]],
  imports: [["code","批次号"],["kind","类型"],["total","总行数"],["ok","成功"],["failed","失败"],["detail","失败原因摘要"],["operatorName","操作人"],["created_at","导入时间"]],
  contacts: [["name","姓名"],["title","职务"],["phone","电话"],["email","邮箱"],["customer_id","客户ID"],["is_primary","主联系人"]],
  todos: [["kind","类型"],["title","标题"],["meta","说明"],["due_at","截止"]],
  analytics: [],
  dashboard: [],
};

const MONEY = new Set(["amount_fen","plan_amount_fen","paid_amount_fen","win_amount_fen"]);

/* ---------- 多语言 / 多时区 ---------- */
/* 英文字典：中文原文即 key，缺失时回退中文。 */
const I18N_EN = {
  "AI 记忆": "AI memory", "CSV 文本（表头含 客户名称、手机号）": "CSV text (headers: customer name, phone)", "停留天数": "Days in pool", "关联合同": "Contracts", "内置应答是未配置 Key 时的自动降级，无需手动选择": "Built-in replies are the automatic fallback without a key; nothing to choose", "决策链、竞争态势、历史合作等": "Decision chain, competitors, history…", "删除会话": "Delete chat", "可下推合同": "Push contract", "合作中": "Active", "培育": "Nurturing", "基本信息": "Basic", "姓名（左下角与业务记录里显示）": "Name (sidebar & records)", "客户状态": "Status", "导入线索": "Import leads", "将生成客户与主联系人，线索置为已转化并保留回溯。": "Creates a customer with a primary contact; the lead is marked converted and stays traceable.", "尚未配置 API Key": "No API key configured", "已下推合同": "Contract pushed", "已保存": "Saved", "已保存并写入用户环境变量": "Saved to user env vars", "已推进至": "Advanced to", "已赢单": "Won", "已退回公海": "Returned to pool", "当前只读": "Read-only", "成交金额（万）": "Won amount (10k)", "手机号": "Phone", "折扣": "Discount", "报价折扣 %（进入方案报价必填）": "Discount % (required at Proposal)", "掉入原因": "Pool reason", "掉入时间": "Pooled at", "接收人": "New owner", "推进说明": "Advance note", "收起菜单": "Collapse", "新增客户": "New customer", "新增阶段": "New stage", "新建商机": "New opportunity", "新建客户": "New customer", "新建线索": "New lead", "显示名已更新": "Display name updated", "期名": "Period", "模型接入": "Model access", "管道": "Pipeline", "线索处理": "Lead handling", "编辑客户": "Edit customer", "编辑线索": "Edit lead", "职务": "Job title", "行业 / 规模": "Industry / size", "设为主联系人": "Set as primary", "该会话的全部消息与摘要将一并删除。": "All messages and summaries of this chat will be deleted.", "负责人：": "Owner: ", "返回商机看板": "Back to board", "返回客户列表": "Back to customers", "金额（万）": "Amount (10k)", "阶段变更流水": "Stage history", "随负责人带出": "From owner", "默认公海 ▾": "Default pool ▾", "＋ 新增": "＋ Add", "＋ 新增跟进": "＋ Add follow-up", "＋ 添加联系人": "＋ Add contact", "＋ 记跟进": "＋ Follow up", "＋ 附件": "＋ Attach",
  "AI 工作台":"AI workbench","AI 助手":"AI Assistant","首页 · 数据地图":"Home · Data map","首页":"Home","工作台":"Dashboard","客户管理":"Customers","公海池":"Lead pool","线索管理":"Leads","商机管理":"Opportunities","商机列表":"Opportunity list","合同管理":"Contracts","订单管理":"Orders","发货管理":"Shipments","回款管理":"Payments","数据分析":"Analytics","系统设置":"Settings","客户 360° 视图":"Customer 360°","商机详情":"Opportunity detail","导入批次":"Import batches",
  "报表":"Reports","功能":"Features","工作台指标":"Dashboard KPIs","赢单率":"Win rate","漏斗转化":"Funnel","销售趋势":"Trend","销售排行":"Ranking","回款进度":"Payment progress","逾期预警":"Overdue","公海规则引擎":"Pool rules","数据字典":"Data dictionary","商机阶段":"Deal stages","数据层自检":"Data self-check","未执行":"Not run","演示数据":"Demo data","回收循环":"Recycle loop","去公海池 →":"To pool →",
  "导入":"Import","回收扫描":"Recycle scan","＋ 新建线索":"＋ New lead","＋ 新建商机":"＋ New opportunity","＋ 新建客户":"＋ New customer","＋ 新对话":"＋ New chat","新对话":"New chat","编辑":"Edit","添加跟进":"Add follow-up","记跟进":"Follow up","重命名":"Rename","置顶":"Pin","取消置顶":"Unpin","删除":"Delete","保存":"Save","保存中…":"Saving…","取消":"Cancel","确定":"OK","测试连接":"Test","测试中…":"Testing…","清空":"Clear","关闭自动记忆":"Memory off","开启自动记忆":"Memory on","改名":"Rename","停用":"Disable","启用":"Enable","添加":"Add","批量认领":"Bulk claim","分配":"Assign","调整参数 →":"Adjust params →","自动分配规则":"Auto-assign rules","退回公海":"Return to pool","公海中":"In pool","转为客户":"Convert to customer","推进阶段":"Advance","录入成交":"Record win","标记输单":"Mark loss","去核销":"Write off","看合同":"View contract","修改显示名":"Set display name",
  "状态":"Status","来源":"Source","负责人":"Owner","行业":"Industry","阶段":"Stage","搜索":"Search","全部":"All","全部（范围内）":"All (in scope)","规模":"Size","线索名称 / 联系人":"Lead / contact","客户名称":"Customer name","商机名 / 编号":"Opp / code","编号 / 名称":"Code / name","搜索公海线索":"Search pool","线索列表":"List","培育池":"Nurture","批次号":"Batch","类型":"Type","标题":"Title","说明":"Note","截止":"Due","总行数":"Rows","成功":"OK","失败":"Failed","失败原因摘要":"Error summary","操作人":"Operator","导入时间":"Imported at","编号":"Code","名称":"Name","电话":"Phone","入池原因":"Pool reason","入池时间":"Pooled at","金额":"Amount","创建":"Created","对象":"Object","方式":"Method","内容":"Content","时间":"Time","姓名":"Name","账号":"Account","角色":"Role","团队":"Team","职位":"Title","手机":"Mobile","邮箱":"Email","主联系人":"Primary","客户ID":"Customer ID","签约日":"Signed","计划编号":"Plan","期次":"Period","计划金额":"Plan amount","到期日":"Due date","发货单":"Shipment","订单":"Order","数量":"Qty","项目":"Project","客户":"Customer","合同":"Contracts","在途商机":"Open opps","商机金额":"Opp amount","联系人":"Contacts","线索编号":"Lead code","线索名称":"Lead name","下次跟进":"Next follow","停留":"Stay","建档时间":"Created at","客户编号":"Customer code","工商全称":"Legal name","企业规模":"Size","官网":"Website","地址":"Address","大区":"Region","备注":"Note","商机编号":"Opp code","商机名称":"Opp name","所属客户":"Customer","当前阶段":"Stage","成交金额":"Won amount","产品线":"Product line","预计成交":"Expected close","阶段停留":"In stage","报价折扣":"Discount","输单归因":"Loss reason","合同编号":"Contract code","回款进度":"Paid progress","序":"#","商机":"Opps","操作":"Actions","最后跟进":"Last follow","跟进记录":"Follow-ups","流转":"Transfers",
  "在持线索":"Holding leads","管道金额":"Pipeline","已赢单金额":"Won amount","逾期回款":"Overdue","待办 / 待签":"Todos / signings","待签合同":"unsigned","本月至今":"MTD","本月新增":"new","未关闭商机":"open opps","公海":"pool","销售漏斗":"Funnel","今日待办":"Today","快捷入口":"Quick actions","阶段漏斗与转化":"Funnel & conversion","月度趋势":"Monthly trend","业绩排行":"Ranking","公海统计":"Pool stats","掉池与认领规则":"Pool & claim rules","待认领":"Unclaimed","今日掉入":"Dropped today","平均停留":"Avg stay","我的在持":"My holding","超期未跟进掉池":"Auto-drop","认领保护期":"Protection","单人在持上限":"Per-person cap","近 3 月":"3m","近 6 月":"6m","近 12 月":"12m","看板视图":"Board","列表视图":"List",
  "暂无线索":"No leads","暂无客户":"No customers","暂无商机":"No opportunities","暂无记录":"No records","暂无数据":"No data","公海暂无待认领线索":"Pool is empty","今天没有待办":"Nothing due today","还没有对话":"No chats yet","尚无跟进":"No follow-ups yet","暂无跟进记录":"No follow-ups yet","暂无变更记录":"No stage changes","尚无合同":"No contracts","暂无跟进":"No follow-ups","尚无记忆 · 对话里说「记住…」即可收录":"No memories yet · say \"remember …\" in chat","这条不要记住":"Forget this","已接模型":"Model","内置应答":"Built-in","内置规则应答":"Built-in replies","今天":"Today","近 7 天":"Last 7d","更早":"Earlier",
  "管理员":"Admin","经理":"Manager","专员":"Rep","只读":"Read-only","在职":"Active","主":"Primary","未分配":"Unassigned","未填":"未填","行业未填":"No industry","规模未填":"No size","产品线未填":"No line","起":"since","截止":"Due","近 30 天":"Last 30d","条在持":"holding","条待认领":"to claim","条":"条","家":"家","份":"份","个":"个","单":"单","期":"期","天":"天","天前":"d ago","昨天":"Yesterday",
  "标识信息":"Identity","画像信息":"Profile","归属与状态":"Ownership","已配置":"Configured","未配置":"Not configured","模型":"Model","持久化":"Persist","写入用户环境变量":"Save to user env","连通性":"Connectivity","跨会话记忆":"Memory","命中":"hits","成员":"Members","参数":"Params","审计":"Audit","终态":"final","系统":"System","变更":"Change","动作":"Action",
  "全部数据":"All data","本团队":"Team","仅本人":"Mine","本人":"Mine",
  "例如：这周该优先跟哪几个商机？":"e.g. Which opportunities should I prioritize this week?",
  "剩余":"left","逾期":"Overdue","赢":"W","输":"L","项停用":" disabled","超权限":"over limit","超权限已留痕":"over-limit logged","不分配（进公海）":"Unassigned (to pool)","选择客户":"Select customer","合同管理":"Contracts","订单管理":"Orders","发货管理":"Shipments","回款管理":"Payments","新建合同":"New contract","下推订单":"Push order","发货":"Ship","签收":"Sign","核销":"Write off","分期":"Plans","转履行":"Start delivery","转回清":"Close contract","编号 / 项目 / 客户":"Code / project / customer","编号 / 项目":"Code / project","签收时间":"Signed at","期次编号":"Plan code","已核销":"Paid","物流方式":"Logistics","单号":"Tracking no.","发货数量":"Ship qty","核销金额":"Amount","核销日期":"Paid date","可下推余额":"Pushable","产品 1":"Product 1","产品 2":"Product 2","产品 3":"Product 3","数量 1":"Qty 1","数量 2":"Qty 2","数量 3":"Qty 3","单价 1":"Price 1","单价 2":"Price 2","单价 3":"Price 3","预付款金额":"Advance amt","预付款日期":"Advance date","到货款金额":"Delivery amt","到货款日期":"Delivery date","验收款金额":"Acceptance amt","验收款日期":"Acceptance date","单价":"Unit price","交付截止":"Deadline","不关联":"None","预付款":"Advance","到货款":"Delivery","验收款":"Acceptance",
  "项待办":" todos","个月签约":" mo signed","签约额":" signed","期逾期":" overdue","类":"categories","项":"items","入池原因":"Pool reason","商机":"Opps","新对话":"New chat","当前版本仅默认公海，多池为 P2":"Only the default pool for now; multi-pool is planned","成交":"Won amt","在途商机":"Open opps","去公海池 →":"To pool →","线索获取":"Lead intake","线索池":"Lead pool","认领与跟进":"Claim & follow","线索转化":"Convert","合同签订":"Contract","订单与回款":"Order & payment","编辑合同":"Edit contract","商机列表":"Opportunity list",
  "超期 / 离职 / 输单 → 掉入公海":"Idle / departed / lost → pool","个在途商机":" open opps","轮":"rounds","账号":"Account","角色":"Role","团队":"Team","跨会话记忆":"Memory","连通性":"Connectivity","系统":"System","全部（范围内）":"All (in scope)","终态":"final","预计成交":"Expected close","在持商机":"Open opps","赢单":"Won","输单":"Lost","赢单金额":"Won amount","范围":"Scope","转化 ":"Converted ","近":"Last","月":"mo","线索 / 赢单额":"Leads / won","已创建":"Created","再点一次保存即强制新建":"· save again to force","批次":"Batch","拦截":"Blocked","行":"Row","导入完成":"Import done","退回":"Return","退回后这条线索进入公海，其他人可以认领。":"Returns this lead to the pool for others to claim.","转化":"Convert","同名客户已存在":"Duplicate name","仍要新建一个客户吗？":"Create another anyway?","仍要新建":"Create anyway","新增联系人":"New contact","已新增":"Added","新增":"New","设主后其余联系人自动让位":"Others auto-yield","删除联系人":"Delete contact","确定删除":"Confirm delete","不可撤销":"This cannot be undone.","删除字典选项":"Delete option","重命名阶段":"Rename stage","新的阶段名（历史商机同步改名）":"New name (renames history)","删除阶段":"Delete stage","有商机的阶段不可删除":"Stage with opps cannot be deleted","无变更":"No changes","无匹配":"No match","项未通过":" failed","自检全部通过":"All checks passed","已认领":"claimed","条，已掉入公海":" moved to pool","分配给":"Assign to","已分配":"assigned","开始扫描":"Scan now","将按「超期":"Scan leads idle over ","天未跟进」扫描在持线索并掉入公海，保护期内的自动豁免。":" days into the pool. Protected leads are exempt.","已保存并写入环境变量":"Saved to user env","已保存（仅当前进程）":"Saved (this process only)","连通":"Connected","失败":"Failed","终态商机不可再拖动":"Terminal opps cannot be dragged","只允许推进到相邻阶段或退回上一阶段":"Only adjacent stages allowed","折扣超权限已留痕":"over-limit logged","新项目":"New project","创建":"Create","记录":"Log","确认推进":"Confirm","已记赢单":"Won recorded","确认成交":"Confirm win","确认输单":"Confirm loss","已标记输单":"Marked lost","原线索退回公海，让其他人接着跟":"Original lead returns to pool","写入阶段流水":"Written to stage log","推进至相邻阶段":"Advance to","应答失败":"Reply failed","重命名会话":"Rename chat","会话标题":"Chat title","已撤回该轮记忆":"Round memory withdrawn","当前没有记忆":"No memories","清空 AI 记忆":"Clear memory","将删除你的全部":"This deletes all","条记忆，此操作不可撤销。":"memories. This cannot be undone.","已清空":"Cleared","自动记忆已关闭":"Auto memory off","自动记忆已开启":"Auto memory on","服务连接失败，请确认 API 已启动":"Service unreachable. Start the API first.","客户名称必填":"Customer name required","上午好":"Good morning","下午好":"Good afternoon","晚上好":"Good evening","暂无":"—","其他":"Other","公海规则":"Pool rules","商机与折扣":"Deal & discount","定时任务":"Scheduled jobs","低":"Low","中":"Mid","高":"High","默认":"Default","自定义":"Custom","无需 Key · 自动降级":"No key · auto fallback","无需 Key":"No key needed","通用":"General","推理":"Reasoning","多模态":"Multimodal","编程":"Coding","长文":"Long-context","模型管理":"Models","切换写入服务端配置；Key 只存环境变量，不入库不回显":"Saved to server config; key stays in env, never stored or echoed","尚未配置 API Key，先在「模型管理」填入后这些模型才可用":"No API key yet. Add one in Models first.","已配置，留空表示不改":"Configured; leave empty to keep","粘贴 Key":"Paste key","写入用户环境变量（setx）":"Save to user env (setx)","超期未跟进掉入公海":"Auto-drop after idle","连续多少天没有跟进记录就自动回收":"Auto-recycle after this many days without follow-up","认领或分配后这段时间内不参与回收":"Exempt from recycling for this period","一个人同时在手的线索条数上限":"Max leads one person can hold","折扣审批阈值":"Discount approval threshold","报价折扣超过该比例记为超权限并留痕":"Discounts beyond this are logged as over-authority","回收扫描时刻":"Recycle scan time","每日自动执行回收的时间":"Daily recycle scan time","逾期扫描时刻":"Overdue scan time","每日生成催收待办的时间":"Daily collection todo time","AI 助手开关":"AI assistant switch","关闭后对话入口不可用":"Disable the chat entry when off","上下文窗口":"Context window","每次提问携带的最近对话轮数":"Recent chat rounds carried per question","早期摘要段数":"Summary segments","超出窗口的对话压缩成几段":"Older chats compressed into this many summaries","跨会话自动记忆":"Auto memory","自动记住你的偏好与结论":"Remember your preferences and conclusions","记忆条数上限":"Memory cap","每人最多保留多少条记忆":"Max memories per user","注入字符上限":"Context char budget","业务事实拼进提示词的字符预算":"Char budget for CRM facts in prompts","条":"records","家":"accounts","份":"contracts","个":"","单":"orders","期":"installments","天":"d","未填":"—","期次":"Period","单价":"Unit price",
  "剩余":"left","逾期":"Overdue","赢":"W","输":"L","项停用":" disabled","超权限":"over limit","超权限已留痕":"over-limit logged","不分配（进公海）":"Unassigned (to pool)","选择客户":"Select customer","不限":"Any","建单":"Created","销售经理":"Sales manager","销售专员":"Sales rep","概览":"Overview","时间线":"Timeline","停":"Idle","催收":"Collect","签署":"Signing","命中":"Hits","展开菜单":"Expand","培育池暂无无效线索":"Nurture pool is empty","联系":"Contacts","新增分期":"New plan","新增收款":"New payment","如：预付款":"e.g. advance",
};
/* 数据值（状态枚举 / 字典项）的英文映射；缺失回退原值。 */
const STATUS_EN = {
  "待跟进":"To follow","跟进中":"Following","已转化":"Converted","无效":"Invalid","已入公海":"In pool","已关闭":"Closed","进行中":"Open",
  "合作中":"Active","培育":"Nurturing","流失":"Churned",
  "初步接触":"Prospecting","需求确认":"Needs","方案报价":"Proposal","谈判审核":"Negotiation","已赢单":"Won","已输单":"Lost",
  "履行中":"In delivery","待签署":"To sign","已回清":"Paid off","已回款":"Paid","未回款":"Unpaid","部分发货":"Partial","已发货":"Shipped","已签收":"Delivered",
  "跟进":"Follow-up","拜访":"Visit","催收":"Collect","签署":"Signing","预付款":"Advance","到货款":"Delivery","验收款":"Acceptance",
  "电话":"Call","微信":"WeChat","邮件":"Email","视频会议":"Video call",
  "手动":"Manual","离职":"Owner left","超期未跟进自动回收":"Auto-recycled",
  "展会":"Expo","官网留资":"Website","电话营销":"Cold call","客户转介":"Referral","内容营销":"Content","渠道合作":"Channel",
  "厂商直发":"Direct","第三方物流":"3PL","自提":"Pickup","线上交付":"Online","价格":"Price","产品":"Product","交期":"Lead time","竞对":"Competitor","装备制造":"Equipment mfg","汽车零部件":"Auto parts","电子半导体":"Electronics","医药食品":"Pharma & food","物流仓储":"Logistics & storage","软件信息":"Software","<100人":"<100 staff","100-499人":"100-499 staff","500-999人":"500-999 staff","1000人以上":"1000+ staff",
  "银行转账":"Bank transfer","承兑汇票":"Bill","线上支付":"Online","现金":"Cash",
};
const TZ_LIST = ["Asia/Shanghai","Asia/Tokyo","Asia/Singapore","Asia/Dubai","Europe/London","Europe/Berlin","America/New_York","America/Los_Angeles","UTC"];
/* 库内时间字符串属于服务器时区，这些字段渲染时统一走 fmtTime 换算到目标时区 */
const TIME_KEYS = new Set(["created_at","updated_at","follow_at","due_at","acted_at","pool_in_at","changed_at","last_follow_at","sign_date","imported_at"]);

const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V4"/><path d="M8 8l4-4 4 4"/><path d="M4 16v3h16v-3"/>',
  edit: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M14 6l4 4"/>',
  phone: '<path d="M5 4h4l2 5-3 2a12 12 0 006 6l2-3 5 2v4a2 2 0 01-2 2A17 17 0 013 6a2 2 0 012-2z"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  conv: '<path d="M4 12h12"/><path d="M12 7l5 5-5 5"/><path d="M20 4v16"/>',
  trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  user: '<circle cx="12" cy="8" r="3.4"/><path d="M5.5 19.5c.8-3.6 3.3-5.4 6.5-5.4s5.7 1.8 6.5 5.4"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v5M12 17.6v.4"/>',
};
const ic = (n, s = 14) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${P[n]}</svg>`;

const TONE = { 待跟进: "tone-grey", 跟进中: "tone-info", 已入公海: "tone-warning", 已转化: "tone-success", 已关闭: "tone-grey", 初步接触: "tone-grey", 需求确认: "tone-info", 方案报价: "tone-warning", 谈判审核: "tone-info", 已赢单: "tone-success", 已输单: "tone-danger", 履行中: "tone-info", 待签署: "tone-warning", 已回款: "tone-success", 未回款: "tone-grey", 部分发货: "tone-warning", 已发货: "tone-info", 已签收: "tone-success" };

const TPL = `
<div v-if="user" class="app">
  <aside class="sidebar" :class="{mini: sideMini}">
    <div class="logo" style="cursor:pointer" @click="openAi()"><div class="logo-mark">M10</div><div class="tx"><div class="t1">M10 CRM</div></div></div>
    <nav class="nav">
      <button v-for="m in nav" :key="m.key" class="nav-item" :class="{on: view===m.key}" :title="t(m.label)" @click="go(m.key)">
        <span class="ni" v-html="navIcon(m.key)"></span><span class="lb">{{ t(m.label) }}</span>
      </button>
    </nav>
    <div class="side-foot">
      <div class="umenu" v-if="userMenu">
        <div class="hd">
          <div class="n">{{ user.name }}</div>
        </div>
        <button v-if="user.role==='admin'" @click="userMenu=false;go('settings');setTab='llm'"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3v7M8 6l4-3 4 3"/><circle cx="12" cy="15" r="6"/></svg>{{ t('模型接入') }}</button>
        <button @click="userMenu=false;go('settings');setTab='mem'"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 4a5 5 0 015 5c0 2-1 3-2 4l-1 5h-4l-1-5c-1-1-2-2-2-4a5 5 0 015-5z"/></svg>{{ t('AI 记忆') }}</button>
      </div>
      <button class="user-chip" :class="{up:userMenu}" @click.stop="userMenu=!userMenu">
        <span class="uav">{{ user.name.slice(0,1) }}</span>
        <span class="ui tx"><span class="n">{{ user.name }}</span></span>
        <span class="uc tx"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></span>
      </button>
      <button class="collapse-btn" @click="toggleSide" :title="sideMini ? t('展开菜单') : t('收起菜单')">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>
        <span class="lb">{{ t('收起菜单') }}</span>
      </button>
    </div>
  </aside>

  <main class="main">
    <div class="topbar">
      <h1>{{ title }}</h1>
      <div style="flex:1"></div>
      <input class="search-inp" v-model.trim="kw" @keyup.enter="doSearch" :placeholder="t('搜索')" />
      <button class="icon-btn" @click="doSearch" v-html="ic('swap')"></button>
      <select class="f-select" style="width:auto;padding:2px 4px" v-model="tz" @change="setTz(tz)">
        <option v-for="z in tzList" :key="z" :value="z">{{ tzLabel(z) }}</option>
      </select>
      <select class="f-select" style="width:auto;padding:2px 4px" v-model="lang" @change="setLang(lang)">
        <option value="zh">中文</option><option value="en">EN</option>
      </select>
      <span class="tag" :class="user.scope==='ALL'?'tone-info':'tone-grey'">{{ {ALL:t('全部'),TEAM:t('本团队'),SELF:t('本人')}[user.scope] }}</span>
    </div>

    <div class="body">
      <!-- 首页 -->
      <div v-if="view==='home'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('首页') }}</div>
          </div>
          <div class="spacer"></div>
          <span class="shell-foot plain">{{ today }}</span><span v-if="ds.demo" class="tag tone-warning">{{ t('演示数据') }}</span>
        </div>
        <div class="fm-steps">
          <template v-for="(s,i) in steps" :key="s.no">
            <div class="fm-step" @click="go(s.go)">
              <span class="fm-no">{{ s.no }}</span>
              <div class="fm-name">{{ t(s.name) }}</div>
              <div class="fm-num"><b>{{ s.num }}</b> {{ t(s.unit) }}</div>
            </div>
            <span v-if="i < steps.length-1" class="fm-arr"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></span>
          </template>
        </div>

        <div class="fm-loop">
          <span class="tag tone-warning">{{ t('回收循环') }}</span>
          <span class="fm-loop-t">{{ t('超期 / 离职 / 输单 → 掉入公海') }} <b>{{ counts.pool }}</b> {{ t('条') }}</span>
          <button class="btn btn-secondary" style="margin-left:auto" @click="go('pool')">{{ t('去公海池 →') }}</button>
        </div>

        <div class="fm-panels">
          <div class="panel">
            <div class="panel-head"><div class="panel-title">{{ t('报表') }}</div></div>
            <div class="fm-tiles">
              <div class="fm-tile" @click="go('dashboard')"><span class="t"><span class="ic" v-html="ic('user',13)"></span>{{ t('工作台指标') }}</span><span class="s">{{ counts.todos }} {{ t('项待办') }}</span></div>
              <div class="fm-tile" @click="go('dashboard')"><span class="t"><span class="ic" v-html="ic('swap',13)"></span>{{ t('赢单率') }}</span><span class="s">{{ dash.kpi.winRate }}%</span></div>
              <div class="fm-tile" @click="go('analytics')"><span class="t"><span class="ic" v-html="ic('conv',13)"></span>{{ t('漏斗转化') }}</span><span class="s">{{ stageLine }}</span></div>
              <div class="fm-tile" @click="go('analytics')"><span class="t"><span class="ic" v-html="ic('warn',13)"></span>{{ t('销售趋势') }}</span><span class="s">{{ t('近') }} {{ anaMonths }} {{ t('个月签约') }}</span></div>
              <div class="fm-tile" @click="go('analytics')"><span class="t"><span class="ic" v-html="ic('edit',13)"></span>{{ t('销售排行') }}</span><span class="s">TOP {{ ana.ranking.length }} {{ t('签约额') }}</span></div>
              <div class="fm-tile" @click="go('payments')"><span class="t"><span class="ic" v-html="ic('phone',13)"></span>{{ t('回款进度') }}</span><span class="s">{{ dash.kpi.overdueCount }} {{ t('期逾期') }}</span></div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head"><div class="panel-title">{{ t('功能') }}</div></div>
            <div class="fm-tiles">
              <div class="fm-tile dim" @click="go('settings');setTab='params'"><span class="t"><span class="ic" v-html="ic('edit',13)"></span>{{ t('公海规则引擎') }}</span><span class="s">{{ params.recycle_days }} / {{ params.protect_days }} / {{ params.claim_quota }}</span></div>
              <div class="fm-tile warn" @click="go('payments')"><span class="t"><span class="ic" v-html="ic('warn',13)"></span>{{ t('逾期预警') }}</span><span class="s">{{ dash.kpi.overdueCount }} {{ t('期') }} · {{ wan(dash.kpi.overdueAmount) }}</span></div>
              <div class="fm-tile" @click="go('ai')"><span class="t"><span class="ic" v-html="ic('conv',13)"></span>{{ t('AI 工作台') }}</span><span class="s">{{ aiStatus.configured ? aiStatus.model : t('内置规则应答') }}</span></div>
              <div class="fm-tile dim" @click="go('settings');setTab='dicts'"><span class="t"><span class="ic" v-html="ic('swap',13)"></span>{{ t('数据字典') }}</span><span class="s">{{ dicts.length }} {{ t('类') }} · {{ dictTotal }} {{ t('项') }}</span></div>
              <div class="fm-tile dim" @click="go('settings');setTab='stages'"><span class="t"><span class="ic" v-html="ic('edit',13)"></span>{{ t('商机阶段') }}</span><span class="s">{{ stages.length }} {{ t('个') }}</span></div>
                <div class="fm-tile" @click="runSelftest"><span class="t"><span class="ic" v-html="ic('plus',13)"></span>{{ t('数据层自检') }}</span><span class="s">{{ selftest ? selftest.checks.filter(c=>c.pass).length + '/' + selftest.checks.length : t('未执行') }}</span></div>
            </div>
          </div>
        </div>
      </div>

      <!-- 线索管理 -->
      <div v-else-if="view==='leads'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('线索管理') }}</div>
          </div>
          <div class="spacer"></div>
          <button class="btn btn-secondary" @click="openImport">{{ t('导入') }}</button>
          <button class="btn btn-secondary" @click="go('pool')">{{ t('回收扫描') }}</button>
          <button class="btn btn-primary" @click="openLeadCreate()">{{ t('＋ 新建线索') }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t("状态") }}</label>
            <select class="f-select" v-model="lf.status" @change="loadLeads(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="s in ['待跟进','跟进中','已转化','无效','已入公海']" :key="s" :value="s">{{ st(s) }}</option>
            </select>
          </div>
          <div class="f-item"><label>{{ t("来源") }}</label>
            <select class="f-select" v-model="lf.source" @change="loadLeads(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="o in dictOf('src')" :key="o" :value="o">{{ st(o) }}</option>
            </select>
          </div>
          <div class="f-item"><label>{{ t("负责人") }}</label>
            <select class="f-select" v-model="lf.owner" @change="loadLeads(1)">
              <option value="">{{ t('全部（范围内）') }}</option>
              <option v-for="u in users.filter(x=>x.active)" :key="u.id" :value="u.id">{{ u.name }}</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="lf.kw" @keyup.enter="loadLeads(1)" :placeholder="t('线索名称 / 联系人')" /></div>
          <span class="shell-foot plain">{{ leads.total }} {{ t('条') }}</span>
        </div>
        <div class="toolbar">
          <div class="filters">
            <button :class="{on:leadView==='list'}" @click="setLeadView('list')">{{ t('线索列表') }}</button>
            <button :class="{on:leadView==='nurture'}" @click="setLeadView('nurture')">{{ t('培育池') }}</button>
            <button :class="{on:leadView==='import'}" @click="setLeadView('import')">{{ t('导入批次') }}</button>
          </div>
        </div>

        <div class="panel" v-if="leadView==='import'">
          <div class="panel-head"><div class="panel-title">{{ t('导入批次') }}</div></div>
          <table class="data">
            <thead><tr><th v-for="c in COLS.imports" :key="c[0]">{{ t(c[1]) }}</th></tr></thead>
            <tbody><tr v-for="(r,i) in imports.rows" :key="i"><td v-for="c in COLS.imports" :key="c[0]" :class="{mono:['code','created_at'].includes(c[0])}">{{ cell(r,c[0]) }}</td></tr></tbody>
          </table>
          <div class="panel-foot"><pager :total="imports.total" :page="imports.page" :size="imports.size" @to="loadImports" /></div>
        </div>

        <div class="panel" v-else>
          <table class="data">
            <thead><tr><th>{{ t('线索编号') }}</th><th>{{ t('线索名称') }}</th><th>{{ t('联系人') }}</th><th>{{ t('电话') }}</th><th>{{ t('来源') }}</th><th>{{ t('状态') }}</th><th>{{ t('负责人') }}</th><th>{{ t('下次跟进') }}</th><th style="text-align:right">{{ t('停留') }}</th></tr></thead>
            <tbody>
              <tr v-for="r in leads.rows" :key="r.id" :class="{on:drawer.kind==='lead'&&drawer.id===r.id}" @click="openLead(r.id)">
                <td class="mono">{{ r.code }}</td>
                <td>{{ r.name }}</td>
                <td>{{ r.contact_name || '—' }}</td>
                <td class="mono">{{ r.phone || '—' }}</td>
                <td>{{ r.source || '—' }}</td>
                <td><span class="st" :class="TONE[r.status]">{{ st(r.status) }}</span></td>
                <td>{{ r.ownerName }}</td>
                <td>{{ fmtTime(r.next_follow_date,'date') }}</td>
                <td class="num" :style="r.stayDays > params.recycle_days ? 'color:var(--aui-danger);font-weight:600' : ''">{{ r.stayDays }} {{ t('天') }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="!leads.rows.length" class="empty">{{ leadView==='nurture' ? t('培育池暂无无效线索') : t('暂无线索') }}</div>
          <div class="panel-foot"><pager :total="leads.total" :page="leads.page" :size="leads.size" @to="loadLeads" /></div>
        </div>
      </div>

      <!-- 客户管理 -->
      <div v-else-if="view==='customers' && drill==='customer'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('客户 360° 视图') }}</div>
          </div>
        </div>
        <div><span class="back-link" @click="drill=''"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6l-6 6 6 6"/></svg>{{ t('返回客户列表') }}</span></div>
        <div class="cust-head">
          <div class="cust-avatar">{{ (d.name||'客').slice(0,1) }}</div>
          <div>
            <div class="cust-name">{{ d.name }}</div>
            <div class="cust-tags">
              <span class="tag" :class="TONE[d.status]">{{ st(d.status) }}</span>
              <span class="tag tone-grey mono">{{ d.code }}</span>
              <span class="tag tone-grey">{{ st(d.industry) || t('行业未填') }}</span>
              <span class="tag tone-grey">{{ st(d.size) || t('规模未填') }}</span>
              <span class="tag tone-grey">{{ (d.opps||[]).filter(o=>!['已赢单','已输单'].includes(o.stage)).length }} {{ t('个在途商机') }}</span>
              <span class="tag tone-grey">{{ t('负责人：') }}{{ d.ownerName || (users.find(u=>u.id===d.owner_id)||{}).name || t('未分配') }}</span>
            </div>
          </div>
          <div class="acts">
            <button class="btn btn-secondary" @click="openCustEdit(d)">{{ t('编辑') }}</button>
            <button class="btn btn-secondary" @click="openOppCreate(null, d)">{{ t('＋ 新建商机') }}</button>
            <button class="btn btn-primary" @click="openFollow('customer', d.id)">{{ t('添加跟进') }}</button>
          </div>
        </div>
        <div class="ctabs">
          <button v-for="tab in custTabs" :key="tab.k" class="ctab" :class="{on:dTab===tab.k}" @click="dTab=tab.k">{{ t(tab.n) }}</button>
        </div>
        <div class="panel" v-if="dTab==='base'">
          <div class="kv" style="padding:14px 18px">
            <div><div class="k">{{ t("客户编号") }}</div><div class="v mono">{{ d.code }}</div></div>
            <div><div class="k">{{ t("客户名称") }}</div><div class="v">{{ d.name }}</div></div>
            <div><div class="k">{{ t("工商全称") }}</div><div class="v">{{ d.legal_name || '—' }}</div></div>
            <div><div class="k">{{ t("行业 / 规模") }}</div><div class="v">{{ st(d.industry) || '—' }} · {{ st(d.size) || '—' }}</div></div>
            <div><div class="k">{{ t("来源") }}</div><div class="v">{{ d.source || '—' }}</div></div>
            <div><div class="k">{{ t("官网") }}</div><div class="v mono">{{ d.website || '—' }}</div></div>
            <div><div class="k">{{ t("地址") }}</div><div class="v">{{ d.address || '—' }}</div></div>
            <div><div class="k">{{ t("大区") }}</div><div class="v">{{ d.region || '—' }}</div></div>
            <div><div class="k">{{ t("客户状态") }}</div><div class="v"><span class="st" :class="TONE[d.status]">{{ st(d.status) }}</span></div></div>
            <div><div class="k">{{ t("建档时间") }}</div><div class="v mono">{{ fmtTime(d.created_at) }}</div></div>
            <div><div class="k">{{ t("备注") }}</div><div class="v">{{ d.note || '—' }}</div></div>
          </div>
        </div>
        <div class="panel" v-else-if="dTab==='contacts'">
          <table class="data">
            <thead><tr><th>{{ t('姓名') }}</th><th>{{ t('职位') }}</th><th>{{ t('手机') }}</th><th>{{ t('邮箱') }}</th><th>{{ t('主联系人') }}</th><th style="width:44px"></th></tr></thead>
            <tbody><tr v-for="c in d.contacts" :key="c.id"><td>{{ c.name }}</td><td>{{ c.title || '—' }}</td><td class="mono">{{ c.phone || '—' }}</td><td class="mono">{{ c.email || '—' }}</td><td><span v-if="c.is_primary" class="tag tone-success">{{ t('主') }}</span><span v-else class="muted">—</span></td><td><button class="btn-text danger" @click.stop="delContact(c)">×</button></td></tr></tbody>
          </table>
          <div class="panel-foot"><button class="btn-text" @click="openContact()">{{ t('＋ 添加联系人') }}</button></div>
        </div>
        <div class="panel" v-else-if="dTab==='opps'">
          <table class="data">
            <thead><tr><th>{{ t('商机编号') }}</th><th>{{ t('商机名称') }}</th><th>{{ t('阶段') }}</th><th style="text-align:right">{{ t('金额') }}</th><th>{{ t('预计成交') }}</th></tr></thead>
            <tbody><tr v-for="o in d.opps" :key="o.id" @click="openOppPage(o.id)"><td class="mono">{{ o.code }}</td><td>{{ o.name }}</td><td><span class="st" :class="TONE[o.stage]">{{ st(o.stage) }}</span></td><td class="num">{{ fmtFen(o.amount_fen) }}</td><td>{{ fmtTime(o.expect_close_date,'date') }}</td></tr></tbody>
          </table>
          <div class="panel-foot"><span>{{ (d.opps||[]).length }} {{ t('个') }}</span></div>
        </div>
        <div class="panel" v-else-if="dTab==='contracts'">
          <table class="data">
            <thead><tr><th>{{ t('合同编号') }}</th><th>{{ t('项目') }}</th><th style="text-align:right">{{ t('金额') }}</th><th>{{ t('回款进度') }}</th><th>{{ t('状态') }}</th></tr></thead>
            <tbody><tr v-for="k in d.contracts" :key="k.id"><td class="mono">{{ k.code }}</td><td>{{ k.project_name }}</td><td class="num">{{ fmtFen(k.amount_fen) }}</td><td><div class="bar"><i :style="{width:(k.amount_fen?Math.round((k.paid||0)*100/k.amount_fen):0)+'%'}"></i></div><span class="mono" style="font-size:11px">{{ fmtFen(k.paid||0) }} / {{ fmtFen(k.amount_fen) }}</span></td><td><span class="st" :class="TONE[k.status]">{{ st(k.status) }}</span></td></tr></tbody>
          </table>
        </div>
        <div class="panel" v-else>
          <div class="tl" style="padding:14px 18px">
            <div v-for="(f,i) in d.follows" :key="i" class="tl-item">
              <span class="tl-dot"></span>
              <div><div class="tl-h">{{ st(f.way) }}<span class="muted mono" style="font-size:11px">{{ fmtTime(f.follow_at) }}</span></div><div class="tl-c">{{ f.content }}</div></div>
            </div>
            <div v-if="!d.follows || !d.follows.length" class="empty">{{ t('尚无跟进') }}</div>
          </div>
        </div>
      </div>

      <div v-else-if="view==='customers'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('客户管理') }}</div>
          </div>
          <div class="spacer"></div>
          <button class="btn btn-secondary" @click="go('contacts')">{{ t('联系人') }}</button>
          <button class="btn btn-primary" @click="openCustCreate()">{{ t('＋ 新建客户') }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t("客户状态") }}</label>
            <select class="f-select" v-model="cf.status" @change="loadCustomers(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="s in ['合作中','培育','流失']" :key="s" :value="s">{{ st(s) }}</option>
            </select>
          </div>
          <div class="f-item"><label>{{ t("行业") }}</label>
            <select class="f-select" v-model="cf.industry" @change="loadCustomers(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="o in dictOf('ind')" :key="o" :value="o">{{ st(o) }}</option>
            </select>
          </div>
          <div class="f-item"><label>{{ t("负责人") }}</label>
            <select class="f-select" v-model="cf.owner" @change="loadCustomers(1)">
              <option value="">{{ t('全部（范围内）') }}</option>
              <option v-for="u in users.filter(x=>x.active)" :key="u.id" :value="u.id">{{ u.name }}</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="cf.kw" @keyup.enter="loadCustomers(1)" :placeholder="t('客户名称')" /></div>
          <span class="shell-foot plain">{{ customers.total }} {{ t('家') }} · {{ cfFacets['合作中'] || 0 }} {{ t('合作中') }} · {{ cfFacets['培育'] || 0 }} {{ t('培育') }}</span>
        </div>
        <div class="panel">
          <table class="data">
            <thead><tr><th>{{ t('客户编号') }}</th><th>{{ t('客户名称') }}</th><th>{{ t('行业') }}</th><th>{{ t('规模') }}</th><th>{{ t('来源') }}</th><th>{{ t('状态') }}</th><th>{{ t('负责人') }}</th><th style="text-align:right">{{ t('在途商机') }}</th><th style="text-align:right">{{ t('商机金额') }}</th><th style="text-align:right">{{ t('联系人') }}</th><th style="text-align:right">{{ t('合同') }}</th></tr></thead>
            <tbody>
              <tr v-for="r in customers.rows" :key="r.id" @click="openCustomer(r.id)">
                <td class="mono">{{ r.code }}</td>
                <td>{{ r.name }}</td>
                <td>{{ st(r.industry) || '—' }}</td>
                <td>{{ st(r.size) || '—' }}</td>
                <td>{{ r.source || '—' }}</td>
                <td><span class="st" :class="TONE[r.status]">{{ st(r.status) }}</span></td>
                <td>{{ r.ownerName }}</td>
                <td class="num">{{ r.openOpps }}</td>
                <td class="num">{{ fmtFen(r.openAmount) }}</td>
                <td class="num">{{ r.contacts }}</td>
                <td class="num">{{ r.contracts }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="!customers.rows.length" class="empty">{{ t('暂无客户') }}</div>
          <div class="panel-foot"><pager :total="customers.total" :page="customers.page" :size="customers.size" @to="loadCustomers" /></div>
        </div>
      </div>

      <!-- AI 助手 -->
      <div v-else-if="view==='ai'" class="aichat">
        <aside class="conv-side">
          <div class="hd"><button class="btn btn-primary" style="width:100%;justify-content:center" @click="newChat">{{ t('＋ 新对话') }}</button></div>
          <div class="list">
            <template v-for="g in aiGroups" :key="g.k">
              <div class="grp" v-if="g.items.length">{{ t(g.k) }}</div>
              <div v-for="s in g.items" :key="s.id" class="conv" :class="{on:ai.sid===s.id}" @click="openChat(s.id)">
                <div class="t">{{ s.title }}<span v-if="s.pinned" class="pin">{{ t('置顶') }}</span></div>
                <div class="d">{{ relTime(s.last_at) }} · {{ Math.ceil(s.msg_count/2) }} {{ t('轮') }}</div>
              </div>
            </template>
            <div v-if="!ai.sessions.length" class="empty">{{ t('还没有对话') }}</div>
          </div>
            <div class="ft">{{ aiStatus.configured ? aiStatus.model : t('内置规则应答') }}</div>
        </aside>

        <section class="conv-main">
          <div v-if="!ai.sid" class="hero-chat">
            <div class="hero-inner">
            <div class="big">{{ greeting }}，{{ user.name }}</div>
            <div class="in dock mpop-wrap" style="position:relative">
              <div v-if="aiSuggest.length" class="ai-suggest">
                <span class="chip" v-for="s in aiSuggest" :key="s.act" style="cursor:pointer" @click="runAiGo(s)">{{ t(s.label) }}</span>
              </div>
              <div class="box">
                <textarea ref="tin" rows="3" v-model="ai.input" @input="grow" @keydown.enter.exact.prevent="sendChat" :placeholder="t('例如：这周该优先跟哪几个商机？')"></textarea>
                <button class="send" :disabled="!ai.input.trim() || ai.sending" @click="sendChat">↑</button>
              </div>
              <div class="foot">
                <div style="flex:1"></div>
                <model-picker @manage="go('settings');setTab='llm'" @changed="onPick"></model-picker>
              </div>
            </div>
            <div class="recent">
              <span v-for="s in ai.sessions.slice(0,3)" :key="s.id" @click="openChat(s.id)">{{ s.title }} · {{ relTime(s.last_at) }}</span>
              <span style="border-style:dashed" @click="newChat">{{ t('新对话') }}</span>
            </div>
            </div>
          </div>

          <template v-else>
            <div class="hd">
              <span class="ttl">{{ ai.title }}</span>
              <span class="tag" :class="aiStatus.configured?'tone-info':'tone-grey'">{{ aiStatus.configured ? t('已接模型') : t('内置应答') }}</span>
              <div style="flex:1"></div>
              <button class="btn-text" @click="renameChat">{{ t('重命名') }}</button>
              <button class="btn-text" @click="pinChat">{{ ai.pinned ? t('取消置顶') : t('置顶') }}</button>
              <button class="btn-text danger" @click="delChat">{{ t('删除') }}</button>
            </div>
            <div class="stream" ref="stream">
              <div v-for="m in ai.msgs" :key="m.id" class="msg" :class="{me:m.role==='user'}">
                <div class="av">{{ m.role==='user' ? user.name : 'AI' }}</div>
                <div class="bub">{{ m.content }}<div class="cite" v-if="m.role==='assistant'"><span v-for="a in (m.actions||[])" :key="a.act" class="chip on" style="cursor:pointer;margin-right:6px" @click="runAiAction(a.act)">{{ t(a.label) }}</span><b v-if="m.memorized!==2" @click="forgetMsg(m)">{{ t('这条不要记住') }}</b></div></div>
              </div>
              <div v-if="ai.sending" class="msg"><div class="av">AI</div><div class="bub typing">{{ ai.stream }}</div></div>
            </div>
            <div class="dock" style="position:relative">
              <div v-if="aiSuggest.length" class="ai-suggest">
                <span class="chip" v-for="s in aiSuggest" :key="s.act" style="cursor:pointer" @click="runAiGo(s)">{{ t(s.label) }}</span>
              </div>
              <div class="box">
                <textarea ref="tin" rows="2" v-model="ai.input" @input="grow" @keydown.enter.exact.prevent="sendChat"></textarea>
                <button class="send" :disabled="!ai.input.trim() || ai.sending" @click="sendChat">↑</button>
              </div>
              <div style="display:flex;margin-top:8px;justify-content:flex-end">
                <model-picker @manage="go('settings');setTab='llm'" @changed="onPick"></model-picker>
              </div>
            </div>
          </template>
        </section>
      </div>

      <!-- 系统设置 -->
      <div v-else-if="view==='settings'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('系统设置') }}</div>
          </div>
          <div class="spacer"></div>
          <span class="shell-foot plain">{{ user.role === 'admin' ? t('管理员') : t('只读') }}</span>
        </div>
        <div class="toolbar">
          <div class="filters">
            <button v-for="tab in settingsTabs" :key="tab.k" :class="{on:setTab===tab.k}" @click="setTab=tab.k">{{ t(tab.n) }}</button>
          </div>
        </div>

        <div v-if="setTab==='dicts'">
          <div v-for="d in dicts" :key="d.key" class="sec" style="padding:12px 0">
            <div class="sec-t">{{ d.label }}<span class="grow"></span><span class="mono">{{ d.items.filter(i=>!i.enabled).length ? d.items.filter(i=>!i.enabled).length + ' ' + t('项停用') : '' }}</span></div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              <span v-for="it in d.items" :key="it.id" class="chip" :class="{off:!it.enabled}" @click="toggleItem(it)">
                {{ st(it.value) }}<template v-if="it.used"> · {{ it.used }}</template>
                <span v-if="!it.used" class="x" @click.stop="delItem(it)">×</span>
              </span>
              <input class="inp" style="width:130px;padding:3px 8px;font-size:12px" v-model="newItem[d.key]" :placeholder="t('＋ 新增')" @keyup.enter="addItem(d.key)" />
            </div>
          </div>
        </div>

        <div v-else-if="setTab==='stages'">
          <table class="data">
            <thead><tr><th style="width:56px">{{ t('序') }}</th><th>{{ t('阶段') }}</th><th style="width:90px">{{ t('商机') }}</th><th style="width:120px">{{ t('操作') }}</th></tr></thead>
            <tbody>
              <tr v-for="s in stages" :key="s.id">
                <td class="tnum">{{ s.seq }}</td>
                <td><span class="st" :class="s.terminal?'tone-grey':''">{{ s.name }}</span><span v-if="s.terminal" class="sub"> {{ t('终态') }}</span></td>
                <td class="tnum">{{ s.used }}</td>
                <td><button class="btn-text" @click="renameStage(s)">{{ t('改名') }}</button><button class="btn-text danger" @click="delStage(s)">{{ t('删除') }}</button></td>
              </tr>
            </tbody>
          </table>
          <div style="display:flex;gap:8px;padding:12px 0">
            <input class="inp" style="width:220px" v-model.trim="newStage" :placeholder="t('新增阶段')" @keyup.enter="addStage" />
            <button class="btn btn-primary" @click="addStage">{{ t('添加') }}</button>
          </div>
        </div>

        <div v-else-if="setTab==='params'">
          <div v-for="g in paramGroups" :key="g.name" class="sec" style="padding:12px 0">
            <div class="sec-t">{{ t(g.name) }}</div>
            <div class="rows">
              <div v-for="p in g.items" :key="p.key" class="row">
                <span class="k" style="width:250px">{{ t(p.label) }}<div class="sub">{{ t(p.desc) }}</div></span>
                <span class="v" style="display:flex;align-items:center;gap:10px">
                  <input class="inp" style="max-width:150px" v-model="paramEdit[p.key]" />
                  <span class="sub">{{ t(p.unit) }}</span>
                </span>
              </div>
            </div>
          </div>
          <div style="padding-top:12px"><button class="btn btn-primary" @click="saveParams">{{ t('保存') }}</button></div>
        </div>

        <div v-else-if="setTab==='users'">
          <table class="data">
            <thead><tr><th>{{ t('姓名') }}</th><th>{{ t('账号') }}</th><th>{{ t('角色') }}</th><th>{{ t('团队') }}</th><th>{{ t('状态') }}</th><th style="width:70px"></th></tr></thead>
            <tbody>
              <tr v-for="u in users" :key="u.id">
                <td>{{ u.name }} <button class="btn-text" @click="renameUser(u)">{{ t('改名') }}</button></td><td class="mono">{{ u.account }}</td>
                <td><span class="st" :class="u.role==='admin'?'tone-info':(u.role==='manager'?'tone-warning':'tone-grey')">{{ {admin:t('管理员'),manager:t('经理'),rep:t('专员')}[u.role] }}</span></td>
                <td>{{ u.team_name }} · {{ u.region }}</td>
                <td><span class="st" :class="u.active?'tone-success':'tone-grey'">{{ u.active?t('在职'):t('停用') }}</span></td>
                <td><button class="btn-text" @click="toggleUser(u)">{{ u.active?t('停用'):t('启用') }}</button></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else-if="setTab==='mem'">
          <div class="sec-t">{{ t('跨会话记忆') }}<span class="grow"></span><span class="mono">{{ mem.rows.length }} / {{ mem.cap }}</span><button class="btn-text danger" @click="clearMemories">{{ t('清空') }}</button></div>
          <div class="rows">
            <div v-for="m in mem.rows" :key="m.id" class="row">
              <span class="k" :class="{muted:!m.enabled}" style="width:auto;flex:1">{{ m.content }}<span v-if="m.refs && m.refs !== '[]'" class="mono muted" style="margin-left:8px">{{ m.refs }}</span></span>
              <span class="r">{{ t('命中') }} {{ m.hits }} · {{ fmtTime(m.updated_at) }}</span>
              <button class="btn-text danger" @click="delMemory(m)">{{ t('删除') }}</button>
            </div>
            <div v-if="!mem.rows.length" class="empty">{{ t('尚无记忆 · 对话里说「记住…」即可收录') }}</div>
          </div>
          <div class="panel-foot"><button class="btn" @click="toggleMemParam">{{ mem.enabled ? t('关闭自动记忆') : t('开启自动记忆') }}</button></div>
        </div>

        <div v-else-if="setTab==='llm'">
          <div class="rows">
            <div class="row"><span class="k">{{ t("状态") }}</span><span class="v"><span class="tag" :class="cfg.hasKey ? 'tone-success' : 'tone-grey'">{{ cfg.hasKey ? t('已配置') : t('未配置') }}</span><span class="sub" style="margin-left:8px">{{ t(cfg.source) }}</span></span><span class="r mono">{{ cfg.model }}</span></div>
            <div class="row"><span class="k">Base URL</span><span class="v"><input class="inp" style="max-width:420px" v-model.trim="cfgForm.base" placeholder="https://api.deepseek.com/v1" /></span></div>
            <div class="row"><span class="k">{{ t("模型") }}</span><span class="v"><input class="inp" style="max-width:260px" v-model.trim="cfgForm.model" placeholder="deepseek-chat" /></span></div>
            <div class="row"><span class="k">API Key</span><span class="v"><input class="inp" style="max-width:420px" type="password" autocomplete="new-password" v-model="cfgForm.key" :placeholder="cfg.hasKey ? '已配置，留空表示不修改' : '粘贴 Key'" /></span></div>
            <div class="row"><span class="k">{{ t("持久化") }}</span><span class="v"><label style="display:flex;align-items:center;gap:7px;font-size:12.5px"><input type="checkbox" v-model="cfgForm.persist" >{{ t('写入用户环境变量') }}</label></span></div>
          </div>
          <div class="panel-foot"><span>
              <button class="btn" :disabled="cfgTesting || !cfg.hasKey" @click="testCfg">{{ cfgTesting ? t('测试中…') : t('测试连接') }}</button>
              <button class="btn btn-primary" @click="saveCfg">{{ t('保存') }}</button>
            </span></div>
          <div v-if="cfgMsg" class="row"><span class="k">{{ t("连通性") }}</span><span class="v mono" :class="cfgOk ? 'pass' : 'fail'">{{ cfgMsg }}</span></div>
        </div>

        <div v-else-if="setTab==='audit'">
          <table class="data">
            <thead><tr><th style="width:150px">{{ t('时间') }}</th><th style="width:80px">{{ t('操作人') }}</th><th style="width:120px">{{ t('对象') }}</th><th>{{ t('动作') }}</th><th style="width:280px">{{ t('变更') }}</th></tr></thead>
            <tbody>
              <tr v-for="a in audit.rows" :key="a.id">
                <td class="mono">{{ fmtTime(a.acted_at) }}</td><td>{{ a.actor_name || t('系统') }}</td><td class="mono">{{ a.obj_type }}:{{ a.obj_id }}</td>
                <td>{{ a.action }}</td><td class="mono" style="font-size:11px;color:var(--aui-muted)">{{ (a.before_value||'—').slice(0,44) }} → {{ (a.after_value||'—').slice(0,44) }}</td>
              </tr>
            </tbody>
          </table>
          <div class="panel-foot"><pager :total="audit.total" :page="audit.page" :size="20" @to="loadAudit" /></div>
        </div>
      </div>

      <!-- 公海池 -->
      <div v-else-if="view==='pool'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('公海池') }}</div>
          </div>
          <div class="spacer"></div>
          <button class="btn btn-secondary" @click="go('settings');setTab='params'">{{ t('自动分配规则') }}</button>
          <button class="btn btn-primary" :disabled="!sel.length" @click="claim">{{ t('批量认领') }}{{ sel.length ? ' ' + sel.length + ' ' + t('条') : '' }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t("公海池") }}</label><button class="f-select" @click="say(this.t('当前版本仅默认公海，多池为 P2'))">{{ t('默认公海 ▾') }}</button></div>
          <div class="f-item"><label>{{ t("来源") }}</label>
            <select class="f-select" v-model="pf.source" @change="loadPool(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="o in dictOf('src')" :key="o" :value="o">{{ st(o) }}</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="pf.kw" @keyup.enter="loadPool(1)" :placeholder="t('搜索公海线索')" /></div>
          <span class="shell-foot plain">{{ t('我的在持') }} {{ pool.mine.holding }} / {{ pool.mine.quota }} · {{ t('剩余') }} {{ pool.mine.left }}</span>
          <div style="flex:1"></div>
          <button class="btn btn-secondary" :disabled="!sel.length" @click="openAssign">{{ t('分配') }}</button>
          <button class="btn btn-secondary" @click="recycle">{{ t('回收扫描') }}</button>
        </div>
        <div class="set-grid">
          <div class="panel">
            <table class="data">
              <thead><tr><th style="width:34px"><input type="checkbox" :checked="sel.length && sel.length === pool.rows.length" @change="toggleAll" /></th><th>{{ t('线索名称') }}</th><th>{{ t('联系人') }}</th><th>{{ t('来源') }}</th><th>{{ t('行业') }}</th><th>{{ t('掉入原因') }}</th><th>{{ t('掉入时间') }}</th><th style="text-align:right">{{ t('停留天数') }}</th></tr></thead>
              <tbody>
                <tr v-for="r in pool.rows" :key="r.id" @click="toggle(r.id)">
                  <td @click.stop><input type="checkbox" :checked="sel.includes(r.id)" @change="toggle(r.id)" /></td>
                  <td><div>{{ r.name }}</div><div class="sub mono">{{ r.code }}</div></td>
                  <td><div>{{ r.contact_name || '—' }}</div><div class="sub mono">{{ r.phone }}</div></td>
                  <td>{{ r.source || '—' }}</td>
                  <td>{{ st(r.industry) || '—' }}</td>
                  <td>{{ r.pool_reason || '—' }}</td>
                  <td class="mono">{{ fmtTime(r.pool_in_at,'date') }}</td>
                  <td class="num" :style="r.poolDays > params.recycle_days ? 'color:var(--aui-danger);font-weight:600' : ''">{{ r.poolDays }} {{ t('天') }}</td>
                </tr>
              </tbody>
            </table>
            <div v-if="!pool.rows.length" class="empty">{{ t('公海暂无待认领线索') }}</div>
            <div class="panel-foot"><pager :total="pool.total" :page="pool.page" :size="pool.size" @to="loadPool" /></div>
          </div>
          <div>
            <div class="panel" style="margin-bottom:12px">
              <div class="panel-head"><div class="panel-title">{{ t('公海统计') }}</div></div>
              <div class="kv" style="padding:12px 16px">
                <div><div class="k">{{ t("待认领") }}</div><div class="v">{{ pool.total }} {{ t('条') }}</div></div>
                <div><div class="k">{{ t("今日掉入") }}</div><div class="v">{{ pool.stats.today }} {{ t('条') }}</div></div>
                <div><div class="k">{{ t("平均停留") }}</div><div class="v">{{ pool.stats.avgDays }} {{ t('天') }}</div></div>
                <div><div class="k">{{ t("我的在持") }}</div><div class="v">{{ pool.mine.holding }} / {{ pool.mine.quota }}</div></div>
              </div>
              <div class="bars" style="padding:0 16px 14px" v-if="pool.stats.byReason.length">
                <div v-for="b in pool.stats.byReason" :key="b.reason" class="barline">
                  <span class="nm">{{ b.reason }}</span>
                  <span class="track"><span class="fill" :style="{width: Math.round(b.n*100/pool.total) + '%'}"></span></span>
                  <span class="val">{{ b.n }} {{ t('条') }}</span>
                </div>
              </div>
            </div>
            <div class="panel">
              <div class="panel-head"><div class="panel-title">{{ t('掉池与认领规则') }}</div></div>
              <div class="kv" style="padding:12px 16px">
                <div><div class="k">{{ t("超期未跟进掉池") }}</div><div class="v">{{ params.recycle_days }} {{ t('天') }}</div></div>
                <div><div class="k">{{ t("认领保护期") }}</div><div class="v">{{ params.protect_days }} {{ t('天') }}</div></div>
                <div><div class="k">{{ t("单人在持上限") }}</div><div class="v">{{ params.claim_quota }} {{ t('条') }}</div></div>
                <div><div class="k">{{ t("回收扫描") }}</div><div class="v mono">{{ params.recycle_scan_cron }}</div></div>
              </div>
              <div class="panel-foot"><button class="btn-text" @click="go('settings');setTab='params'">{{ t('调整参数 →') }}</button></div>
            </div>
          </div>
        </div>
      </div>

      <!-- 工作台 -->
      <div v-else-if="view==='dashboard'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('工作台') }}</div>
          </div>
          <div class="spacer"></div>
          <span class="shell-foot plain">{{ today }}</span>
        </div>
        <div class="kpis">
          <div class="kpi"><div class="k">{{ t("在持线索") }}</div><div class="v">{{ dash.kpi.holding }}</div><div class="s">{{ t("公海") }} {{ dash.kpi.pool }} · {{ t("本月新增") }} {{ dash.kpi.newLeads }}</div></div>
          <div class="kpi"><div class="k">{{ t("管道金额") }}</div><div class="v">{{ wan(dash.kpi.pipeline) }}</div><div class="s">{{ t("未关闭商机") }}</div></div>
          <div class="kpi ok"><div class="k">{{ t("赢单率") }}</div><div class="v">{{ dash.kpi.winRate }}%</div><div class="s">{{ dash.kpi.wins }} {{ t("赢") }} / {{ dash.kpi.loss }} {{ t("输") }}</div></div>
          <div class="kpi"><div class="k">{{ t("已赢单金额") }}</div><div class="v">{{ wan(dash.kpi.wonAmount) }}</div><div class="s">{{ t("本月至今") }}</div></div>
          <div class="kpi" :class="{warn: dash.kpi.overdueCount > 0}"><div class="k">{{ t("逾期回款") }}</div><div class="v">{{ dash.kpi.overdueCount }}</div><div class="s">{{ wan(dash.kpi.overdueAmount) }}</div></div>
          <div class="kpi" :class="{warn: dash.kpi.unsignedCount > 0}"><div class="k">{{ t("待办 / 待签") }}</div><div class="v">{{ dash.kpi.todoCount }}</div><div class="s">{{ t("待签合同") }} {{ dash.kpi.unsignedCount }}</div></div>
        </div>

        <div class="fm-panels" style="margin-top:12px">
          <div class="panel">
            <div class="panel-head"><div class="panel-title">{{ t('今日待办') }}</div><span class="tag tone-info">{{ dash.todos.length + dash.overdue.length + dash.unsigned.length }}</span></div>
            <div class="rows">
              <div v-for="td in dash.todos" :key="'t'+td.id" class="row"><span class="k">{{ st(td.kind) }}</span><span class="v">{{ td.title }}<div class="sub">{{ td.meta }}</div></span><span class="r mono">{{ fmtTime(td.due_at) }}</span></div>
              <div v-for="p in dash.overdue" :key="'p'+p.code" class="row"><span class="k" style="color:var(--aui-danger)">{{ t('催收') }}</span><span class="v">{{ p.customer }} · {{ p.contract }}<div class="sub">{{ fmtTime(p.due_date,'date') }} · {{ t('逾期') }} {{ p.days }}{{ t('天') }} · {{ wan(p.plan_amount_fen) }}</div></span><span class="r"><button class="btn-text" @click="go('payments')">{{ t('去核销') }}</button></span></div>
              <div v-for="k in dash.unsigned" :key="'k'+k.code" class="row"><span class="k">{{ t('签署') }}</span><span class="v">{{ k.project_name }}<div class="sub mono">{{ k.code }} · {{ wan(k.amount_fen) }}</div></span><span class="r"><button class="btn-text" @click="go('contracts')">{{ t('看合同') }}</button></span></div>
              <div v-if="!dash.todos.length && !dash.overdue.length && !dash.unsigned.length" class="empty">{{ t('今天没有待办') }}</div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head"><div class="panel-title">{{ t('销售漏斗') }}</div><span class="tag tone-grey">{{ dash.scope }}</span></div>
            <div class="sec">
              <div class="bars">
                <div v-for="f in dash.funnel" :key="f.stage" class="barline">
                  <span class="nm">{{ st(f.stage) }}</span>
                  <span class="track"><span class="fill" :style="{width: barPct(f.n, dash.funnel) + '%'}"></span></span>
                  <span class="val">{{ f.n }} {{ t('个') }}<small>{{ wan(f.amount) }}</small></span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><div class="panel-title">{{ t('快捷入口') }}</div></div>
          <div style="padding:12px 16px 16px">
            <div class="qa-grid">
              <button class="qa" @click="go('leads');openLeadCreate()"><span class="qa-ic" v-html="ic('plus',15)"></span><span class="qa-t">{{ t('新建线索') }}</span></button>
              <button class="qa" @click="go('customers');openCustCreate()"><span class="qa-ic" v-html="ic('user',15)"></span><span class="qa-t">{{ t('新建客户') }}</span></button>
              <button class="qa" @click="go('opportunities');openOppCreate()"><span class="qa-ic" v-html="ic('swap',15)"></span><span class="qa-t">{{ t('新建商机') }}</span></button>
              <button class="qa" @click="go('leads');openImport()"><span class="qa-ic" v-html="ic('upload',15)"></span><span class="qa-t">{{ t('导入线索') }}</span></button>
            </div>
          </div>
        </div>
      </div>

      <!-- 数据分析 -->
      <div v-else-if="view==='analytics'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('数据分析') }}</div>
          </div>
          <div class="spacer"></div>
          <div class="filters">
            <button v-for="n in [3,6,12]" :key="n" :class="{on: anaMonths===n}" @click="setMonths(n)">{{ t('近') }} {{ n }} {{ t('月') }}</button>
          </div>
          <span class="tag tone-grey">{{ t('范围') }} {{ ana.scope || '—' }}</span>
        </div>
        <div class="fm-panels">
          <div class="panel">
            <div class="panel-head"><div class="panel-title">{{ t('阶段漏斗与转化') }}</div></div>
            <div class="sec">
              <div class="bars">
                <div v-for="f in ana.funnel" :key="f.stage" class="barline">
                  <span class="nm">{{ st(f.stage) }}</span>
                  <span class="track"><span class="fill" :style="{width: barPct(f.reached, ana.funnel, 'reached') + '%'}"></span></span>
                  <span class="val">{{ f.reached }} {{ t('个') }}<small>{{ f.rate === null ? '' : t('转化 ') + f.rate + '%' }}</small></span>
                </div>
              </div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head"><div class="panel-title">{{ t('月度趋势') }}</div><span class="tag tone-grey">{{ t('线索 / 赢单额') }}</span></div>
            <div class="sec">
              <div class="cols">
                <div v-for="s in ana.series" :key="s.month" class="col">
                  <div class="cbar" :style="{height: barPct(s.wonAmount, ana.series, 'wonAmount') + '%'}"><i :style="{height: barPct(s.leads, ana.series, 'leads') + '%', background:'var(--aui-warning)'}"></i></div>
                  <span class="cl">{{ s.month.slice(5) }}</span>
                </div>
                <div v-if="!ana.series.length" class="empty">{{ t('暂无数据') }}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="panel" style="margin-top:12px">
          <div class="panel-head"><div class="panel-title">{{ t('业绩排行') }}</div></div>
          <table class="data">
            <thead><tr><th style="width:48px">#</th><th>{{ t('负责人') }}</th><th style="text-align:right">{{ t('在持商机') }}</th><th style="text-align:right">{{ t('管道金额') }}</th><th style="text-align:right">{{ t('赢单') }}</th><th style="text-align:right">{{ t('输单') }}</th><th style="text-align:right">{{ t('赢单率') }}</th><th style="text-align:right">{{ t('赢单金额') }}</th></tr></thead>
            <tbody>
              <tr v-for="(o,i) in ana.ranking" :key="o.id">
                <td class="tnum">{{ i + 1 }}</td><td>{{ o.name }}</td><td class="num">{{ o.opps }}</td>
                <td class="num">{{ wan(o.pipeline) }}</td><td class="num">{{ o.wins || 0 }}</td><td class="num">{{ o.loss || 0 }}</td>
                <td class="num">{{ o.winRate === null ? '—' : o.winRate + '%' }}</td><td class="num">{{ wan(o.wonAmount) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 商机管理 -->
      <div v-else-if="view==='opportunities' && drill==='opp'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('商机详情') }}</div>
          </div>
        </div>
        <div><span class="back-link" @click="drill=''"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6l-6 6 6 6"/></svg>{{ t('返回商机看板') }}</span></div>
        <div class="cust-head">
          <div class="cust-avatar">{{ (d.name||'商').slice(0,1) }}</div>
          <div>
            <div class="cust-name">{{ d.name }}</div>
            <div class="cust-tags">
              <span class="tag" :class="TONE[d.stage]">{{ st(d.stage) }}</span>
              <span class="tag tone-grey">{{ wan(d.amount_fen) }}</span>
              <span class="tag tone-grey">{{ d.product_line || t('产品线未填') }}</span>
              <span class="tag tone-grey mono" @click="openCustomer(d.customer_id)" style="cursor:pointer">{{ (d.customer||{}).name || '—' }}</span>
              <span class="tag tone-grey">{{ t('负责人：') }}{{ (users.find(u=>u.id===d.owner_id)||{}).name || '—' }}</span>
              <span class="tag tone-grey">{{ t('预计成交') }} {{ fmtTime(d.expect_close_date,'date') }}</span>
                <span v-if="d.discount_pct" class="tag" :class="d.over_authority?'tone-warning':'tone-grey'">{{ t('折扣') }} {{ d.discount_pct }}%{{ d.over_authority ? ' · ' + t('超权限已留痕') : '' }}</span>
            </div>
          </div>
          <div class="acts">
            <button class="btn btn-secondary" @click="openOppFollow()">{{ t('记跟进') }}</button>
            <button class="btn btn-secondary" v-if="!isTerminal" @click="openWin()">{{ t('录入成交') }}</button>
            <button class="btn btn-secondary" v-if="!isTerminal" style="color:var(--aui-danger)" @click="openLoss()">{{ t('标记输单') }}</button>
            <button class="btn btn-primary" v-if="!isTerminal" @click="openAdvance()">{{ t('推进阶段') }}</button>
          </div>
        </div>
        <div class="ctabs">
          <button class="ctab" :class="{on:oTab==='base'}" @click="oTab='base'">{{ t('基本信息') }}</button>
          <button class="ctab" :class="{on:oTab==='follows'}" @click="oTab='follows'">{{ t('跟进记录') }}</button>
          <button class="ctab" :class="{on:oTab==='logs'}" @click="oTab='logs'">{{ t('阶段变更流水') }}</button>
          <button class="ctab" :class="{on:oTab==='cts'}" @click="oTab='cts'">{{ t('关联合同') }}</button>
        </div>
        <div class="panel" v-if="oTab==='base'">
          <div class="kv" style="padding:14px 18px">
            <div><div class="k">{{ t("商机编号") }}</div><div class="v mono">{{ d.code }}</div></div>
            <div><div class="k">{{ t("商机名称") }}</div><div class="v">{{ d.name }}</div></div>
            <div><div class="k">{{ t("所属客户") }}</div><div class="v">{{ (d.customer||{}).name }}（{{ (d.customer||{}).code }}）</div></div>
            <div><div class="k">{{ t("当前阶段") }}</div><div class="v"><span class="st" :class="TONE[d.stage]">{{ st(d.stage) }}</span></div></div>
            <div><div class="k">{{ t("金额") }}</div><div class="v">{{ wan(d.amount_fen) }}</div></div>
            <div><div class="k">{{ t("成交金额") }}</div><div class="v">{{ d.win_amount_fen ? wan(d.win_amount_fen) : '—' }}</div></div>
            <div><div class="k">{{ t("产品线") }}</div><div class="v">{{ d.product_line || '—' }}</div></div>
            <div><div class="k">{{ t("预计成交") }}</div><div class="v">{{ fmtTime(d.expect_close_date,'date') }}</div></div>
            <div><div class="k">{{ t("下次跟进") }}</div><div class="v">{{ fmtTime(d.next_follow_date,'date') }}</div></div>
            <div><div class="k">{{ t("阶段停留") }}</div><div class="v">{{ fmtTime(d.stage_since,'date') }} {{ t('起') }}</div></div>
            <div><div class="k">{{ t("报价折扣") }}</div><div class="v">{{ d.discount_pct ? d.discount_pct + '%' + (d.over_authority ? ' · ' + t('超权限') : '') : '—' }}</div></div>
            <div><div class="k">{{ t("输单归因") }}</div><div class="v">{{ d.loss_reason || '—' }}</div></div>
          </div>
        </div>
        <div class="panel" v-else-if="oTab==='follows'">
          <div class="tl" style="padding:14px 18px">
            <div v-for="f in d.follows" :key="f.id" class="tl-item">
              <span class="tl-dot"></span>
              <div><div class="tl-h">{{ st(f.way) }} · {{ f.operatorName }}<span class="muted mono" style="font-size:11px">{{ fmtTime(f.follow_at) }}</span></div><div class="tl-c">{{ f.content }}</div></div>
            </div>
            <div v-if="!d.follows || !d.follows.length" class="empty">{{ t('暂无跟进记录') }}</div>
          </div>
          <div class="panel-foot"><button class="btn-text" @click="openOppFollow()">{{ t('＋ 新增跟进') }}</button></div>
        </div>
        <div class="panel" v-else-if="oTab==='logs'">
          <div class="tl" style="padding:14px 18px">
            <div v-for="l in d.logs" :key="l.id" class="tl-item">
              <span class="tl-dot" style="background:var(--aui-warning)"></span>
              <div><div class="tl-h">{{ l.from_stage ? st(l.from_stage) : t('建单') }} → {{ st(l.to_stage) }}<span class="muted mono" style="font-size:11px">{{ fmtTime(l.changed_at) }}</span></div><div class="tl-c">{{ l.note || '' }}</div><div class="tl-m">{{ l.operatorName }}</div></div>
            </div>
            <div v-if="!d.logs || !d.logs.length" class="empty">{{ t('暂无变更记录') }}</div>
          </div>
        </div>
        <div class="panel" v-else>
          <table class="data">
            <thead><tr><th>{{ t('合同编号') }}</th><th>{{ t('项目') }}</th><th style="text-align:right">{{ t('金额') }}</th><th>{{ t('状态') }}</th></tr></thead>
            <tbody>
              <tr v-for="k in d.contracts" :key="k.id"><td class="mono">{{ k.code }}</td><td>{{ k.project_name }}</td><td class="num">{{ fmtFen(k.amount_fen) }}</td><td><span class="st" :class="TONE[k.status]">{{ st(k.status) }}</span></td></tr>
              <tr v-if="!d.contracts || !d.contracts.length"><td colspan="4" class="empty">{{ t('尚无合同') }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else-if="view==='opportunities'" class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ t('商机管理') }}</div>
          </div>
          <div class="spacer"></div>
          <div class="filters">
            <button :class="{on:of.mode==='board'}" @click="setOppMode('board')">{{ t('看板视图') }}</button>
            <button :class="{on:of.mode==='list'}" @click="setOppMode('list')">{{ t('列表视图') }}</button>
          </div>
          <button class="btn btn-primary" @click="openOppCreate()">{{ t('＋ 新建商机') }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t("负责人") }}</label>
            <select class="f-select" v-model="of.owner" @change="loadOpps(1)">
              <option value="">{{ t('全部（范围内）') }}</option>
              <option v-for="u in users.filter(x=>x.active)" :key="u.id" :value="u.id">{{ u.name }}</option>
            </select>
          </div>
          <div class="f-item" v-if="of.mode==='list'"><label>{{ t("阶段") }}</label>
            <select class="f-select" v-model="of.stage" @change="loadOpps(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="b in opp.board" :key="b.stage" :value="b.stage">{{ st(b.stage) }}（{{ b.n }}）</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="of.kw" @keyup.enter="loadOpps(1)" :placeholder="t('商机名 / 编号')" /></div>
          <span class="shell-foot plain">{{ t('管道') }} {{ wan(pipelineAmt) }} · {{ opp.total }} {{ t('个') }}</span>
        </div>

        <div v-if="of.mode==='board'" class="board">
          <div v-for="b in opp.board" :key="b.stage" class="kcol" :class="{over: of.dragTo===b.stage && of.drag && of.drag.stage!==b.stage}"
               @dragover.prevent="of.dragTo=b.stage" @dragleave.self="of.dragTo=''" @drop.prevent="onDrop(b.stage)">
            <div class="kcol-hd">
              <span class="nm"><i class="sdot" :style="{background:stageColor(b.stage)}"></i>{{ st(b.stage) }}</span>
              <span class="mt">{{ b.n }} {{ t('个') }} · {{ wan(b.amount) }}</span>
            </div>
            <div class="kcol-bd">
              <div v-for="r in boardCards(b.stage)" :key="r.id" class="kcard" :class="{dragging: of.drag && of.drag.id===r.id, locked: stageTerminal(r.stage)}"
                   :draggable="!stageTerminal(r.stage) ? 'true' : 'false'"
                   @dragstart="onDragStart(r)" @dragend="of.drag=null;of.dragTo=''" @click="openOpp(r.id)">
                <div class="co">{{ r.name }}</div>
                <div class="amt">{{ wan(r.amount_fen) }}</div>
                <div class="rw">
                  <span class="tag tone-grey">{{ r.product_line || '—' }}</span>
                  <span class="sp"></span>
                  <span class="due">{{ fmtTime(r.expect_close_date,'date') }} {{ t('截止') }}</span>
                  <span class="due" :class="{hot: r.stayDays > 14}">{{ t('停') }}{{ r.stayDays }}{{ t('天') }}</span>
                </div>
                <div class="rw">
                  <span class="av">{{ (r.ownerName||'—').slice(0,1) }}</span>
                  <span>{{ r.ownerName }}</span>
                  <span class="sp"></span>
                  <span v-if="r.discount_pct" class="tag" :class="r.over_authority?'tone-warning':'tone-grey'">{{ t('折扣') }} {{ r.discount_pct }}%</span>
                  <span v-if="r.status==='已赢单'" class="tag" :class="r.hasContract?'tone-success':'tone-info'">{{ r.hasContract?t('已下推合同'):t('可下推合同') }}</span>
                </div>
              </div>
              <div v-if="!boardCards(b.stage).length" class="kempty">—</div>
            </div>
          </div>
        </div>

        <div class="panel" v-else>
          <div class="panel-head"><div class="panel-title">{{ t('商机列表') }}</div></div>
          <table class="data">
            <thead><tr><th>{{ t('商机编号') }}</th><th>{{ t('商机名称') }}</th><th>{{ t('客户') }}</th><th>{{ t('阶段') }}</th><th style="text-align:right">{{ t('金额') }}</th><th>{{ t('产品线') }}</th><th>{{ t('预计成交') }}</th><th style="text-align:right">{{ t('停留') }}</th><th>{{ t('负责人') }}</th><th>{{ t('输单归因') }}</th></tr></thead>
            <tbody>
              <tr v-for="r in opp.rows" :key="r.id" @click="openOpp(r.id)">
                <td class="mono">{{ r.code }}</td>
                <td>{{ r.name }}</td>
                <td>{{ r.customer_name }}</td>
                <td>
                  <span class="st" :class="TONE[r.stage]">{{ st(r.stage) }}</span>
                  <span v-if="r.over_authority" class="tag tone-warning" style="margin-left:6px">{{ t('折扣') }} {{ r.discount_pct }}%</span>
                </td>
                <td class="num">{{ wan(r.amount_fen) }}</td>
                <td>{{ r.product_line || '—' }}</td>
                <td>{{ r.expect_close_date || '—' }}<div class="sub" v-if="r.win_amount_fen">{{ t('成交') }} {{ wan(r.win_amount_fen) }}</div></td>
                <td class="num" :style="r.stayDays > 14 ? 'color:var(--aui-warning);font-weight:600' : ''">{{ r.stayDays }} {{ t('天') }}</td>
                <td>{{ r.ownerName }}</td>
                <td><span v-if="r.loss_reason" style="color:var(--aui-danger)">{{ r.loss_reason }}</span><span v-else class="muted">—</span></td>
              </tr>
            </tbody>
          </table>
          <div v-if="!opp.rows.length" class="empty">{{ t('暂无商机') }}</div>
          <div class="panel-foot"><span>{{ opp.board.map(b => b.stage + ' ' + b.n).join(' · ') }}</span><pager :total="opp.total" :page="opp.page" :size="opp.size" @to="loadOpps" /></div>
        </div>
      </div>

      <!-- 合同管理 -->
      <div v-else-if="view==='contracts'" class="shell">
        <div class="shell-head">
          <div><div class="shell-title">{{ t('合同管理') }}</div></div>
          <div class="spacer"></div>
          <button class="btn btn-primary" @click="openContractCreate()">＋ {{ t('新建合同') }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t('状态') }}</label>
            <select class="f-select" v-model="kf.status" @change="loadContracts(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="s in ['待签署','履行中','已回清']" :key="s" :value="s">{{ t(s) }}</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="kf.kw" @keyup.enter="loadContracts(1)" :placeholder="t('编号 / 项目 / 客户')" /></div>
          <span class="shell-foot plain">{{ contracts2.total }} {{ t('条') }}</span>
        </div>
        <div class="panel">
          <table class="data">
            <thead><tr><th>{{ t('合同编号') }}</th><th>{{ t('项目') }}</th><th>{{ t('客户') }}</th><th style="text-align:right">{{ t('金额') }}</th><th>{{ t('签约日') }}</th><th>{{ t('回款进度') }}</th><th>{{ t('状态') }}</th><th>{{ t('负责人') }}</th><th style="width:230px"></th></tr></thead>
            <tbody>
              <tr v-for="r in contracts2.rows" :key="r.id">
                <td class="mono">{{ r.code }}</td>
                <td>{{ r.project_name }}</td>
                <td>{{ r.customerName }}</td>
                <td class="num">{{ fmtFen(r.amount_fen) }}</td>
                <td>{{ fmtTime(r.sign_date,'date') }}</td>
                <td><div class="bar"><i :style="{width:(r.amount_fen?Math.round((r.paidFen||0)*100/r.amount_fen):0)+'%'}"></i></div><span class="mono" style="font-size:11px">{{ fmtFen(r.paidFen||0) }} / {{ fmtFen(r.amount_fen) }}</span></td>
                <td><span class="st" :class="TONE[r.status]">{{ st(r.status) }}</span></td>
                <td>{{ ownerName(r.owner_id) }}</td>
                <td>
                  <button class="btn-text" v-if="r.status==='待签署'" @click="advanceContract(r)">{{ t('转履行') }}</button>
                  <button class="btn-text" v-if="r.status==='履行中'" @click="advanceContract(r)">{{ t('转回清') }}</button>
                  <button class="btn-text" @click="genPlans(r)">{{ t('分期') }}</button>
                  <button class="btn-text" @click="openOrderPush(r)">{{ t('下推订单') }}</button>
                  <button class="btn-text" @click="openContractEdit(r)">{{ t('编辑') }}</button>
                  <button class="btn-text danger" @click="delContract(r)">×</button>
                </td>
              </tr>
            </tbody>
          </table>
          <div v-if="!contracts2.rows.length" class="empty">{{ t('暂无记录') }}</div>
          <div class="panel-foot"><pager :total="contracts2.total" :page="contracts2.page" :size="contracts2.size" @to="loadContracts" /></div>
        </div>
      </div>

      <!-- 订单管理 -->
      <div v-else-if="view==='orders'" class="shell">
        <div class="shell-head">
          <div><div class="shell-title">{{ t('订单管理') }}</div></div>
          <div class="spacer"></div>
          <button class="btn btn-primary" @click="openOrderPush()">{{ t('下推订单') }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t('状态') }}</label>
            <select class="f-select" v-model="of2.status" @change="loadOrders2(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="s in ['待发货','部分发货','已发货','已签收']" :key="s" :value="s">{{ st(s) }}</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="of2.kw" @keyup.enter="loadOrders2(1)" :placeholder="t('编号 / 项目')" /></div>
          <span class="shell-foot plain">{{ orders2.total }} {{ t('条') }}</span>
        </div>
        <div class="panel">
          <table class="data">
            <thead><tr><th>{{ t('订单') }}</th><th>{{ t('合同') }}</th><th>{{ t('项目') }}</th><th>{{ t('客户') }}</th><th style="text-align:right">{{ t('金额') }}</th><th style="text-align:right">{{ t('发货') }}</th><th>{{ t('状态') }}</th><th>{{ t('负责人') }}</th><th style="width:70px"></th></tr></thead>
            <tbody>
              <tr v-for="r in orders2.rows" :key="r.id">
                <td class="mono">{{ r.code }}</td>
                <td class="mono">{{ r.contract_code }}</td>
                <td>{{ r.project_name }}</td>
                <td>{{ r.customerName }}</td>
                <td class="num">{{ fmtFen(r.amount_fen) }}</td>
                <td class="num">{{ r.shippedQty }} / {{ r.orderedQty }}</td>
                <td><span class="st" :class="TONE[r.status]">{{ st(r.status) }}</span></td>
                <td>{{ ownerName(r.owner_id) }}</td>
                <td><button class="btn-text" v-if="r.shippedQty < r.orderedQty" @click="openShip(r)">{{ t('发货') }}</button></td>
              </tr>
            </tbody>
          </table>
          <div v-if="!orders2.rows.length" class="empty">{{ t('暂无记录') }}</div>
          <div class="panel-foot"><pager :total="orders2.total" :page="orders2.page" :size="orders2.size" @to="loadOrders2" /></div>
        </div>
      </div>

      <!-- 发货管理 -->
      <div v-else-if="view==='shipments'" class="shell">
        <div class="shell-head">
          <div><div class="shell-title">{{ t('发货管理') }}</div></div>
          <div class="spacer"></div>
          <button class="btn btn-primary" @click="openShip()">{{ t('发货') }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t('状态') }}</label>
            <select class="f-select" v-model="sf.status" @change="loadShipments(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="s in ['已发货','已签收']" :key="s" :value="s">{{ st(s) }}</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="sf.kw" @keyup.enter="loadShipments(1)" :placeholder="t('编号 / 名称')" /></div>
          <span class="shell-foot plain">{{ shipments2.total }} {{ t('条') }}</span>
        </div>
        <div class="panel">
          <table class="data">
            <thead><tr><th>{{ t('发货单') }}</th><th>{{ t('订单') }}</th><th>{{ t('项目') }}</th><th style="text-align:right">{{ t('数量') }}</th><th>{{ t('方式') }}</th><th>{{ t('单号') }}</th><th>{{ t('状态') }}</th><th>{{ t('签收时间') }}</th><th style="width:70px"></th></tr></thead>
            <tbody>
              <tr v-for="r in shipments2.rows" :key="r.id">
                <td class="mono">{{ r.code }}</td>
                <td class="mono">{{ r.so_code }}</td>
                <td>{{ r.project_name || '—' }}</td>
                <td class="num">{{ r.qty }}</td>
                <td>{{ st(r.logistics) || '—' }}</td>
                <td class="mono">{{ r.tracking_no || '—' }}</td>
                <td><span class="st" :class="TONE[r.status]">{{ st(r.status) }}</span></td>
                <td>{{ fmtTime(r.signed_at) }}</td>
                <td><button class="btn-text" v-if="r.status!=='已签收'" @click="signShipment(r)">{{ t('签收') }}</button></td>
              </tr>
            </tbody>
          </table>
          <div v-if="!shipments2.rows.length" class="empty">{{ t('暂无记录') }}</div>
          <div class="panel-foot"><pager :total="shipments2.total" :page="shipments2.page" :size="shipments2.size" @to="loadShipments" /></div>
        </div>
      </div>

      <!-- 回款管理 -->
      <div v-else-if="view==='payments'" class="shell">
        <div class="shell-head">
          <div><div class="shell-title">{{ t('回款管理') }}</div></div>
          <div class="spacer"></div>
          <button class="btn btn-primary" @click="openPlanAdd()">＋ {{ t('新增收款') }}</button>
        </div>
        <div class="shell-filters">
          <div class="f-item"><label>{{ t('状态') }}</label>
            <select class="f-select" v-model="pf2.status" @change="loadPayments(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="s in ['未回款','已回款']" :key="s" :value="s">{{ st(s) }}</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="pf2.kw" @keyup.enter="loadPayments(1)" :placeholder="t('编号 / 项目 / 客户')" /></div>
          <span class="shell-foot plain">{{ payments2.total }} {{ t('条') }}</span>
        </div>
        <div class="panel">
          <table class="data">
            <thead><tr><th>{{ t('期次编号') }}</th><th>{{ t('合同') }}</th><th>{{ t('项目') }}</th><th>{{ t('客户') }}</th><th>{{ t('期名') }}</th><th style="text-align:right">{{ t('计划金额') }}</th><th style="text-align:right">{{ t('已核销') }}</th><th>{{ t('到期日') }}</th><th>{{ t('状态') }}</th><th style="width:70px"></th></tr></thead>
            <tbody>
              <tr v-for="r in payments2.rows" :key="r.id">
                <td class="mono">{{ r.code }}</td>
                <td class="mono">{{ r.contract_code }}</td>
                <td>{{ r.project_name }}</td>
                <td>{{ r.customerName }}</td>
                <td>{{ st(r.period_name) }}</td>
                <td class="num">{{ fmtFen(r.plan_amount_fen) }}</td>
                <td class="num">{{ fmtFen(r.paidFen||0) }}</td>
                <td :style="r.overdueDays > 0 ? 'color:var(--aui-danger)' : ''">{{ fmtTime(r.due_date,'date') }}<span v-if="r.overdueDays > 0"> · {{ t('逾期') }} {{ r.overdueDays }}{{ t('天') }}</span></td>
                <td><span class="st" :class="TONE[r.status]">{{ st(r.status) }}</span></td>
                <td><button class="btn-text" v-if="r.remainFen > 0" @click="openWriteoff(r)">{{ t('核销') }}</button></td>
              </tr>
            </tbody>
          </table>
          <div v-if="!payments2.rows.length" class="empty">{{ t('暂无记录') }}</div>
          <div class="panel-foot"><pager :total="payments2.total" :page="payments2.page" :size="payments2.size" @to="loadPayments" /></div>
        </div>
      </div>

      <!-- 其余模块 -->
      <div v-else class="shell">
        <div class="shell-head">
          <div>
            <div class="shell-title">{{ title }}</div>
          </div>
          <div class="spacer"></div>
          <span class="tag tone-grey">{{ t('当前只读') }}</span>
        </div>
        <div class="shell-filters">
          <div class="f-item" v-if="(rec.statusCounts||[]).length"><label>{{ t("状态") }}</label>
            <select class="f-select" v-model="rf.status" @change="loadRecords(1)">
              <option value="">{{ t('全部') }}</option>
              <option v-for="s in rec.statusCounts" :key="s.status" :value="s.status">{{ st(s.status) }}（{{ s.n }}）</option>
            </select>
          </div>
          <div class="f-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input v-model.trim="rf.kw" @keyup.enter="loadRecords(1)" :placeholder="t('编号 / 名称')" /></div>
          <span class="shell-foot plain">{{ rec.total }} {{ t('条') }}</span>
        </div>
        <div class="panel">
          <table class="data" v-if="(COLS[view]||[]).length && rec.rows.length">
            <thead><tr><th v-for="c in COLS[view]" :key="c[0]">{{ t(c[1]) }}</th></tr></thead>
            <tbody><tr v-for="(r,i) in rec.rows" :key="i"><td v-for="c in COLS[view]" :key="c[0]" :class="{mono:MONEY.has(c[0])}">{{ cell(r,c[0]) }}</td></tr></tbody>
          </table>
          <div v-else class="empty">{{ t('暂无记录') }}</div>
          <div class="panel-foot"><pager :total="rec.total" :page="rec.page" :size="rec.size" @to="loadRecords" /></div>
        </div>
      </div>
    </div>
  </main>

  <!-- 客户表单抽屉 -->
  <div v-if="cform.open" class="drawer-mask" @click="cform.open=false"></div>
  <div v-if="cform.open" class="drawer" style="width:min(560px,86vw)">
    <div class="drawer-h">
      <div style="flex:1">
        <div class="ttl">{{ cform.row ? t('编辑客户') : t('新增客户') }}</div>
        <div class="meta" v-if="cform.row"><span class="mono">{{ cform.row.code }}</span></div>
      </div>
      <button class="icon-btn" @click="cform.open=false" v-html="ic('x',16)"></button>
    </div>
    <div class="drawer-b">
      <div class="sec">
        <div class="sec-t">{{ t('标识信息') }}</div>
        <div class="f2">
          <div><label class="lbl">{{ t("客户名称") }} *</label><input class="inp" v-model.trim="cform.v.name" /></div>
          <div><label class="lbl">{{ t("工商全称") }}</label><input class="inp" v-model.trim="cform.v.legalName" placeholder="营业执照名称" /></div>
        </div>
      </div>
      <div class="sec">
        <div class="sec-t">{{ t('画像信息') }}</div>
        <div class="f2">
          <div><label class="lbl">{{ t("行业") }}</label><select class="inp" v-model="cform.v.industry"><option value="">{{ t('未填') }}</option><option v-for="o in dictOf('ind')" :key="o" :value="o">{{ st(o) }}</option></select></div>
          <div><label class="lbl">{{ t("企业规模") }}</label><select class="inp" v-model="cform.v.size"><option value="">{{ t('未填') }}</option><option v-for="o in dictOf('size')" :key="o" :value="o">{{ st(o) }}</option></select></div>
          <div><label class="lbl">{{ t("来源") }}</label><select class="inp" v-model="cform.v.source"><option value="">{{ t('未填') }}</option><option v-for="o in dictOf('src')" :key="o" :value="o">{{ st(o) }}</option></select></div>
          <div><label class="lbl">{{ t("官网") }}</label><input class="inp" v-model.trim="cform.v.website" placeholder="https://" /></div>
          <div style="grid-column:1 / span 2"><label class="lbl">{{ t("地址") }}</label><input class="inp" v-model.trim="cform.v.address" /></div>
          <div style="grid-column:1 / span 2"><label class="lbl">{{ t("备注") }}</label><textarea class="ta" v-model="cform.v.note" :placeholder="t('决策链、竞争态势、历史合作等')"></textarea></div>
        </div>
      </div>
      <div class="sec">
        <div class="sec-t">{{ t('归属与状态') }}</div>
        <div class="f2">
          <div><label class="lbl">{{ t("负责人") }}</label><select class="inp" v-model="cform.v.ownerId"><option :value="''">{{ t('未分配') }}</option><option v-for="u in users.filter(x=>x.active)" :key="u.id" :value="u.id">{{ u.name }} · {{ u.team_name }}</option></select></div>
          <div><label class="lbl">{{ t("大区") }}</label><input class="inp" :value="cformRegion" :placeholder="t('随负责人带出')" readonly /></div>
          <div><label class="lbl">{{ t("客户状态") }}</label><select class="inp" v-model="cform.v.status"><option v-for="o in ['合作中','培育','流失']" :key="o" :value="o">{{ st(o) }}</option></select></div>
        </div>
      </div>
    </div>
    <div class="drawer-f">
      <div style="flex:1"></div>
      <button class="btn" @click="cform.open=false">{{ t('取消') }}</button>
      <button class="btn btn-primary" :disabled="cform.busy" @click="saveCust">{{ cform.busy ? t('保存中…') : t('保存') }}</button>
    </div>
  </div>

  <!-- 详情抽屉 -->
  <div v-if="drawer.open" class="drawer-mask" @click="closeDrawer"></div>
  <div v-if="drawer.open" class="drawer">
    <div class="drawer-h">
      <div style="flex:1">
        <div class="ttl">{{ d.name || d.customer?.name }}</div>
        <div class="meta">
          <span class="mono">{{ d.code }}</span>
          <span class="st" :class="TONE[d.status]">{{ st(d.status) }}</span>
          <span>{{ d.ownerName || t('公海中') }}</span>
        </div>
      </div>
      <button class="icon-btn" @click="closeDrawer" v-html="ic('x',16)"></button>
    </div>

    <div class="drawer-b">
      <template v-if="drawer.kind==='lead'">
        <div class="sec">
          <div class="kv">
            <div><div class="k">{{ t("联系人") }}</div><div class="v">{{ d.contact_name || '—' }} <span class="mono muted">{{ d.phone }}</span></div></div>
            <div><div class="k">{{ t("来源") }}</div><div class="v">{{ d.source || '—' }}</div></div>
            <div><div class="k">{{ t("行业 / 规模") }}</div><div class="v">{{ st(d.industry) || '—' }} · {{ st(d.size) || '—' }}</div></div>
            <div><div class="k">{{ t("最后跟进") }}</div><div class="v">{{ fmtTime(d.last_follow_at) }}</div></div>
            <div><div class="k">{{ t("下次跟进") }}</div><div class="v">{{ fmtTime(d.next_follow_date,'date') }}</div></div>
            <div><div class="k">{{ t("停留") }}</div><div class="v">{{ d.stayDays }} {{ t('天') }}</div></div>
          </div>
        </div>
        <div class="sec">
          <div class="sec-t">{{ t('跟进记录') }}<span class="grow"></span><button class="btn-text" @click="openFollow('lead',d.id)">{{ t('＋ 记跟进') }}</button></div>
          <div class="tl">
            <div v-for="f in d.follows" :key="f.id" class="tl-item">
              <span class="tl-dot"></span>
              <div><div class="tl-h">{{ st(f.way) }}<span class="muted mono" style="font-size:11px">{{ fmtTime(f.follow_at) }}</span></div><div class="tl-c">{{ f.content }}</div></div>
            </div>
            <div v-if="!d.follows || !d.follows.length" class="empty">{{ t('尚无跟进') }}</div>
          </div>
        </div>
        <div class="sec" v-if="d.flows && d.flows.length">
          <div class="sec-t">{{ t('流转') }}</div>
          <div class="tl">
            <div v-for="f in d.flows" :key="f.id" class="tl-item">
              <span class="tl-dot" style="background:var(--aui-warning)"></span>
              <div><div class="tl-h">{{ f.action }}<span class="muted mono" style="font-size:11px">{{ fmtTime(f.acted_at) }}</span></div><div class="tl-m">{{ f.reason || '' }}</div></div>
            </div>
          </div>
        </div>
      </template>

    </div>

    <div class="drawer-f">
      <template v-if="drawer.kind==='lead'">
        <button class="btn btn-primary" @click="openFollow('lead',d.id)">{{ t('记跟进') }}</button>
        <button class="btn" @click="openLeadEdit(d)">{{ t('编辑') }}</button>
        <button class="btn" v-if="d.owner_id" @click="releaseLead(d)">{{ t('退回公海') }}</button>
        <button class="btn" v-else disabled>{{ t('公海中') }}</button>
        <div class="grow" style="flex:1"></div>
        <button class="btn btn-primary" v-if="d.status!=='已转化' && d.owner_id" @click="convertLead(d)">{{ t('转为客户') }}</button>
      </template>
    </div>
  </div>

  <!-- 确认模态 -->
  <div v-if="askBox.open" class="mask" @click.self="answer(false)">
    <div class="modal sm">
      <div class="modal-h">{{ askBox.title }}</div>
      <div class="modal-b"><div class="msg">{{ askBox.text }}</div></div>
      <div class="modal-f">
        <button class="btn" @click="answer(false)">{{ t('取消') }}</button>
        <button class="btn" :class="askBox.danger ? 'btn-danger' : 'btn-primary'" @click="answer(true)">{{ askBox.ok }}</button>
      </div>
    </div>
  </div>

  <!-- 输入模态 -->
  <div v-if="promptBox.open" class="mask" @click.self="reply(null)">
    <div class="modal sm">
      <div class="modal-h">{{ promptBox.title }}</div>
      <div class="modal-b">
        <div><label class="lbl">{{ promptBox.label }}</label>
          <input class="inp" v-model="promptBox.value" @keyup.enter="reply(promptBox.value)" ref="pinp" />
        </div>
      </div>
      <div class="modal-f">
        <button class="btn" @click="reply(null)">{{ t('取消') }}</button>
        <button class="btn btn-primary" @click="reply(promptBox.value)">{{ t('确定') }}</button>
      </div>
    </div>
  </div>

  <!-- 通用弹层 -->
  <div v-if="modal.open" class="mask" @click.self="modal.open=false">
    <div class="modal">
      <div class="modal-h">{{ modal.title }}<span style="flex:1"></span><button class="icon-btn" @click="modal.open=false" v-html="ic('x',15)"></button></div>
      <div class="modal-b">
        <div v-if="modal.note" class="muted" style="font-size:12px">{{ modal.note }}</div>
        <div class="f2">
          <div v-for="f in modal.fields" :key="f.k" :style="f.span===2?'grid-column:1 / span 2':''">
            <label class="lbl">{{ f.label }}</label>
            <input v-if="f.type==='text'" class="inp" v-model="modal.val[f.k]" :placeholder="f.ph || ''" />
            <input v-else-if="f.type==='date'" class="inp" type="date" v-model="modal.val[f.k]" />
            <input v-else-if="f.type==='number'" class="inp" type="number" v-model="modal.val[f.k]" />
            <select v-else-if="f.type==='select'" class="inp" v-model="modal.val[f.k]"><option v-for="o in f.options" :key="o" :value="o">{{ st(o) }}</option></select>
            <select v-else-if="f.type==='owner'" class="inp" v-model="modal.val[f.k]"><option :value="''">{{ t('不分配（进公海）') }}</option><option v-for="u in users.filter(x=>x.active)" :key="u.id" :value="u.id">{{ u.name }}</option></select>
            <div v-else-if="f.type==='chips'" class="chips">
              <span v-for="o in f.options" :key="o" class="chip" :class="{on: modal.val[f.k] === o}" @click="modal.val[f.k] = o">{{ st(o) }}</span>
            </div>
            <select v-else-if="f.type==='selectx'" class="inp" v-model="modal.val[f.k]"><option v-for="o in f.options" :key="o.v" :value="o.v">{{ o.l }}</option></select>
            <label v-else-if="f.type==='check'" class="chk"><input type="checkbox" v-model="modal.val[f.k]" />{{ f.ph }}</label>
            <select v-else-if="f.type==='customer'" class="inp" v-model="modal.val[f.k]"><option value="">{{ t('选择客户') }}</option><option v-for="c in custOptions" :key="c.v" :value="c.v">{{ c.l }}</option></select>
            <select v-else-if="f.type==='product'" class="inp" v-model="modal.val[f.k]"><option value="">{{ t('不限') }}</option><option v-for="p in productLines" :key="p" :value="p">{{ p }}</option></select>
            <textarea v-else-if="f.type==='area'" class="ta" v-model="modal.val[f.k]" :placeholder="f.ph || ''"></textarea>
            <input v-else class="inp" v-model="modal.val[f.k]" :placeholder="f.ph || ''" />
          </div>
        </div>
        <div v-if="modal.result" class="mono" style="font-size:11.5px;background:var(--aui-subtle);border-radius:8px;padding:10px;max-height:180px;overflow:auto">{{ modal.result }}</div>
      </div>
      <div class="modal-f">
        <button class="btn" @click="modal.open=false">{{ t('取消') }}</button>
        <button class="btn btn-primary" @click="modalSubmit">{{ modal.ok || t('保存') }}</button>
      </div>
    </div>
  </div>

  <div class="toast" :class="{show:!!toast}">{{ toast }}</div>
</div>
`;

const app = createApp({
  template: TPL,
  data() {
    return {
      COLS,
      MONEY,
      user: null,
      health: {},
      lang: localStorage.getItem("m10_crm_lang") || "zh",
      tz: localStorage.getItem("m10_crm_tz") || "Asia/Shanghai",
      tzList: TZ_LIST,
      serverTz: 480,
      ds: { demo: false },
      nav: [],
      view: "ai",
      kw: "",
      searchResult: null,
      err: "",
      toast: "",
      counts: { leads: 0, pool: 0, customers: 0, opportunities: 0, contracts: 0, orders: 0, shipments: 0, payments: 0, follows: 0, todos: 0 },
      stageCounts: [],
      params: { recycle_days: 14, protect_days: 7, claim_quota: 20 },
      leads: { rows: [], total: 0, page: 1, size: 20 },
      lf: { status: "", source: "", owner: "", kw: "" },
      leadView: "list",
      imports: { rows: [], total: 0, page: 1, size: 20 },
      customers: { rows: [], total: 0, page: 1, size: 20 },
      cf: { status: "", industry: "", owner: "", kw: "" },
      drill: "",
      oTab: "base",
      rec: { rows: [], total: 0, page: 1, size: 20, statusCounts: [] },
      rf: { kw: "", status: "" },
      dicts: [],
      newItem: {},
      stages: [],
      newStage: "",
      paramEdit: {},
      paramMeta: {},
      users: [],
      audit: { rows: [], total: 0, page: 1 },
      settingsTabs: [{ k: "dicts", n: "数据字典" }, { k: "stages", n: "商机阶段" }, { k: "params", n: "参数" }, { k: "users", n: "成员" }, { k: "llm", n: "模型接入" }, { k: "mem", n: "AI 记忆" }, { k: "audit", n: "审计" }],
      sideMini: localStorage.getItem("m10_crm_side") !== "0",
      userMenu: false,
      contracts2: { rows: [], total: 0, page: 1, size: 20 },
      orders2: { rows: [], total: 0, page: 1, size: 20 },
      shipments2: { rows: [], total: 0, page: 1, size: 20 },
      payments2: { rows: [], total: 0, page: 1, size: 20 },
      kf: { status: "", kw: "" },
      of2: { status: "", kw: "" },
      sf: { status: "", kw: "" },
      pf2: { status: "", kw: "" },
      custOptions: [],
      oppOptions: [],
      contractOptions: [],
      cform: { open: false, row: null, busy: false, v: {} },
      askBox: { open: false, title: "", text: "", ok: this.t("确定"), danger: false, res: null },
      promptBox: { open: false, title: "", label: "", value: "", res: null },
      pool: { rows: [], total: 0, page: 1, size: 20, mine: { holding: 0, quota: 20, left: 20 }, stats: { today: 0, avgDays: 0, byReason: [] } },
      pf: { source: "", kw: "" },
      opp: { rows: [], total: 0, page: 1, size: 50, board: [] },
      of: { stage: "", kw: "", owner: "", mode: localStorage.getItem("m10_crm_oppmode") || "board", drag: null, dragTo: "" },
      productLines: ["MES", "TMS", "WMS", "QMS", "CRM SaaS", "数据中台", "AI 客服", "BI", "集成服务", "实施服务", "运维服务"],
      sel: [],
      dash: { kpi: { holding: 0, pool: 0, newLeads: 0, pipeline: 0, winRate: 0, wins: 0, loss: 0, wonAmount: 0, overdueCount: 0, overdueAmount: 0, unsignedCount: 0, todoCount: 0 }, todos: [], overdue: [], unsigned: [], funnel: [], scope: "" },
      ana: { funnel: [], series: [], ranking: [], scope: "" },
      anaMonths: 6,
      cfg: { hasKey: false, source: "未配置", keyLen: 0, base: "", model: "" },
      cfgForm: { base: "", model: "", key: "", persist: false },
      cfgTesting: false,
      cfgMsg: "",
      cfgOk: false,
      ai: { sid: null, title: "新对话", pinned: 0, msgs: [], sessions: [], input: "", stream: "", sending: false, ctx: null },
      aiStatus: { configured: false },
      mem: { rows: [], cap: 50, enabled: true },
      setTab: "dicts",
      drawer: { open: false, kind: "lead", id: null },
      d: {},
      dTab: "base",
      custTabs: [{ k: "base", n: "概览" }, { k: "contacts", n: "联系人" }, { k: "opps", n: "商机" }, { k: "contracts", n: "合同" }, { k: "timeline", n: "时间线" }],
      modal: { open: false, title: "", fields: [], val: {}, run: null, ok: this.t("保存"), result: "", note: "" },
      selftest: null,
      selfRunning: false,
      _cf: {},
      TONE,
      MONEY,
      fmtFen,
    };
  },
  computed: {
    title() {
      const label = (this.nav.find((x) => x.key === this.view) || {}).label || "M10 CRM";
      return this.t(label);
    },
    roleName() {
      return { admin: this.t("管理员"), manager: this.t("销售经理"), rep: this.t("专员") }[this.user?.role];
    },
    cfFacets() {
      return this._cf || {};
    },
    dictTotal() {
      return this.dicts.reduce((s, d) => s + d.items.length, 0);
    },
    stageLine() {
      return this.stageCounts.length ? this.stageCounts.map((s) => `${this.st(s.status)} ${s.n}`).join(" · ") : this.t("暂无");
    },
    levelCn() {
      return { low: this.t("低"), medium: this.t("中"), high: this.t("高") }[this.aiStatus.level || "medium"];
    },
    cformRegion() {
      const u = this.users.find((x) => String(x.id) === String(this.cform.v.ownerId));
      return (u && u.region) || this.cform.v.region || "";
    },
    greeting() {
      const h = new Date().getHours();
      return this.t(h < 12 ? "上午好" : h < 18 ? "下午好" : "晚上好");
    },
    today() {
      try {
        return new Intl.DateTimeFormat("sv-SE", { timeZone: this.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      } catch {
        return new Date().toISOString().slice(0, 10);
      }
    },
    pipelineAmt() {
      return (this.opp.board || []).filter((b) => b.stage !== "已赢单" && b.stage !== "已输单").reduce((s, b) => s + (b.amount || 0), 0);
    },
    isTerminal() {
      return ["已赢单", "已输单"].includes(this.d.stage) || ["已赢单", "已输单"].includes(this.d.status);
    },
    aiSuggest() {
      const q = (this.ai.input || "").trim();
      if (!q) return [];
      const defs = [
        [["线索", "线索管理"], "线索管理", "leads", "go"],
        [["公海", "公海池"], "公海池", "pool", "go"],
        [["客户", "客户管理"], "客户管理", "customers", "go"],
        [["商机", "商机管理"], "商机管理", "opportunities", "go"],
        [["合同", "合同管理"], "合同管理", "contracts", "go"],
        [["订单", "订单管理"], "订单管理", "orders", "go"],
        [["发货", "发货管理"], "发货管理", "shipments", "go"],
        [["回款", "回款管理", "收款"], "回款管理", "payments", "go"],
        [["待办", "工作台"], "工作台", "dashboard", "go"],
        [["数据分析", "报表", "统计"], "数据分析", "analytics", "go"],
        [["新建线索", "加线索"], "新建线索", "openLeadCreate", "open"],
        [["新建客户", "加客户"], "新建客户", "openCustCreate", "open"],
        [["新建商机", "加商机"], "新建商机", "openOppCreate", "open"],
        [["导入线索", "批量导入"], "导入线索", "openImport", "open"],
      ];
      const hits = [];
      const seen = new Set();
      for (const [keys, label, act, kind] of defs) {
        for (const k of keys) {
          if (q.includes(k) && !seen.has(act)) {
            hits.push({ label, act, kind });
            seen.add(act);
            break;
          }
        }
      }
      return hits.slice(0, 4);
    },
    paramGroups() {
      const groups = {};
      const known = new Set(Object.keys(this.paramMeta));
      Object.entries(this.paramMeta).forEach(([key, m]) => {
        const [label, desc, unit, group] = m;
        (groups[group] = groups[group] || []).push({ key, label, desc, unit });
      });
      Object.keys(this.params).forEach((key) => {
        if (!known.has(key)) (groups[this.t("其他")] = groups[this.t("其他")] || []).push({ key, label: key, unit: "" });
      });
      const order = ["公海规则", "商机与折扣", "定时任务", "AI 助手", "其他"];
      return order.filter((g) => groups[g]).map((g) => ({ name: g, items: groups[g] }));
    },
    aiGroups() {
      const today = this.today;
      const week = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      const g = { 今天: [], "近 7 天": [], 更早: [] };
      (this.ai.sessions || []).forEach((s) => {
        const d = this.fmtTime(s.last_at, "date");
        g[d === today ? "今天" : d >= week ? "近 7 天" : "更早"].push(s);
      });
      return Object.keys(g).map((k) => ({ k, items: g[k] }));
    },
    steps() {
      const c = this.counts;
      return [
        { no: "01", name: "线索获取", num: "+" + (c.newLeads || 0), unit: this.t("近 30 天"), go: "leads" },
        { no: "02", name: "线索池", num: c.leads, unit: this.t("条在持"), go: "leads" },
        { no: "03", name: "认领与跟进", num: c.pool, unit: this.t("条待认领"), go: "pool" },
        { no: "04", name: "线索转化", num: c.customers, unit: this.t("家") + " · " + c.contacts + " " + this.t("联系人"), go: "customers" },
        { no: "05", name: "商机推进", num: c.opportunities, unit: this.t("个") + " · " + this.stageLine, go: "opportunities" },
        { no: "06", name: "合同签订", num: c.contracts, unit: this.t("份"), go: "contracts" },
        { no: "07", name: "订单与回款", num: c.orders, unit: this.t("单") + " · " + c.payments + " " + this.t("期"), go: "payments" },
      ];
    },
  },
  methods: {
    ic,
    dictOf(key) {
      const d = this.dicts.find((x) => x.key === key);
      return d ? d.items.filter((i) => i.enabled).map((i) => i.value) : [];
    },
    async boot() {
      this.health = await api.get("/health").catch(() => ({}));
      this.serverTz = (this.health && this.health.tzOffsetMin) || 480;
      try {
        this.user = await api.get("/auth/me");
        await this.enter();
      } catch (e) {
        this.user = null;
        this.say((e && e.message) || this.t("服务连接失败，请确认 API 已启动"));
      }
    },
    async enter() {
      this.nav = (await api.get("/meta/nav")).nav;
      this.nav = this.nav.filter((m) => m.key !== "ai"); // AI 入口收敛到左上角 logo 点击
      await Promise.all([this.loadBase(), this.go("ai")]);
    },
    async loadBase() {
      this.params = await api.get("/settings/params").catch(() => this.params);
      this.paramMeta = (await api.get("/settings/params-meta").catch(() => ({}))).meta || {};
      this.paramEdit = { ...this.params };
      this.users = await api.get("/auth/users").catch(() => []);
      const dd = await api.get("/settings/dicts").catch(() => ({ dicts: [] }));
      this.dicts = dd.dicts || [];
    },
    async go(view) {
      this.view = view;
      this.err = "";
      this.drill = "";
      this.rf = { kw: "", status: "" };
      this.leadView = "list";
      this.closeDrawer();
      if (view === "home") return this.loadHome();
      if (view === "ai") return this.loadAi();
      if (view === "pool") return this.loadPool(1);
      if (view === "dashboard") return this.loadDash();
      if (view === "analytics") return this.loadAna();
      if (view === "opportunities") return this.loadOpps(1);
      if (view === "settings") return this.loadSettings();
      if (view === "contracts") return this.loadContracts(1);
      if (view === "orders") return this.loadOrders2(1);
      if (view === "shipments") return this.loadShipments(1);
      if (view === "payments") return this.loadPayments(1);
      if (view === "leads") return this.loadLeads(1);
      if (view === "customers") return this.loadCustomers(1);
      await this.loadRecords(1);
    },
    openAi() {
      this.go("ai");
      this.newChat();
    },
    /* 多语言：中文原文即 key，英文查 I18N_EN，缺失回退原文 */
    t(k) {
      if (k === null || k === undefined) return k;
      return this.lang === "en" ? (I18N_EN[String(k)] ?? String(k)) : String(k);
    },
    /* 数据值翻译（状态枚举 / 字典项） */
    st(v) {
      if (v === null || v === undefined || v === "") return v;
      return this.lang === "en" ? (STATUS_EN[String(v)] ?? String(v)) : String(v);
    },
    setLang(v) {
      this.lang = v;
      localStorage.setItem("m10_crm_lang", v);
    },
    setTz(v) {
      this.tz = v;
      localStorage.setItem("m10_crm_tz", v);
    },
    tzOffsetOf(tz) {
      try {
        const s = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
          .formatToParts(new Date()).find((p) => p.type === "timeZoneName").value;
        return s.replace("GMT", "UTC");
      } catch {
        return "";
      }
    },
    tzLabel(tz) {
      const off = this.tzOffsetOf(tz);
      return off ? tz + " · " + off : tz;
    },
    /* 库内时间字符串（服务器时区）解析：date-only 按当天中午，避免时差边界漂移 */
    parseServer(s) {
      if (!s) return null;
      const str = String(s).trim().replace(" ", "T");
      const off = this.serverTz || 480;
      const sign = off >= 0 ? "+" : "-";
      const abs = Math.abs(off);
      const suffix = sign + String(Math.floor(abs / 60)).padStart(2, "0") + ":" + String(abs % 60).padStart(2, "0");
      const d = new Date(str.length === 10 ? str + "T12:00:00" + suffix : str + (str.length === 16 ? ":00" : "") + suffix);
      return isNaN(d.getTime()) ? null : d;
    },
    /* 时间显示统一入口：mode 'date' 只显日期 / 'time' 只显时间 / 缺省 月-日 时:分 */
    fmtTime(s, mode) {
      if (!s) return "—";
      const d = this.parseServer(s);
      if (!d) return String(s);
      try {
        if (mode === "date") {
          return new Intl.DateTimeFormat("sv-SE", { timeZone: this.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
        }
        const timeStr = new Intl.DateTimeFormat("sv-SE", { timeZone: this.tz, hour: "2-digit", minute: "2-digit" }).format(d);
        if (mode === "time") return timeStr;
        const dateStr = new Intl.DateTimeFormat("sv-SE", { timeZone: this.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
        return dateStr.slice(5) + " " + timeStr;
      } catch {
        return String(s);
      }
    },
    async loadHome() {
      this.health = await api.get("/health");
      this.ds = await api.get("/meta/dataset").catch(() => ({ demo: false }));
      const mods = ["leads", "pool", "customers", "opportunities", "contracts", "orders", "shipments", "payments", "follows", "todos", "contacts"];
      const res = await Promise.all(mods.map((m) => api.get("/records/" + m, { page: 1, size: 1 }).catch(() => ({ total: 0, statusCounts: [] }))));
      const next = {};
      mods.forEach((m, i) => (next[m] = res[i].total || 0));
      this.counts = next;
      this.stageCounts = res[3].statusCounts || [];
      this.stages = await api.get("/settings/stages").catch(() => this.stages);
      this.audit = await api.get("/settings/audit", { page: 1, size: 1 }).catch(() => this.audit);
    },
    async loadLeads(page) {
      const st = this.leadView === "nurture" ? "无效" : this.lf.status;
      const d = await api.get("/leads", { page, size: 20, status: st, source: this.lf.source, owner: this.lf.owner, kw: this.lf.kw });
      this.leads = { rows: d.rows, total: d.total, page: d.page, size: d.size };
    },
    setLeadView(v) {
      this.leadView = v;
      if (v === "import") return this.loadImports(1);
      this.loadLeads(1);
    },
    async loadImports(page) {
      const d = await api.get("/records/imports", { page, size: 20 });
      this.imports = { rows: d.rows, total: d.total, page: d.page, size: d.size };
    },
    setLeadFilter(k, v) {
      this.lf[k] = v;
      this.loadLeads(1);
    },
    async loadCustomers(page) {
      const d = await api.get("/customers", { page, size: 20, status: this.cf.status, industry: this.cf.industry, kw: this.cf.kw });
      this.customers = { rows: d.rows, total: d.total, page: d.page, size: d.size };
      this._cf = d.facets;
    },
    setCustFilter(k, v) {
      this.cf[k] = v;
      this.loadCustomers(1);
    },
    async loadRecords(page) {
      this.rec = await api.get("/records/" + this.view, { page, size: 20, kw: this.rf.kw, status: this.rf.status });
    },
    async loadSettings() {
      const dd = await api.get("/settings/dicts");
      this.dicts = dd.dicts;
      this.stages = await api.get("/settings/stages");
      await this.loadAudit(1);
      await this.loadMemories();
      await this.loadCfg();
    },
    async loadAudit(page) {
      this.audit = await api.get("/settings/audit", { page, size: 20 });
    },
    /* ---------- 抽屉 ---------- */
    async openLead(id) {
      this.drawer = { open: true, kind: "lead", id };
      const d = await api.get("/leads/" + id);
      this.d = { ...d.lead, follows: d.follows, flows: d.flows, customer: d.customer };
    },
    async openCustomer(id) {
      this.drill = "customer";
      this.dTab = "base";
      const r = await api.get("/customers/" + id);
      this.d = { ...r.customer, contacts: r.contacts, opps: r.opps, contracts: r.contracts, follows: r.follows };
    },
    openOppPage(id) {
      this.view = "opportunities";
      this.drill = "opp";
      this.oTab = "base";
      this.loadOpps(1);
      this.loadOppDetail(id);
    },
    async loadOppDetail(id) {
      const r = await api.get("/opps/" + id);
      this.d = { ...r.opp, customer: r.customer, logs: r.logs, follows: r.follows, contracts: r.contracts, stages: r.stages };
    },
    closeDrawer() {
      this.drawer = { open: false, kind: "lead", id: null };
      this.d = {};
    },
    /* ---------- 表单弹层 ---------- */
    openModal(title, fields, run, okLabel, note) {
      const val = {};
      fields.forEach((f) => (val[f.k] = f.value ?? ""));
      this.modal = { open: true, title, fields, val, run, ok: okLabel || this.t("保存"), result: "", note: note || "" };
    },
    async modalSubmit() {
      try {
        const msg = await this.modal.run(this.modal.val);
        this.modal.open = false;
        this.say(msg || this.t("已保存"));
      } catch (e) {
        this.say(e.message);
      }
    },
    openLeadCreate(row) {
      const f = row || {};
      const fields = [
        { k: "name", label: this.t("客户名称"), value: f.name, span: 2 },
        { k: "contactName", label: this.t("联系人"), value: f.contact_name },
        { k: "phone", label: this.t("手机号"), value: f.phone },
        { k: "source", label: this.t("来源"), type: "select", options: this.dictOf("src"), value: f.source },
        { k: "industry", label: this.t("行业"), type: "select", options: this.dictOf("ind"), value: f.industry },
        { k: "size", label: this.t("规模"), type: "select", options: this.dictOf("size"), value: f.size },
        { k: "nextFollowDate", label: this.t("下次跟进"), type: "date", value: f.next_follow_date },
        { k: "ownerId", label: this.t("负责人"), type: "owner", value: f.owner_id || "" },
        { k: "intro", label: this.t("备注"), type: "area", value: f.intro, span: 2 },
      ];
      if (row) {
        this.openModal(this.t("编辑线索"), fields, async (v) => {
          await api.patch("/leads/" + row.id, { ...v, rowVersion: row.row_version });
          await this.openLead(row.id);
          await this.refreshLists();
        });
      } else {
        this.openModal(this.t("新建线索"), fields, async (v) => {
          await api.post("/leads", v);
          await this.refreshLists();
        });
      }
    },
    openLeadEdit(row) {
      this.openLeadCreate(row);
    },
    openFollow(objType, objId) {
      const fields = [
        { k: "way", label: this.t("方式"), type: "select", options: this.dictOf("fway"), value: "电话" },
        { k: "nextDate", label: this.t("下次跟进"), type: "date" },
        { k: "content", label: this.t("内容"), type: "area", span: 2 },
      ];
      this.openModal(this.t("记跟进"), fields, async (v) => {
        await api.post(objType === "lead" ? `/leads/${objId}/follow` : `/customers/${objId}/follow`, v);
        if (objType === "lead") await this.openLead(objId);
        else await this.openCustomer(objId);
        await this.refreshLists();
      }, "记录");
    },
    openCustCreate(row) {
      const f = row || {};
      this.cform = {
        open: true,
        row: row || null,
        busy: false,
        v: {
          name: f.name || "",
          legalName: f.legal_name || "",
          industry: f.industry || "",
          size: f.size || "",
          source: f.source || "",
          website: f.website || "",
          address: f.address || "",
          note: f.note || "",
          ownerId: f.owner_id || "",
          region: f.region || "",
          status: f.status || "培育",
        },
      };
      this.$nextTick(() => {
        const el = document.querySelector(".drawer .inp");
        if (el) el.focus();
      });
    },
    openCustEdit(row) {
      this.openCustCreate(row);
    },
    async saveCust() {
      if (!this.cform.v.name) return this.say(this.t("客户名称必填"));
      this.cform.busy = true;
      try {
        if (this.cform.row) {
          await api.patch("/customers/" + this.cform.row.id, { ...this.cform.v, rowVersion: this.cform.row.row_version });
          this.cform.open = false;
          await this.openCustomer(this.cform.row.id);
          this.say(this.t("已保存"));
        } else {
          const r = await api.post("/customers", this.cform.v);
          this.cform.open = false;
          await this.loadCustomers(1);
          this.say(this.t("已创建") + " " + r.code);
          this.openCustomer(r.id);
        }
        await this.loadHome();
      } catch (e) {
        if (e.code === 409 && !this.cform.v.allowDuplicate && this.confirmSafe(e.message)) {
          this.cform.v.allowDuplicate = true;
          this.say(e.message + " · " + this.t("再点一次保存即强制新建"));
        } else {
          this.say(e.message);
        }
      } finally {
        this.cform.busy = false;
      }
    },
    openImport() {
      this.openModal(
        this.t("导入线索"),
        [{ k: "csv", label: this.t("CSV 文本（表头含 客户名称、手机号）"), type: "area", span: 2, ph: "客户名称,联系人,手机号,来源,行业,规模" }],
        async (v) => {
          const r = await api.post("/leads/import", { content: v.csv });
          this.modal.result = `${this.t("批次")} ${r.batch} · ${this.t("成功")} ${r.ok} / ${this.t("拦截")} ${r.failed}\n` + r.detail.map((x) => `${this.t("行")} ${x.row}：${x.reason}`).join("\n");
          await this.refreshLists();
          return `${this.t("导入完成")}：${this.t("成功")} ${r.ok}，${this.t("拦截")} ${r.failed}`;
        },
        this.t("导入")
      );
    },
    async releaseLead(row) {
      if (!(await this.ask(this.t("退回公海"), this.t("退回后这条线索进入公海，其他人可以认领。"), { ok: this.t("退回") }))) return;
      await api.post(`/leads/${row.id}/release`, {});
      this.closeDrawer();
      await this.refreshLists();
      this.say(this.t("已退回公海"));
    },
    async convertLead(row) {
      if (!(await this.ask(this.t("转为客户"), this.t("将生成客户与主联系人，线索置为已转化并保留回溯。"), { ok: this.t("转化") }))) return;
      try {
        const r = await api.post(`/leads/${row.id}/convert`, {});
        this.closeDrawer();
        await this.refreshLists();
        this.openCustomer(r.customerId);
      } catch (e) {
        if (e.code === 409 && (await this.ask(this.t("同名客户已存在"), e.message + "\n\n" + this.t("仍要新建一个客户吗？"), { ok: this.t("仍要新建"), danger: true }))) {
          const r = await api.post(`/leads/${row.id}/convert`, { allowDuplicate: true });
          this.closeDrawer();
          await this.refreshLists();
          this.openCustomer(r.customerId);
        } else {
          this.say(e.message);
        }
      }
    },
    openContact() {
      this.openModal(
        this.t("新增联系人") + " · " + (this.d.name || ""),
        [
          { k: "name", label: this.t("姓名") },
          { k: "title", label: this.t("职务") },
          { k: "phone", label: this.t("手机") },
          { k: "email", label: this.t("邮箱") },
          { k: "isPrimary", label: this.t("设为主联系人"), type: "check", ph: this.t("设主后其余联系人自动让位"), span: 2 },
        ],
        async (v) => {
          await api.post(`/customers/${this.d.id}/contacts`, v);
          await this.openCustomer(this.d.id);
          return this.t("已新增");
        },
        this.t("新增")
      );
    },
    async delContact(p) {
      if (!(await this.ask(this.t("删除联系人"), `${this.t("确定删除")}「${p.name}」？${this.t("不可撤销")}`, { ok: this.t("删除"), danger: true }))) return;
      await api.del("/contacts/" + p.id);
      await this.openCustomer(this.d.id);
    },
    async addItem(key) {
      const v = (this.newItem[key] || "").trim();
      if (!v) return;
      try {
        await api.post(`/settings/dicts/${key}/items`, { value: v });
        this.newItem[key] = "";
        await this.loadBase();
        if (this.view === "settings") await this.loadSettings();
      } catch (e) {
        this.say(e.message);
      }
    },
    async toggleItem(it) {
      try {
        await api.patch(`/settings/dict-items/${it.id}`, { enabled: !it.enabled });
        await this.loadBase();
        await this.loadSettings();
      } catch (e) {
        this.say(e.message);
      }
    },
    async delItem(it) {
      if (!(await this.ask(this.t("删除字典选项"), `${this.t("确定删除")}「${it.value}」？`, { ok: this.t("删除"), danger: true }))) return;
      try {
        await api.del(`/settings/dict-items/${it.id}`);
        await this.loadBase();
        await this.loadSettings();
      } catch (e) {
        this.say(e.message);
      }
    },
    async addStage() {
      if (!this.newStage) return;
      try {
        await api.post("/settings/stages", { name: this.newStage });
        this.newStage = "";
        await this.loadHome();
        await this.loadSettings();
      } catch (e) {
        this.say(e.message);
      }
    },
    async renameStage(s) {
      const name = await this.input(this.t("重命名阶段"), this.t("新的阶段名（历史商机同步改名）"), s.name);
      if (!name || name === s.name) return;
      try {
        await api.patch(`/settings/stages/${s.id}`, { name });
        await this.loadSettings();
        await this.loadHome();
      } catch (e) {
        this.say(e.message);
      }
    },
    async delStage(s) {
      if (!(await this.ask(this.t("删除阶段"), `${this.t("确定删除")}「${s.name}」？${this.t("有商机的阶段不可删除")}`, { ok: this.t("删除"), danger: true }))) return;
      try {
        await api.del(`/settings/stages/${s.id}`);
        await this.loadSettings();
      } catch (e) {
        this.say(e.message);
      }
    },
    async saveParams() {
      try {
        const changed = await api.put("/settings/params", this.paramEdit);
        await this.loadBase();
        this.say(Object.keys(changed || {}).length ? this.t("已保存") : this.t("无变更"));
      } catch (e) {
        this.say(e.message);
      }
    },
    async toggleUser(u) {
      try {
        await api.patch(`/settings/users/${u.id}`, { active: !u.active });
        await this.loadSettings();
      } catch (e) {
        this.say(e.message);
      }
    },
    async renameUser(u) {
      const name = await this.input(this.t("修改显示名"), this.t("姓名（左下角与业务记录里显示）"), u.name);
      if (!name || name === u.name) return;
      try {
        await api.patch(`/settings/users/${u.id}`, { name });
        if (this.user && String(this.user.id) === String(u.id)) this.user = { ...this.user, name };
        await this.loadSettings();
        this.say(this.t("显示名已更新"));
      } catch (e) {
        this.say(e.message);
      }
    },
    async renameSelf() {
      if (this.user) await this.renameUser(this.user);
    },
    async doSearch() {
      if (!this.kw) return;
      try {
        const r = await api.get("/search", { kw: this.kw });
        const first = r.leads[0] || r.customers[0];
        if (!first) return this.say(this.t("无匹配"));
        if (r.leads[0]) {
          await this.go("leads");
          this.lf.kw = this.kw;
          await this.loadLeads(1);
        } else {
          await this.go("customers");
          this.cf.kw = this.kw;
          await this.loadCustomers(1);
        }
      } catch (e) {
        this.say(e.message);
      }
    },
    async runSelftest() {
      if (this.selfRunning) return;
      this.selfRunning = true;
      try {
        this.selftest = await api.get("/settings/selftest", { threads: 20 });
        const bad = this.selftest.checks.filter((c) => !c.pass);
        this.say(bad.length ? `${bad.length} ${this.t("项未通过")}` : this.t("自检全部通过"));
      } catch (e) {
        this.say(e.message);
      } finally {
        this.selfRunning = false;
      }
    },
    navIcon(k) {
      const paths = {
        ai: P.ai || P.plus,
        home: '<path d="M4 11l8-6.5 8 6.5"/><path d="M6 10v9h12v-9"/>',
        dashboard: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2"/>',
        customers: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-4.8 5.5-4.8S14 15.8 14.6 19"/><path d="M17 8.5h4M19 6.5v4"/>',
        pool: '<path d="M3 11c3-3.6 6 3.6 9 0s6-3.6 9 0"/><path d="M3 16.5c3-3.6 6 3.6 9 0s6-3.6 9 0"/>',
        leads: '<path d="M4 6h16M4 12h11M4 18h7"/>',
        opportunities: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M8 15V9M12 15v-3M16 15v-6"/>',
        contracts: '<path d="M6 3.5h9l3.5 3.5v13.5H6z"/><path d="M9 10h6M9 14h6"/>',
        orders: '<rect x="3.5" y="6" width="17" height="12.5" rx="2"/><path d="M7 10h10M7 14h6"/>',
        shipments: '<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.5"/><circle cx="17" cy="18" r="1.5"/>',
        payments: '<circle cx="12" cy="12" r="8"/><path d="M9 12h6M12 9v6"/>',
        analytics: '<path d="M4 19.5V4.5"/><path d="M4 19.5h16"/><path d="M7.5 15l3.5-4 3 2.5 4.5-6"/>',
        settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
      };
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths[k] || '<rect x="4" y="4" width="16" height="16" rx="4"/>'}</svg>`;
    },
    toggleSide() {
      this.sideMini = !this.sideMini;
      localStorage.setItem("m10_crm_side", this.sideMini ? "1" : "0");
    },
    wan(fen) {
      const en = localStorage.getItem("m10_crm_lang") === "en";
      return fen === null || fen === undefined ? "—" : en ? (fen / 1e8).toFixed(1) + "M" : (fen / 100 / 10000).toFixed(1) + " 万";
    },
    barPct(v, rows, key) {
      const vals = (rows || []).map((r) => (key ? r[key] : r.n) || 0);
      const max = Math.max(...vals, 1);
      return Math.round(((v || 0) / max) * 100);
    },
    async loadPool(page) {
      const d = await api.get("/pool", { page, size: 20, source: this.pf.source, kw: this.pf.kw });
      this.pool = { rows: d.rows, total: d.total, page: d.page, size: d.size, mine: d.mine, stats: d.stats || { today: 0, avgDays: 0, byReason: [] } };
      this.sel = [];
    },
    toggle(id) {
      this.sel = this.sel.includes(id) ? this.sel.filter((x) => x !== id) : [...this.sel, id];
    },
    toggleAll() {
      this.sel = this.sel.length === this.pool.rows.length ? [] : this.pool.rows.map((r) => r.id);
    },
    async claim() {
      try {
        const r = await api.post("/pool/claim", { ids: this.sel });
        this.say(`${this.t("已认领")} ${r.claimed} ${this.t("条")}，${this.t("我的在持")} ${r.holding}/${r.quota}`);
        await this.loadPool(1);
      } catch (e) {
        this.say(e.message);
      }
    },
    openAssign() {
      this.openModal(
        this.t("分配给"),
        [{ k: "ownerId", label: this.t("接收人"), type: "owner", span: 2 }],
        async (v) => {
          const r = await api.post("/pool/assign", { ids: this.sel, ownerId: v.ownerId });
          await this.loadPool(1);
          return `${this.t("已分配")} ${r.assigned} ${this.t("条")}`;
        },
        this.t("分配")
      );
    },
    async recycle() {
      if (!(await this.ask(this.t("回收扫描"), `${this.t("将按「超期")} ${this.params.recycle_days} ${this.t("天未跟进」扫描在持线索并掉入公海，保护期内的自动豁免。")}`, { ok: this.t("开始扫描") }))) return;
      try {
        const r = await api.post("/pool/recycle", {});
        this.say(`${this.t("命中")} ${r.hit} ${this.t("条，已掉入公海")}`);
        await this.loadPool(1);
      } catch (e) {
        this.say(e.message);
      }
    },
    async loadDash() {
      this.dash = await api.get("/dashboard");
    },
    async loadAna() {
      this.ana = await api.get("/analytics", { months: this.anaMonths });
    },
    setMonths(n) {
      this.anaMonths = n;
      this.loadAna();
    },
    ask(title, text, opts) {
      const o = opts || {};
      this.askBox = { open: true, title, text, ok: o.ok || this.t("确定"), danger: !!o.danger, res: null };
      return new Promise((resolve) => (this.askBox.res = resolve));
    },
    answer(v) {
      const r = this.askBox.res;
      this.askBox.open = false;
      this.askBox.res = null;
      if (r) r(v);
    },
    input(title, label, value) {
      this.promptBox = { open: true, title, label, value: value || "", res: null };
      this.$nextTick(() => this.$refs.pinp && this.$refs.pinp.focus());
      return new Promise((resolve) => (this.promptBox.res = resolve));
    },
    reply(v) {
      const r = this.promptBox.res;
      this.promptBox.open = false;
      this.promptBox.res = null;
      if (r) r(v === null || v === "" ? null : v);
    },
    onPick(st) {
      this.aiStatus = st;
    },
    async loadCfg() {
      this.cfg = await api.get("/ai/config").catch(() => this.cfg);
      this.cfgForm.base = this.cfg.base;
      this.cfgForm.model = this.cfg.model;
      this.cfgForm.key = "";
    },
    async saveCfg() {
      try {
        const r = await api.post("/ai/config", this.cfgForm);
        this.cfgForm.key = "";
        await this.loadCfg();
        this.aiStatus = await api.get("/ai/status").catch(() => this.aiStatus);
        this.say(r.persisted ? this.t("已保存并写入环境变量") : this.t("已保存（仅当前进程）"));
      } catch (e) {
        this.say(e.message);
      }
    },
    async testCfg() {
      this.cfgTesting = true;
      this.cfgMsg = "";
      try {
        const r = await api.post("/ai/ping", {});
        this.cfgOk = !!r.ok;
        this.cfgMsg = r.ok ? `${this.t("连通")} · HTTP ${r.status} · ${r.ms} ms` : `${this.t("失败")} · ${r.error || "HTTP " + r.status} · ${r.ms} ms`;
      } catch (e) {
        this.cfgOk = false;
        this.cfgMsg = e.message;
      } finally {
        this.cfgTesting = false;
      }
    },
    async loadOpps(page) {
      const board = this.of.mode === "board";
      if (board && !(this.stages || []).length) this.stages = await api.get("/settings/stages").catch(() => this.stages);
      const d = await api.get("/opps", {
        page: board ? 1 : page,
        size: board ? 300 : 50,
        stage: board ? "" : this.of.stage,
        kw: this.of.kw,
        owner: this.of.owner,
      });
      this.opp = { rows: d.rows, total: d.total, page: d.page, size: d.size, board: d.board };
    },
    setOppMode(m) {
      this.of.mode = m;
      this.of.stage = "";
      localStorage.setItem("m10_crm_oppmode", m);
      this.loadOpps(1);
    },
    boardCards(stage) {
      return this.opp.rows.filter((r) => r.stage === stage);
    },
    stageMeta(name) {
      return (this.stages || []).find((s) => s.name === name);
    },
    stageColor(name) {
      const s = this.stageMeta(name);
      return (s && s.color) || "var(--aui-info)";
    },
    stageTerminal(name) {
      const s = this.stageMeta(name);
      return s ? !!s.terminal : ["已赢单", "已输单"].includes(name);
    },
    boardDiff() {
      let d = 0;
      for (const b of this.opp.board) d += Math.abs(this.boardCards(b.stage).reduce((s, r) => s + (r.amount_fen || 0), 0) - (b.amount || 0));
      return d;
    },
    onDragStart(r) {
      this.of.drag = r;
    },
    async onDrop(to) {
      const r = this.of.drag;
      this.of.drag = null;
      this.of.dragTo = "";
      if (!r || r.stage === to) return;
      if (this.stageTerminal(r.stage)) {
        this.say(this.t("终态商机不可再拖动"));
        return;
      }
      const names = this.opp.board.map((b) => b.stage);
      if (this.stageTerminal(to) && to.indexOf("输") >= 0) return this.openLoss(r);
      if (Math.abs(names.indexOf(to) - names.indexOf(r.stage)) !== 1) {
        this.say(this.t("只允许推进到相邻阶段或退回上一阶段"));
        return;
      }
      if (to.indexOf("赢") >= 0) return this.openWin(r);
      if (to.indexOf("输") >= 0) return this.openLoss(r);
      if (to === "方案报价") return this.openAdvance(r, to);
      await this.moveStage(r, to);
    },
    async moveStage(r, to) {
      try {
        const d = await api.post(`/opps/${r.id}/stage`, { to });
        this.say(`${this.t("已推进至")}「${d.stage}」` + (d.overAuthority ? " · " + this.t("折扣超权限已留痕") : ""));
      } catch (e) {
        this.say(e.message);
      }
      await this.refreshOpp(r);
    },
    async refreshOpp(d) {
      await this.loadOpps(this.opp.page);
      if (this.drill === "opp" && this.d && this.d.id === d.id) await this.loadOppDetail(d.id);
    },
    openOpp(id) {
      this.drill = "opp";
      this.oTab = "base";
      this.loadOppDetail(id);
    },
    openOppCreate(row, cust) {
      if (!this.customers.rows.length) this.loadCustomers(1);
      const cid = row ? row.customer_id : cust ? cust.id : "";
      this.openModal(
        cust ? this.t("新建商机") + " · " + cust.name : this.t("新建商机"),
        [
          { k: "name", label: this.t("商机名称"), value: row ? row.name : cust ? cust.name + " · " + this.t("新项目") : "", span: 2 },
          { k: "customerId", label: this.t("所属客户"), type: "customer", value: cid, span: 2 },
          { k: "amountWan", label: this.t("金额（万）"), type: "number" },
          { k: "expectCloseDate", label: this.t("预计成交"), type: "date" },
          { k: "productLine", label: this.t("产品线"), type: "product", span: 2 },
        ],
        async (v) => {
          const r = await api.post("/opps", v);
          await this.loadOpps(1);
          return this.t("已创建") + " " + r.code;
        },
        this.t("创建")
      );
    },
    openOppFollow() {
      this.openModal(
        this.t("记跟进"),
        [
          { k: "way", label: this.t("方式"), type: "select", options: this.dictOf("fway"), value: "电话" },
          { k: "nextDate", label: this.t("下次跟进"), type: "date" },
          { k: "content", label: this.t("内容"), type: "area", span: 2 },
        ],
        async (v) => {
          await api.post(`/opps/${this.d.id}/follow`, v);
          await this.openOpp(this.d.id);
          await this.loadOpps(this.opp.page);
        },
        this.t("记录")
      );
    },
    openAdvance(row, to) {
      const d = row || this.d;
      const names = (d.stages && d.stages.length ? d.stages : this.opp.board.map((b) => b.stage)) || [];
      const i = names.indexOf(d.stage);
      const opts = to ? [to] : [names[i - 1], names[i + 1]].filter(Boolean);
      const fields = [
        { k: "to", label: this.t("推进至相邻阶段"), type: "chips", options: opts, value: opts[opts.length - 1] },
        { k: "amountWan", label: this.t("金额（万）"), type: "number", value: Math.round((d.amount_fen || 0) / 1000000) },
        { k: "discountPct", label: this.t("报价折扣 %（进入方案报价必填）"), type: "number" },
        { k: "nextFollowDate", label: this.t("下次跟进"), type: "date" },
        { k: "note", label: this.t("推进说明"), type: "area", span: 2, ph: this.t("写入阶段流水") },
      ];
      this.openModal(
        this.t("推进阶段") + " · " + d.name,
        fields,
        async (v) => {
          const r = await api.post(`/opps/${d.id}/stage`, v);
          await this.refreshOpp(d);
          return `${this.t("已推进至")}「${r.stage}」` + (r.overAuthority ? " · " + this.t("折扣超权限已留痕") : "");
        },
        this.t("确认推进")
      );
    },
    openWin(row) {
      const d = row || this.d;
      this.openModal(
        this.t("录入成交") + " · " + d.name,
        [{ k: "amountWan", label: this.t("成交金额（万）"), type: "number", value: Math.round((d.amount_fen || 0) / 1000000), span: 2 }],
        async (v) => {
          await api.post(`/opps/${d.id}/win`, v);
          await this.refreshOpp(d);
          return this.t("已记赢单");
        },
        this.t("确认成交")
      );
    },
    openLoss(row) {
      const d = row || this.d;
      this.openModal(
        this.t("标记输单") + " · " + d.name,
        [
          { k: "reason", label: this.t("输单归因"), type: "chips", options: ["价格", "产品", "交期", "竞对", "其他"], span: 2 },
          { k: "reclaimLead", label: this.t("线索处理"), type: "check", ph: this.t("原线索退回公海，让其他人接着跟"), span: 2 },
        ],
        async (v) => {
          const r = await api.post(`/opps/${d.id}/loss`, v);
          await this.refreshOpp(d);
          return r.msg || this.t("已标记输单");
        },
        this.t("确认输单")
      );
    },
    confirmSafe(msg) {
      return String(msg || "").startsWith("疑似重复");
    },
    relTime(ts) {
      if (!ts) return "";
      const d = this.fmtTime(ts, "date");
      if (d === "—") return "";
      if (d === this.today) return this.fmtTime(ts, "time");
      const diff = Math.round((Date.parse(this.today) - Date.parse(d)) / 864e5);
      return diff === 1 ? this.t("昨天") : diff < 7 ? diff + " " + this.t("天前") : d.slice(5);
    },
    async loadAi() {
      this.aiStatus = await api.get("/ai/status").catch(() => ({ configured: false }));
      this.ai.sessions = await api.get("/ai/sessions", { limit: 50 }).catch(() => []);
    },
    newChat() {
      this.ai.sid = null;
      this.ai.title = this.t("新对话");
      this.ai.pinned = 0;
      this.ai.msgs = [];
      this.ai.ctx = null;
      this.ai.stream = "";
      this.$nextTick(() => {
        const el = this.$refs.tin;
        if (el) el.focus();
      });
    },
    runAiAction(act) {
      const table = {
        openLeadCreate: () => this.openLeadCreate(),
        openCustCreate: () => this.openCustCreate(),
        openOppCreate: () => this.openOppCreate(),
        openImport: () => this.openImport(),
        go_pool: () => this.go("pool"),
        go_dashboard: () => this.go("dashboard"),
        go_analytics: () => this.go("analytics"),
      };
      (table[act] || (() => {}))();
    },
    grow(e) {
      const el = e.target;
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight + 2, 280) + "px";
    },
    async openChat(sid) {
      this.ai.sid = sid;
      this.ai.stream = "";
      const s = this.ai.sessions.find((x) => x.id === sid) || {};
      this.ai.title = s.title;
      this.ai.pinned = !!s.pinned;
      this.ai.msgs = await api.get(`/ai/sessions/${sid}/messages`).catch(() => []);
      this.ai.ctx = await api.get("/ai/context", { sid }).catch(() => null);
      this.scrollBottom();
    },
    scrollBottom() {
      this.$nextTick(() => {
        const el = this.$refs.stream;
        if (el) el.scrollTop = el.scrollHeight;
      });
    },
    runAiGo(s) {
      if (s.kind === "go") this.go(s.act);
      else if (typeof this[s.act] === "function") this[s.act]();
    },
    async sendChat() {
      const text = (this.ai.input || "").trim();
      if (!text || this.ai.sending) return;
      this.ai.sending = true;
      this.ai.input = "";
      this.$nextTick(() => {
        const el = this.$refs.tin;
        if (el) el.style.height = "";
      });
      this.ai.stream = "";
      this.ai.msgs.push({ id: "tmp" + Date.now(), role: "user", content: text });
      this.scrollBottom();
      try {
        const res = await fetch((globalThis.__M10_CRM_API_BASE__ ?? "api") + "/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ sessionId: this.ai.sid, content: text }),
        });
        if (!res.ok && !res.body) throw new Error("HTTP " + res.status);
        const rd = res.body.getReader();
        const dec = new TextDecoder();
        let acc = "";
        for (;;) {
          const { value, done } = await rd.read();
          if (done) break;
          acc += dec.decode(value, { stream: true });
          const parts = acc.split("\n\n");
          acc = parts.pop();
          for (const p of parts) {
            for (const line of p.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              let d;
              try {
                d = JSON.parse(line.slice(6));
              } catch {
                continue;
              }
              if (d.event === "meta") {
                this.ai.sid = d.sessionId;
                this.ai.ctx = d.context;
              } else if (d.event === "delta") {
                this.ai.stream += d.text;
                this.scrollBottom();
              } else if (d.event === "done") {
                this.ai.msgs.push({ id: d.messageId, role: "assistant", content: this.ai.stream, memories_used: (d.context && d.context.memories) || 0, memorized: 0, actions: d.actions || [] });
                if (d.title) this.ai.title = d.title;
                this.ai.ctx = d.context;
              } else if (d.event === "error") {
                this.say(d.text);
              }
            }
          }
        }
      } catch (e) {
        this.say(this.t("应答失败") + ": " + e.message);
      } finally {
        this.ai.stream = "";
        this.ai.sending = false;
        await this.loadAi();
        this.scrollBottom();
      }
    },
    async renameChat() {
      const t = await this.input(this.t("重命名会话"), this.t("会话标题"), this.ai.title);
      if (!t) return;
      await api.patch("/ai/sessions/" + this.ai.sid, { title: t });
      this.ai.title = t;
      await this.loadAi();
    },
    async pinChat() {
      await api.patch("/ai/sessions/" + this.ai.sid, { pinned: !this.ai.pinned });
      this.ai.pinned = !this.ai.pinned;
      await this.loadAi();
    },
    async delChat() {
      if (!(await this.ask(this.t("删除会话"), this.t("该会话的全部消息与摘要将一并删除。"), { ok: this.t("删除"), danger: true }))) return;
      await api.del("/ai/sessions/" + this.ai.sid);
      this.newChat();
      await this.loadAi();
    },
    async forgetMsg(m) {
      await api.post("/ai/forget", { messageId: m.id });
      m.memorized = 2;
      this.say(this.t("已撤回该轮记忆"));
    },
    async loadMemories() {
      const r = await api.get("/ai/memories").catch(() => ({ rows: [], cap: 50, enabled: true }));
      this.mem = { rows: r.rows || [], cap: r.cap, enabled: r.enabled };
    },
    async delMemory(m) {
      await api.del("/ai/memories/" + m.id);
      await this.loadMemories();
    },
    async clearMemories() {
      if (!this.mem.rows.length) return this.say(this.t("当前没有记忆"));
      if (!(await this.ask(this.t("清空 AI 记忆"), `${this.t("将删除你的全部")} ${this.mem.rows.length} ${this.t("条记忆，此操作不可撤销。")}`, { ok: this.t("清空"), danger: true }))) return;
      await api.del("/ai/memories");
      await this.loadMemories();
      this.say(this.t("已清空"));
    },
    async toggleMemParam() {
      await api.put("/settings/params", { ai_memory_enabled: this.mem.enabled ? "0" : "1" });
      await this.loadMemories();
      this.say(this.mem.enabled ? this.t("自动记忆已关闭") : this.t("自动记忆已开启"));
    },
    async refreshLists() {
      if (this.view === "leads") await this.loadLeads(this.leads.page);
      else if (this.view === "customers") await this.loadCustomers(this.customers.page);
      await this.loadHome();
    },
    cell(row, key) {
      const v = row[key];
      if (MONEY.has(key)) return fmtFen(v);
      if (TIME_KEYS.has(key)) return this.fmtTime(v, key === "sign_date" || key === "pool_in_at" ? "date" : undefined);
      if (key === "owner_id") return (this.users.find((u) => u.id === v) || {}).name || (v ? "#" + v : "—");
      if (typeof v === "string" && STATUS_EN[v]) return this.st(v);
      if (v === null || v === undefined || v === "") return "—";
      if (typeof v === "string" && v.length > 46) return v.slice(0, 46) + "…";
      return v;
    },
    /* ---------- P2 合同 / 订单 / 发货 / 回款 ---------- */
    ownerName(id) {
      return (this.users.find((u) => u.id === id) || {}).name || "—";
    },
    async loadContracts(page = 1) {
      this.contracts2 = await api.get("/p2/contracts", { page, size: 20, kw: this.kf.kw, status: this.kf.status });
    },
    async loadOrders2(page = 1) {
      this.orders2 = await api.get("/p2/orders", { page, size: 20, kw: this.of2.kw, status: this.of2.status });
    },
    async loadShipments(page = 1) {
      this.shipments2 = await api.get("/p2/shipments", { page, size: 20, kw: this.sf.kw, status: this.sf.status });
    },
    async loadPayments(page = 1) {
      this.payments2 = await api.get("/p2/payments", { page, size: 20, kw: this.pf2.kw, status: this.pf2.status });
    },
    async loadCustOptions() {
      if (this.custOptions.length) return;
      const r = await api.get("/customers", { page: 1, size: 200 }).catch(() => ({ rows: [] }));
      this.custOptions = (r.rows || []).map((x) => ({ v: x.id, l: x.name }));
    },
    async loadOppOptions() {
      const r = await api.get("/records/opportunities", { page: 1, size: 200, stage: "已赢单" }).catch(() => ({ rows: [] }));
      this.oppOptions = [{ v: "", l: this.t("不关联") }].concat(
        (r.rows || []).map((x) => ({ v: x.id, l: x.name + " · " + fmtFen(x.amount_fen) })),
      );
    },
    async loadContractOptions() {
      const r = await api.get("/p2/contracts", { page: 1, size: 200 }).catch(() => ({ rows: [] }));
      this.contractOptions = (r.rows || []).map((x) => ({ v: x.id, l: x.code + " · " + x.project_name }));
    },
    shiftDate(d, days) {
      const dt = new Date((d || this.today) + "T12:00:00");
      dt.setDate(dt.getDate() + days);
      return dt.toISOString().slice(0, 10);
    },
    async openContractCreate() {
      await this.loadCustOptions();
      await this.loadOppOptions();
      this.openModal(this.t("新建合同"), [
        { k: "customerId", label: this.t("客户"), type: "selectx", options: this.custOptions, span: 2 },
        { k: "opportunityId", label: this.t("商机") + "（" + this.t("已赢单") + "）", type: "selectx", options: this.oppOptions, span: 2 },
        { k: "projectName", label: this.t("项目"), span: 2 },
        { k: "amount", label: this.t("金额") + "（元）", type: "number", span: 2 },
        { k: "signDate", label: this.t("签约日"), type: "date", value: this.today },
        { k: "deadline", label: this.t("交付截止"), type: "date" },
      ], async (v) => {
        await api.post("/p2/contracts", v);
        await this.loadContracts(1);
        return this.t("已保存");
      });
    },
    openContractEdit(row) {
      this.loadCustOptions();
      this.openModal(this.t("编辑合同"), [
        { k: "customerId", label: this.t("客户"), type: "selectx", options: this.custOptions, value: row.customer_id, span: 2 },
        { k: "projectName", label: this.t("项目"), value: row.project_name, span: 2 },
        { k: "amount", label: this.t("金额") + "（元）", type: "number", value: row.amount_fen / 100 },
        { k: "signDate", label: this.t("签约日"), type: "date", value: row.sign_date },
        { k: "deadline", label: this.t("交付截止"), type: "date", value: row.deadline },
      ], async (v) => {
        await api.patch("/p2/contracts/" + row.id, v);
        await this.loadContracts(this.contracts2.page);
        return this.t("已保存");
      });
    },
    async advanceContract(row) {
      const target = row.status === "待签署" ? "履行中" : "已回清";
      try {
        await api.patch("/p2/contracts/" + row.id, { status: target });
        await this.loadContracts(this.contracts2.page);
      } catch (e) {
        this.say(e.message);
      }
    },
    async delContract(row) {
      if (!(await this.ask(this.t("删除"), row.project_name, { ok: this.t("删除"), danger: true }))) return;
      try {
        await api.del("/p2/contracts/" + row.id);
        await this.loadContracts(this.contracts2.page);
      } catch (e) {
        this.say(e.message);
      }
    },
    genPlans(row) {
      const d0 = row.sign_date || this.today;
      this.openModal(this.t("分期") + " · " + row.project_name, [
        { k: "a1", label: this.t("预付款金额"), type: "number" },
        { k: "d1", label: this.t("预付款日期"), type: "date", value: this.shiftDate(d0, 10) },
        { k: "a2", label: this.t("到货款金额"), type: "number" },
        { k: "d2", label: this.t("到货款日期"), type: "date", value: this.shiftDate(d0, 40) },
        { k: "a3", label: this.t("验收款金额"), type: "number" },
        { k: "d3", label: this.t("验收款日期"), type: "date", value: this.shiftDate(d0, 75) },
      ], async (v) => {
        const plans = [
          { periodName: "预付款", amount: v.a1, dueDate: v.d1 },
          { periodName: "到货款", amount: v.a2, dueDate: v.d2 },
          { periodName: "验收款", amount: v.a3, dueDate: v.d3 },
        ].filter((p) => p.amount);
        await api.post("/p2/contracts/" + row.id + "/plans", { plans });
        await this.loadContracts(this.contracts2.page);
        return this.t("已保存");
      });
    },
    async openOrderPush(row) {
      await this.loadCustOptions();
      await this.loadContractOptions();
      let note = "";
      const cid = row ? row.id : "";
      if (row) {
        const r = await api.get("/p2/contracts/" + row.id + "/pushable");
        note = this.t("可下推余额") + "：" + fmtFen(r.pushableFen);
      }
      const pl = this.productLines.map((x) => ({ v: x, l: x }));
      this.openModal(this.t("下推订单"), [
        { k: "contractId", label: this.t("合同"), type: "selectx", options: this.contractOptions, value: cid || "", span: 2 },
        { k: "p1", label: this.t("产品 1"), type: "selectx", options: pl },
        { k: "q1", label: this.t("数量 1"), type: "number" },
        { k: "pr1", label: this.t("单价") + "（元）", type: "number" },
        { k: "p2", label: this.t("产品 2"), type: "selectx", options: pl },
        { k: "q2", label: this.t("数量 2"), type: "number" },
        { k: "pr2", label: this.t("单价") + "（元）", type: "number" },
        { k: "p3", label: this.t("产品 3"), type: "selectx", options: pl },
        { k: "q3", label: this.t("数量 3"), type: "number" },
        { k: "pr3", label: this.t("单价") + "（元）", type: "number" },
      ], async (v) => {
        const lines = [1, 2, 3].map((i) => ({ product: v["p" + i], qty: v["q" + i], price: v["pr" + i] }));
        await api.post("/p2/orders", { contractId: v.contractId, lines });
        await this.loadOrders2(1);
        return this.t("已保存");
      }, this.t("保存"), note);
    },
    async openShip(order) {
      let remain = "";
      let options = [];
      let oid = "";
      if (order) {
        oid = order.id;
        remain = order.orderedQty - order.shippedQty;
        options = [{ v: order.id, l: order.code + " · " + order.project_name }];
      } else {
        const r = await api.get("/p2/orders", { page: 1, size: 200 }).catch(() => ({ rows: [] }));
        options = (r.rows || []).filter((x) => x.shippedQty < x.orderedQty)
          .map((x) => ({ v: x.id, l: x.code + " · " + x.project_name + " · " + (x.orderedQty - x.shippedQty) }));
        if (!options.length) {
          this.say(this.t("暂无记录"));
          return;
        }
      }
      this.openModal(this.t("发货"), [
        { k: "orderId", label: this.t("订单"), type: "selectx", options, value: oid, span: 2 },
        { k: "qty", label: this.t("发货数量"), type: "number", value: remain },
        { k: "logistics", label: this.t("物流方式"), type: "selectx", options: this.dictOf("logi").map((x) => ({ v: x, l: this.st(x) })) },
        { k: "trackingNo", label: this.t("单号") },
      ], async (v) => {
        await api.post("/p2/orders/" + v.orderId + "/ship", { qty: v.qty, logistics: v.logistics, trackingNo: v.trackingNo });
        await this.loadShipments(1);
        return this.t("已保存");
      });
    },
    async signShipment(s) {
      if (!(await this.ask(this.t("签收"), s.code, { ok: this.t("签收") }))) return;
      try {
        await api.post("/p2/shipments/" + s.id + "/sign");
        await this.loadShipments(this.shipments2.page);
      } catch (e) {
        this.say(e.message);
      }
    },
    openWriteoff(p) {
      this.openModal(this.t("核销") + " · " + p.code, [
        { k: "amount", label: this.t("核销金额") + "（元）", type: "number", value: p.remainFen / 100 },
        { k: "paidDate", label: this.t("核销日期"), type: "date", value: this.today },
        { k: "method", label: this.t("方式"), type: "selectx", options: this.dictOf("payw").map((x) => ({ v: x, l: this.st(x) })) },
      ], async (v) => {
        await api.post("/p2/plans/" + p.id + "/writeoff", v);
        await this.loadPayments(this.payments2.page);
        return this.t("已保存");
      });
    },
    async openPlanAdd() {
      await this.loadContractOptions();
      this.openModal(this.t("新增收款"), [
        { k: "contractId", label: this.t("合同"), type: "selectx", options: this.contractOptions, span: 2 },
        { k: "periodName", label: this.t("期名"), ph: this.t("如：预付款") },
        { k: "amount", label: this.t("金额") + "（元）", type: "number" },
        { k: "dueDate", label: this.t("到期日"), type: "date", value: this.shiftDate(this.today, 30) },
      ], async (v) => {
        await api.post("/p2/plans", v);
        await this.loadPayments(this.payments2.page);
        return this.t("已保存");
      });
    },
    say(msg) {
      this.toast = msg;
      setTimeout(() => (this.toast = ""), 2600);
    },
  },
  mounted() {
    this.boot();
    document.addEventListener("click", () => {
      this.userMenu = false;
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (this.askBox.open) this.answer(false);
      else if (this.promptBox.open) this.reply(null);
      else if (this.modal.open) this.modal.open = false;
      else if (this.drawer.open) this.closeDrawer();
      else if (this.drill) this.drill = "";
    });
  },
});

app.component("pager", {
  props: ["total", "page", "size"],
  emits: ["to"],
  methods: { t(k) { const en = localStorage.getItem("m10_crm_lang") === "en"; return en ? (I18N_EN[String(k)] ?? String(k)) : String(k); } },
  template: `<div class="pager" style="width:100%;justify-content:flex-end">
    <span>{{ total }} {{ t("条") }}</span>
    <button class="icon-btn" :disabled="page<=1" @click="$emit('to', page-1)">‹</button>
    <span>{{ page }} / {{ Math.max(1, Math.ceil(total/size)) }}</span>
    <button class="icon-btn" :disabled="page>=Math.ceil(total/size)" @click="$emit('to', page+1)">›</button>
  </div>`,
});

app.component("model-picker", {
  emits: ["manage"],
  template: `
<div style="position:relative">
  <button class="trigger" @click.stop="toggle">
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>
    <b>{{ label }}</b><span class="lv">{{ levelCn }}</span>
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" :style="'transform:rotate(' + (open ? 180 : 0) + 'deg);transition:transform .16s'"><path d="M6 9l6 6 6-6"/></svg>
  </button>
  <div class="mpick" v-if="open" @click.stop>
    <div class="tabs">
      <button :class="{on:tab==='def'}" @click="tab='def'">{{ t('默认') }}</button>
      <button :class="{on:tab==='cus'}" @click="startCustom">{{ t('自定义') }}</button>
    </div>
    <template v-if="tab==='def'">
      <div class="mlist">
        <div v-for="m in presets" :key="m.name" class="mrow" :class="{on:isModel(m)}" @click="apply(m)">
          <span class="mi" v-html="m.icon"></span>
          <span class="mn"><b>{{ m.name }}</b><i>{{ m.id || t('无需 Key · 自动降级') }}</i></span>
          <span class="mm">{{ t(m.hint) }}</span>
          <span class="ck" v-if="isModel(m)"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
        </div>
      </div>
      <div class="mnote">{{ cfg.hasKey ? t('切换写入服务端配置；Key 只存环境变量，不入库不回显') : t('尚未配置 API Key，先在「模型管理」填入后这些模型才可用') }}</div>
    </template>
    <div v-else class="mform">
      <div><label class="lbl">Base URL</label><input class="inp" v-model.trim="cus.base" placeholder="https://open.bigmodel.cn/api/paas/v4" /></div>
      <div><label class="lbl">Model</label><input class="inp" v-model.trim="cus.model" placeholder="glm-5.3-flash" /></div>
      <div><label class="lbl">API Key</label><input class="inp" type="password" autocomplete="new-password" v-model="cus.key" :placeholder="cfg.hasKey ? t('已配置，留空表示不改') : t('粘贴 Key')" /></div>
      <label class="chk"><input type="checkbox" v-model="cus.persist" >{{ t('写入用户环境变量（setx）') }}</label>
      <div style="display:flex;gap:8px">
        <button class="btn" :disabled="testing || (!cfg.hasKey && !cus.key)" @click="test">{{ testing ? t('测试中…') : t('测试连接') }}</button>
        <button class="btn btn-primary" style="flex:1;justify-content:center" @click="save">{{ t('保存') }}</button>
      </div>
      <div v-if="msg" class="mono" :class="ok ? 'pass' : 'fail'" style="font-size:11px">{{ msg }}</div>
    </div>
    <div class="mfoot">
      <div class="mrow" @click="$emit('manage')">
        <span class="mi"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 00.3 1.8 2 2 0 01-2.8 2.8 1.6 1.6 0 00-2.7 1.1 2 2 0 11-4 0 1.6 1.6 0 00-2.7-1.1 2 2 0 11-2.8-2.8A1.6 1.6 0 001 13.9a2 2 0 010-4 1.6 1.6 0 001.1-2.7 2 2 0 112.8-2.8A1.6 1.6 0 007.6 3.4a2 2 0 014 0 1.6 1.6 0 002.7 1.1 2 2 0 112.8 2.8 1.6 1.6 0 001.1 2.7 2 2 0 010 4z"/></svg></span>
        <span class="mn"><b>{{ t('模型管理') }}</b></span>
        <span class="mm">{{ cfg.hasKey ? t('已配置') : t('未配置') }}</span>
      </div>
    </div>
  </div>
</div>`,
  data() {
    const g = (d) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${d}</svg>`;
    return {
      open: false,
      tab: "def",
      st: { configured: false, model: null, level: "medium" },
      cfg: { hasKey: false, base: "", model: "" },
      cus: { base: "", model: "", key: "", persist: false },
      msg: "",
      ok: false,
      testing: false,
      presets: [
        { name: "内置规则应答", id: "", hint: "无需 Key", icon: g('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>') },
        { name: "DeepSeek Chat", id: "deepseek-chat", base: "https://api.deepseek.com/v1", hint: "通用", icon: g('<path d="M12 3l7 4v10l-7 4-7-4V7z"/>') },
        { name: "DeepSeek Reasoner", id: "deepseek-reasoner", base: "https://api.deepseek.com/v1", hint: "推理", icon: g('<path d="M12 3l7 4v10l-7 4-7-4V7z"/>') },
        { name: "GLM-5.3-Flash", id: "glm-5.3-flash", base: "https://open.bigmodel.cn/api/paas/v4", hint: "多模态", icon: g('<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>') },
        { name: "GLM-5.3", id: "glm-5.3", base: "https://open.bigmodel.cn/api/paas/v4", hint: "编程", icon: g('<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>') },
        { name: "Qwen Plus", id: "qwen-plus", base: "https://dashscope.aliyuncs.com/compatible-mode/v1", hint: "通用", icon: g('<rect x="4" y="4" width="16" height="16" rx="4"/>') },
        { name: "Moonshot v1", id: "moonshot-v1-8k", base: "https://api.moonshot.cn/v1", hint: "长文", icon: g('<path d="M16 4a8 8 0 100 16 8 8 0 010-16z"/>') },
      ],
    };
  },
  computed: {
    label() {
      return this.st.configured ? this.st.model : this.t("内置应答");
    },
    levelCn() {
      return { low: this.t("低"), medium: this.t("中"), high: this.t("高") }[this.st.level || "medium"];
    },
  },
  mounted() {
    this.load();
    document.addEventListener("click", () => (this.open = false));
  },
  methods: {
    t(k) { const en = localStorage.getItem("m10_crm_lang") === "en"; return en ? (I18N_EN[String(k)] ?? String(k)) : String(k); },
    async load() {
      this.st = await api.get("/ai/status").catch(() => this.st);
      this.cfg = await api.get("/ai/config").catch(() => this.cfg);
      this.$emit("loaded", this.st);
    },
    toggle() {
      this.open = !this.open;
      if (this.open) this.load();
    },
    isModel(m) {
      return m.id ? this.st.configured && this.st.model === m.id : !this.st.configured;
    },
    async apply(m) {
      if (!m.id) {
        this.msg = this.t("内置应答是未配置 Key 时的自动降级，无需手动选择");
        this.ok = true;
        this.tab = "cus";
        return;
      }
      if (!this.cfg.hasKey) {
        this.msg = this.t("尚未配置 API Key");
        this.ok = false;
        this.startCustom();
        this.cus.base = m.base;
        this.cus.model = m.id;
        return;
      }
      try {
        await api.post("/ai/config", { base: m.base, model: m.id });
        await this.load();
        this.open = false;
        this.$emit("changed", this.st);
      } catch (e) {
        this.msg = e.message;
        this.ok = false;
      }
    },
    startCustom() {
      this.tab = "cus";
      this.cus.base = this.cfg.base || "";
      this.cus.model = this.cfg.model || "";
      this.cus.key = "";
      this.msg = "";
    },
    async save() {
      try {
        const r = await api.post("/ai/config", this.cus);
        this.cus.key = "";
        await this.load();
        this.msg = r.persisted ? this.t("已保存并写入用户环境变量") : this.t("已保存（仅当前进程）");
        this.ok = true;
        this.$emit("changed", this.st);
      } catch (e) {
        this.msg = e.message;
        this.ok = false;
      }
    },
    async test() {
      this.testing = true;
      this.msg = "";
      try {
        const r = await api.post("/ai/ping", {});
        this.ok = !!r.ok;
        this.msg = r.ok ? `${this.t("连通")} · ${r.ms} ms` : `${this.t("失败")} · ${r.error || "HTTP " + r.status} · ${r.ms} ms`;
      } catch (e) {
        this.ok = false;
        this.msg = e.message;
      } finally {
        this.testing = false;
      }
    },
  },
});

app.mount("#app");
