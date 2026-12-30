// AI 对话：会话列表、SSE 流式应答、四层上下文、跨会话记忆与治理。
// 移植自 server/routers/ai.py（忠实移植，不优化不省略）。
//
// 上下文四层（design/mockup-ai-chat.html v1.0）：
//   ① 会话窗口 8 轮原文  ② 被挤出轮次的摘要（≤3 段）  ③ 按数据范围裁剪的 CRM 事实
//   ④ 跨会话记忆（默认开启，注入前必须按当前数据范围复核）
// 模型 Key 只从环境变量读取，任何接口都不回显；未配置时降级为系统内置规则应答。
//
// SSE 适配说明：源版用 StreamingResponse 逐事件 yield（data: <json>\n\n）；
// 本插件响应契约无流形态，/ai/chat 把全部事件按序拼接为完整 text/event-stream
// 文本，一次性返回 { status: 200, raw, contentType }（不包 ok 信封）。

import { spawn } from 'node:child_process'

import { createRouter } from '../router.mjs'
import { ApiError, ok, audit, now } from '../common.mjs'
import { query as dbQuery, queryOne, execute, scalar, getDshModelName } from '../db.mjs'
import { requireAdmin, scopeSql } from '../auth.mjs'

export const router = createRouter()

const DEFAULT_BASE = 'https://api.deepseek.com/v1'
const DEFAULT_MODEL = 'deepseek-chat'
let runtimeSet = false // 对齐 Python _runtime_set：Key 是否为本次运行期写入

function baseUrl() {
  return process.env.M10_CRM_LLM_BASE || DEFAULT_BASE
}

function modelName() {
  return process.env.M10_CRM_LLM_MODEL || DEFAULT_MODEL
}

// Python re 原样搬运为 JS RegExp；SENSITIVE 用 .sub（默认全量替换）→ /g 标志
const CODE_RE = /\b(L-\d{4}|C-\d{3}|OPP-\d{4}-\d{4}|HT-\d{4}-\d{3}|SO-\d{4}-\d{3}|DH-\d{4}-\d{3}|PM-\d{4}-\d{3}|RC-\d{4}-\d{4})\b/g
const SENSITIVE = [
  [/1[3-9]\d{9}/g, '（号码已略）'],
  [/[¥￥]\s*[\d.,]+\s*(万|元)?/g, '（金额已略）'],
]
const EXPLICIT = /(记住|以后都|我偏好|下次.*不要|不要再|以后别|默认按|优先按)/

function llmKey() {
  return process.env.M10_CRM_LLM_KEY || ''
}

function configured() {
  return !!llmKey()
}

// FastAPI int 参数口径：非法值在本契约无 422 形态，归 0（查询不命中 → 走 404「不存在」语义）
function intParam(v) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

function param(db, key, d) {
  const row = queryOne(db, 'SELECT value FROM sys_param WHERE key = ?', [key])
  if (!row) return d
  const s = String(row.value).trim()
  // 对齐 Python int()：非整数字符串 / None → ValueError → 返回默认值
  if (!/^[+-]?\d+$/.test(s)) return d
  return Number.parseInt(s, 10)
}

function sse(obj) {
  return 'data: ' + JSON.stringify(obj) + '\n\n'
}

function ownedSession(db, user, sid) {
  const row = queryOne(db, 'SELECT * FROM ai_session WHERE id = ?', [sid])
  if (!row) throw new ApiError('会话不存在', { http: 404 })
  if (row.user_id !== user.id && user.role !== 'admin') throw new ApiError('无权访问该会话', { http: 403 })
  return row
}

// ---------- ③ CRM 事实：全部经 scope_sql 过滤后再拼进 prompt ----------

function crmFacts(db, user, question) {
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  const where = cond ? ' AND ' + cond : ''
  const facts = { scope: user.scope, todos: [], overdue: [], openOpps: [], matched: [] }

  facts.todos = dbQuery(
    db,
    'SELECT kind,title,meta,due_at FROM todo WHERE done=0 AND (owner_id = ? OR owner_id IS NULL) ORDER BY due_at LIMIT 5',
    [user.id],
  )
  facts.overdue = dbQuery(
    db,
    `SELECT p.code,p.due_date,p.plan_amount_fen,p.period_name,k.code AS contract,c.name AS customer
     FROM payment_plan p JOIN contract k ON k.id = p.contract_id JOIN customer c ON c.id = k.customer_id
     WHERE p.due_date < date('now','localtime') AND p.status <> '已回款'${where.replaceAll('owner_id', 'k.owner_id')}
     ORDER BY p.due_date LIMIT 8`,
    args,
  )
  facts.openOpps = dbQuery(
    db,
    `SELECT o.code,o.name,o.stage,o.amount_fen,o.expect_close_date,c.name AS customer
     FROM opportunity o JOIN customer c ON c.id = o.customer_id
     WHERE o.stage NOT IN ('已赢单','已输单')${where.replaceAll('owner_id', 'o.owner_id')}
     ORDER BY o.amount_fen DESC LIMIT 8`,
    args,
  )
  const codes = [...String(question || '').matchAll(CODE_RE)].map(m => m[1])
  for (const code of codes.slice(0, 5)) {
    for (const [table, col] of [['lead', 'code'], ['customer', 'code'], ['opportunity', 'code'], ['contract', 'code'], ['sales_order', 'code'], ['shipment', 'code'], ['payment_plan', 'code']]) {
      const hit = queryOne(db, `SELECT * FROM ${table} WHERE ${col} = ?`, [code])
      if (hit) {
        facts.matched.push({ table, row: Object.fromEntries(Object.entries(hit).filter(([, v]) => v !== null && v !== '')) })
        break
      }
    }
  }
  const kw = String(question || '').trim()
  if (kw.length >= 2 && !codes.length) {
    for (const c of dbQuery(db, `SELECT code,name,industry FROM customer WHERE name LIKE ?${where} LIMIT 5`, [`%${kw}%`, ...args])) {
      facts.matched.push({ table: 'customer', row: c })
    }
  }
  return facts
}

// ---------- ④ 跨会话记忆：注入前按当前范围复核 ----------

const REF_TABLES = { 'L-': 'lead', 'C-': 'customer', 'OPP-': 'opportunity', 'HT-': 'contract', 'SO-': 'sales_order', 'DH-': 'shipment', 'PM-': 'payment_plan', 'RC-': 'payment_record' }

function refVisible(db, user, code) {
  const table = Object.entries(REF_TABLES).find(([p]) => code.startsWith(p))?.[1] ?? null
  if (!table) return true
  const owner = table === 'shipment' ? 'operator_id' : (table === 'payment_record' ? 'plan_id' : 'owner_id')
  if (table === 'payment_record') return true
  const [cond, args] = scopeSql(user, owner, ['lead', 'customer', 'opportunity', 'contract'].includes(table) ? 'team_id' : null)
  let sql = `SELECT 1 FROM ${table} WHERE code = ?`
  if (cond) sql += ' AND ' + cond
  return !!queryOne(db, sql, [code, ...args])
}

function pickMemories(db, user, limit = 8) {
  if (!param(db, 'ai_memory_enabled', 1)) return [[], 0]
  const rows = dbQuery(db, 'SELECT * FROM ai_memory WHERE user_id = ? AND enabled = 1 ORDER BY hits DESC, updated_at DESC LIMIT 20', [user.id])
  const kept = []
  let dropped = 0
  for (const m of rows) {
    const refs = JSON.parse(m.refs || '[]')
    if (refs.length > 0 && !refs.every(r => refVisible(db, user, r))) {
      dropped += 1
      continue
    }
    kept.push(m)
    execute(db, 'UPDATE ai_memory SET hits = hits + 1 WHERE id = ?', [m.id])
    if (kept.length >= limit) break
  }
  return [kept, dropped]
}

function sanitize(text) {
  let out = String(text ?? '').trim()
  for (const [rx, repl] of SENSITIVE) out = out.replace(rx, repl)
  return out.slice(0, 120)
}

function storeMemory(db, user, content, refs, sessionId, msgId) {
  content = sanitize(content)
  if (content.length < 4) return false
  const cap = param(db, 'ai_memory_cap', 50)
  const exist = queryOne(db, 'SELECT id FROM ai_memory WHERE user_id = ? AND content = ?', [user.id, content])
  if (exist) {
    execute(db, 'UPDATE ai_memory SET hits = hits + 1, updated_at = ? WHERE id = ?', [now(), exist.id])
    return false
  }
  execute(
    db,
    'INSERT INTO ai_memory(user_id,kind,content,refs,source_session,source_msg,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
    [user.id, 'pref', content, JSON.stringify(refs), sessionId, msgId, now(), now()],
  )
  audit('写入AI记忆', 'ai_memory', content, { after: { refs }, user })
  const total = scalar(db, 'SELECT COUNT(*) FROM ai_memory WHERE user_id = ?', [user.id], 0) || 0
  if (total > cap) {
    const overflow = dbQuery(
      db,
      'SELECT id,content FROM ai_memory WHERE user_id = ? ORDER BY hits ASC, created_at ASC LIMIT ?',
      [user.id, total - cap],
    )
    for (const o of overflow) {
      execute(db, 'DELETE FROM ai_memory WHERE id = ?', [o.id])
      audit('淘汰AI记忆', 'ai_memory', o.content, { before: { hits: 0 }, user })
    }
  }
  return true
}

function extractMemories(db, user, sessionId, question, qmsgId) {
  if (!param(db, 'ai_memory_enabled', 1) || !EXPLICIT.test(question || '')) return 0
  const refs = [...question.matchAll(CODE_RE)].map(m => m[1])
  return storeMemory(db, user, question, refs, sessionId, qmsgId) ? 1 : 0
}

// ---------- ① ② 窗口与摘要 ----------

function history(db, user, sessionId) {
  const rounds = param(db, 'ai_window_rounds', 8)
  const msgs = dbQuery(db, 'SELECT * FROM ai_message WHERE session_id = ? ORDER BY id', [sessionId])
  const keep = rounds * 2
  let older, recent
  if (msgs.length > keep) {
    older = msgs.slice(0, msgs.length - keep)
    recent = msgs.slice(msgs.length - keep)
  } else {
    older = []
    recent = msgs
  }
  let summaries = dbQuery(db, 'SELECT * FROM ai_summary WHERE session_id = ? ORDER BY upto_msg_id DESC', [sessionId])
  if (older.length && (!summaries.length || summaries[0].upto_msg_id < older[older.length - 1].id)) {
    const lines = older
      .filter(m => m.role === 'user')
      .map(m => `用户：${String(m.content || '').slice(0, 60)}`)
      .slice(-4)
    const text = '较早 ' + older.length + ' 轮已折叠 · ' + lines.join(' / ')
    execute(db, 'INSERT INTO ai_summary(session_id,upto_msg_id,content,created_at) VALUES (?,?,?,?)', [sessionId, older[older.length - 1].id, text, now()])
    summaries = [{ content: text, upto_msg_id: older[older.length - 1].id }, ...summaries]
  }
  return [recent, summaries.slice(0, param(db, 'ai_summary_max', 3)), older.length]
}

function buildMessages(db, user, question, sessionId) {
  const [recent, summaries, folded] = history(db, user, sessionId)
  const facts = crmFacts(db, user, question)
  const [memories, dropped] = pickMemories(db, user)
  const budget = param(db, 'ai_ctx_budget', 2000)

  const sysLines = [
    '你是 M10 CRM 的销售助手。',
    `当前用户：${user.name}（角色 ${user.role}，数据范围 ${user.scope}）。`,
    '只依据提供的业务事实回答；事实不足就直说，不要编造单据号、金额或人名。',
    '涉及金额按万元一位小数表述。',
  ]
  let ctxText = ''
  if (summaries.length) ctxText += '【较早对话】\n' + summaries.map(s => s.content).join('\n') + '\n\n'
  ctxText += '【业务事实（已按数据范围过滤）】\n' + JSON.stringify(facts).slice(0, budget) + '\n\n'
  if (memories.length) ctxText += '【用户长期记忆】\n' + memories.map(m => '- ' + m.content).join('\n') + '\n\n'

  const messages = [
    { role: 'system', content: sysLines.join('\n') },
    { role: 'system', content: ctxText },
    ...recent.slice(0, -1).map(m => ({ role: m.role, content: m.content })),
    { role: 'user', content: question },
  ]

  const view = {
    windowRounds: recent.filter(m => m.role === 'user').length,
    folded,
    summaries: summaries.length,
    facts: { todos: facts.todos.length, overdue: facts.overdue.length, openOpps: facts.openOpps.length, matched: facts.matched.length },
    memories: memories.length,
    memoriesDropped: dropped,
    ctxChars: ctxText.length,
    model: getDshModelName() || (configured() ? modelName() : '内置规则应答'),
    configured: configured() || !!getDshModelName(),
  }
  return [messages, view]
}

// ---------- 模型调用与降级 ----------

const TEMPERATURE = { low: 0.1, medium: 0.3, high: 0.7 }

async function* streamLLM(db, messages) {
  const level = scalar(db, "SELECT value FROM sys_param WHERE key='ai_temperature'", [], 'medium') || 'medium'
  const payload = JSON.stringify({ model: modelName(), messages, stream: true, temperature: TEMPERATURE[level] ?? 0.3 })
  const resp = await fetch(baseUrl().replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llmKey() },
    body: payload,
    signal: AbortSignal.timeout(60000), // 对齐 urlopen(timeout=60)
  })
  if (!resp.ok) {
    // 对齐 urllib：非 2xx 直接抛错（HTTPError），由调用方捕获后降级为内置应答
    const e = new Error('HTTP Error ' + resp.status)
    e.name = 'HTTPError'
    e.code = resp.status
    throw e
  }
  const reader = resp.body.getReader() // stream:true → 逐段收集增量
  const decoder = new TextDecoder('utf-8')
  let buf = ''
  collect: while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let idx
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx)
      buf = buf.slice(idx + 1)
      const t = line.trim()
      if (!t.startsWith('data:')) continue
      const body = t.slice(5).trim()
      if (body === '[DONE]') break collect
      let delta = null
      try {
        delta = JSON.parse(body).choices?.[0]?.delta?.content ?? null
      } catch {
        continue // 对齐 except (KeyError, IndexError, ValueError)
      }
      if (delta) yield delta
    }
  }
}

// Python round(x, 1) 的 JS 等价（本库统一 Math.round 口径，见 common.mjs toWan）
const round1 = v => Math.round(v * 10) / 10

function localAnswer(db, user, question, facts) {
  // 未配置模型 Key 时的规则应答：只说库里真有的东西。
  const smart = smartLocalAnswer(db, user, question)
  if (smart) return smart
  const scopeCn = { ALL: '全部', TEAM: '本团队', SELF: '仅本人' }[user.scope] ?? user.scope
  const lines = [`当前数据范围：${scopeCn}（未配置模型 Key，以下为系统内置规则应答）。`]
  if (facts.overdue.length) {
    lines.push(`逾期回款 ${facts.overdue.length} 笔：`)
    for (const p of facts.overdue.slice(0, 5)) {
      lines.push(`· ${p.code} ${p.customer} ${p.period_name} 到期 ${p.due_date} 计划 ${round1((p.plan_amount_fen || 0) / 100 / 10000)} 万`)
    }
  } else {
    lines.push('逾期回款：0 笔')
  }
  if (facts.openOpps.length) {
    const top = facts.openOpps.slice(0, 3)
    lines.push(`在持商机金额 Top${top.length}：`)
    for (const o of top) {
      lines.push(`· ${o.name}（${o.stage}，${round1((o.amount_fen || 0) / 100 / 10000)} 万，预计 ${o.expect_close_date}）`)
    }
  }
  if (facts.todos.length) {
    lines.push(`今日待办 ${facts.todos.length} 项：` + facts.todos.map(t => t.title).join('；'))
  }
  if (facts.matched.length) {
    lines.push(`按你提到的对象命中 ${facts.matched.length} 条记录：` + facts.matched.map(m => m.row.code ?? '').join('、'))
  }
  return lines.join('\n')
}


// ---------- 内置智能应答：按问题检索业务数据（scope 过滤） ----------


const SMART_INTENTS = [
  [['逾期', '催收', '到期未回'], 'overdue'],
  [['回款', '收款', '核销'], 'payment'],
  [['合同'], 'contract'],
  [['订单'], 'order'],
  [['发货', '物流'], 'shipment'],
  [['商机', '项目', '机会'], 'opp'],
  [['待办', '任务'], 'todo'],
  [['跟进记录'], 'follow'],
  [['公海', '认领'], 'pool'],
  [['客户'], 'customer'],
  [['线索'], 'lead'],
]

const SMART_STATUS = {
  lead: ['status', ['待跟进', '跟进中', '已转化', '无效', '已入公海']],
  customer: ['status', ['合作中', '培育', '流失']],
  opp: ['stage', ['初步接触', '需求确认', '方案报价', '谈判审核', '已赢单', '已输单']],
  contract: ['status', ['待签署', '履行中', '已回清']],
  order: ['status', ['待发货', '部分发货', '已发货', '已签收']],
  shipment: ['status', ['已发货', '已签收']],
  payment: ['status', ['未回款', '已回款']],
}

const SMART_SPECS = {
  lead: { table: 'lead', label: '线索', name: 'name', code: 'code', date: 'created_at', owner: 'owner_id', team: 'team_id' },
  pool: { table: 'lead', label: '公海线索', name: 'name', code: 'code', date: 'pool_in_at', owner: 'owner_id', team: 'team_id', extra: 'owner_id IS NULL' },
  customer: { table: 'customer', label: '客户', name: 'name', code: 'code', date: 'created_at', owner: 'owner_id', team: 'team_id' },
  opp: { table: 'opportunity', label: '商机', name: 'name', code: 'code', date: 'expect_close_date', owner: 'owner_id', team: 'team_id', amount: 'amount_fen' },
  contract: { table: 'contract', label: '合同', name: 'project_name', code: 'code', date: 'sign_date', owner: 'owner_id', team: 'team_id', amount: 'amount_fen' },
  order: { table: 'sales_order', label: '订单', name: 'code', code: 'code', date: 'created_at', owner: 'owner_id', team: null, amount: 'amount_fen' },
  shipment: { table: 'shipment', label: '发货单', name: 'code', code: 'code', date: 'created_at', owner: 'operator_id', team: null },
  payment: { table: 'payment_plan', label: '回款分期', name: 'period_name', code: 'code', date: 'due_date', owner: '(SELECT k.owner_id FROM contract k WHERE k.id = payment_plan.contract_id)', team: null, amount: 'plan_amount_fen' },
  todo: { table: 'todo', label: '待办', name: 'title', code: null, date: 'due_at', owner: 'owner_id', team: null, extra: 'done = 0' },
  follow: { table: 'follow_up', label: '跟进记录', name: 'content', code: null, date: 'follow_at', owner: 'operator_id', team: null },
}

function smartIntent(question) {
  let best = null
  let bestLen = 0
  for (const [keys, key] of SMART_INTENTS) {
    for (const k of keys) {
      if (question.includes(k) && k.length > bestLen) {
        best = key
        bestLen = k.length
      }
    }
  }
  return best
}

function smartStatusWord(intent, question) {
  const def = SMART_STATUS[intent]
  if (!def) return null
  const [col, words] = def
  for (const w of words) {
    if (question.includes(w)) return [col, w]
  }
  return null
}

function smartOverdue(db, user) {
  const [cond, args] = scopeSql(user, 'k.owner_id', 'k.team_id')
  const where = ["p.due_date < date('now','localtime')", "p.status <> '已回款'"]
  const params = []
  if (cond) {
    where.push(cond.replaceAll('owner_id', 'k.owner_id').replaceAll('team_id', 'k.team_id'))
    params.push(...args)
  }
  const clause = 'WHERE ' + where.join(' AND ')
  const rows = dbQuery(db, `SELECT p.code,p.period_name,p.due_date,p.plan_amount_fen,k.code AS contract_code,c.name AS customer
    FROM payment_plan p JOIN contract k ON k.id = p.contract_id JOIN customer c ON c.id = k.customer_id
    ${clause} ORDER BY p.due_date LIMIT 5`, params)
  const total = scalar(db, `SELECT COUNT(*) FROM payment_plan p JOIN contract k ON k.id = p.contract_id ${clause}`, params, 0) || 0
  const scopeCn = { ALL: '全部', TEAM: '本团队', SELF: '仅本人' }[user.scope] ?? user.scope
  if (!total) return `逾期回款：0 笔（没有到期未回款的分期）。\n数据范围：${scopeCn}`
  const lines = [`逾期回款共 ${total} 笔，最久逾期：`]
  for (const r of rows) {
    lines.push(`· ${r.code} ${r.customer} ${r.period_name} 到期 ${r.due_date} 计划 ${round1((r.plan_amount_fen || 0) / 100 / 10000)} 万（合同 ${r.contract_code}）`)
  }
  lines.push(`数据范围：${scopeCn}`)
  return lines.join('\n')
}

function smartLocalAnswer(db, user, question) {
  const intent = smartIntent(question)
  if (!intent) return null
  try {
    if (intent === 'overdue') return smartOverdue(db, user)
    const spec = SMART_SPECS[intent]
    let statusCol = null
    let status = null
    const hit = smartStatusWord(intent, question)
    if (hit) {
      statusCol = hit[0]
      status = hit[1]
    }
    const [cond, args] = scopeSql(user, spec.owner, spec.team)
    const where = cond ? [cond] : []
    const params = [...args]
    if (spec.extra) where.push(spec.extra)
    if (status && statusCol) {
      where.push(`${statusCol} = ?`)
      params.push(status)
    }
    const clause = where.length ? 'WHERE ' + where.join(' AND ') : ''
    const total = scalar(db, `SELECT COUNT(*) FROM ${spec.table} ${clause}`, params, 0) || 0
    let amount = null
    if (spec.amount) {
      amount = scalar(db, `SELECT IFNULL(SUM(${spec.amount}),0) FROM ${spec.table} ${clause}`, params, 0) || 0
    }
    const scopeCn = { ALL: '全部', TEAM: '本团队', SELF: '仅本人' }[user.scope] ?? user.scope
    const head = `${spec.label}${status ? `（${status}）` : ''}共 ${total} 条`
    const lines = [amount !== null ? `${head} · 金额合计 ${round1(amount / 100 / 10000)} 万` : head]
    if (statusCol && total) {
      const dist = dbQuery(db, `SELECT ${statusCol} AS s, COUNT(*) AS n FROM ${spec.table} ${clause} GROUP BY ${statusCol}`, params)
      if (dist.length) lines.push('状态分布：' + dist.map(r => `${r.s} ${r.n}`).join('、'))
    }
    if (total && !question.includes('多少') && !question.includes('几') && !question.includes('统计')) {
      const rows = dbQuery(db, `SELECT * FROM ${spec.table} ${clause} ORDER BY id DESC LIMIT 5`, params)
      lines.push(`最近 ${rows.length} 条：`)
      for (const r of rows) {
        const nm = r[spec.name] || ''
        const code = (spec.code ? r[spec.code] : '') || ''
        const bits = []
        if (statusCol) bits.push(r[statusCol] || '')
        if (spec.amount) bits.push(`${round1((r[spec.amount] || 0) / 100 / 10000)} 万`)
        bits.push(r[spec.date] || '')
        lines.push(`· ${code} ${nm}（${bits.filter(Boolean).join('，')}）`)
      }
    }
    lines.push(`数据范围：${scopeCn}。以上为系统内置应答，配置模型 Key 后可自然语言问答。`)
    return lines.join('\n')
  } catch {
    return null
  }
}

function autoTitle(question, reply) {
  // reply 在源版中即未使用，保留形参以对齐签名
  return String(question || '新对话').trim().replace(/\n/g, ' ').slice(0, 14)
}


const AI_ACTIONS = [
  [['新建线索', '加线索', '录入线索'], '新建线索', 'openLeadCreate'],
  [['新建客户', '加客户'], '新建客户', 'openCustCreate'],
  [['新建商机', '加商机'], '新建商机', 'openOppCreate'],
  [['导入线索', '批量导入'], '导入线索', 'openImport'],
  [['公海', '认领'], '去公海池', 'go_pool'],
  [['工作台', '指标'], '去工作台', 'go_dashboard'],
  [['数据分析', '报表', '排行'], '去数据分析', 'go_analytics'],
]

function matchActions(question) {
  const hits = []
  const seen = new Set()
  for (const [keys, label, act] of AI_ACTIONS) {
    if (keys.some(k => question.includes(k)) && !seen.has(act)) {
      hits.push({ label, act })
      seen.add(act)
    }
  }
  return hits.slice(0, 3)
}

// ---------- 接口 ----------
// 鉴权说明：源版每个接口先 auth.current_user(request)；本引擎在分发层统一注入 ctx.user

router.get('/ai/status', async ctx => {
  return ok({
    configured: !!ctx.dshLlm?.() || configured(),
    model: getDshModelName() || (configured() ? modelName() : null),
    source: ctx.dshLlm?.() ? 'dsh' : (configured() ? 'env' : 'builtin'),
    base: configured() ? baseUrl() : null,
    memoryEnabled: !!param(ctx.db, 'ai_memory_enabled', 1),
    level: scalar(ctx.db, "SELECT value FROM sys_param WHERE key='ai_temperature'", [], 'medium') || 'medium',
    windowRounds: param(ctx.db, 'ai_window_rounds', 8),
  })
})

router.get('/ai/config', async ctx => {
  requireAdmin(ctx.user)
  return ok({
    base: baseUrl(),
    model: modelName(),
    hasKey: configured(),
    keyLen: llmKey().length,
    source: runtimeSet ? '本次会话' : (configured() ? '环境变量' : '未配置'),
  })
})

// 模型接入参数。Key 只写进程环境变量；勾选持久化才用 setx 写用户级环境变量。
// 任何接口都不回显 Key 明文，Key 不入 SQLite、不进审计、不进日志。
router.post('/ai/config', async ctx => {
  const user = ctx.user
  requireAdmin(user)
  const body = ctx.body || {}
  if (body.base) process.env.M10_CRM_LLM_BASE = String(body.base).trim()
  if (body.model) process.env.M10_CRM_LLM_MODEL = String(body.model).trim()
  const key = String(body.key || '').trim()
  let persisted = false
  if (key) {
    process.env.M10_CRM_LLM_KEY = key
    runtimeSet = true
    if (body.persist) {
      // 仅 Windows：spawn setx 写用户级环境变量（等价 Python subprocess.run(capture_output, check=False)，失败忽略）
      for (const name of ['M10_CRM_LLM_KEY', 'M10_CRM_LLM_BASE', 'M10_CRM_LLM_MODEL']) {
        await new Promise(resolve => {
          const child = spawn('setx', [name, process.env[name] ?? ''], { stdio: 'ignore', windowsHide: true })
          child.on('error', () => resolve())
          child.on('close', () => resolve())
        })
      }
      persisted = true
    }
  }
  audit('配置模型接入', 'ai_config', modelName(), { after: { base: baseUrl(), hasKey: configured(), persisted }, user })
  return ok({ hasKey: configured(), model: modelName(), base: baseUrl(), persisted }, key ? '已保存' : '已更新（未改 Key）')
})

router.post('/ai/ping', async ctx => {
  const user = ctx.user
  requireAdmin(user)
  if (!configured()) throw new ApiError('尚未配置模型 Key')
  const t0 = performance.now()
  try {
    const payload = JSON.stringify({ model: modelName(), messages: [{ role: 'user', content: 'ping' }], max_tokens: 1, stream: false })
    const resp = await fetch(baseUrl().replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + llmKey() },
      body: payload,
      signal: AbortSignal.timeout(20000), // 对齐 urlopen(timeout=20)
    })
    const code = resp.status
    return ok({ ok: code === 200, status: code, ms: Math.round(performance.now() - t0) })
  } catch (exc) {
    return ok({
      ok: false,
      status: exc?.code ?? null,
      error: `${exc?.name ?? 'Error'}: ${exc?.message ?? exc}`.slice(0, 180),
      ms: Math.round(performance.now() - t0),
    })
  }
})

router.get('/ai/sessions', async ctx => {
  const user = ctx.user
  // FastAPI limit: int = 30；缺省取 30，非法值按 intParam 归 0 后再夹取
  const limit = ctx.query.limit == null || ctx.query.limit === '' ? 30 : intParam(ctx.query.limit)
  const rows = dbQuery(
    ctx.db,
    'SELECT id,title,pinned,model,msg_count,last_at,created_at FROM ai_session WHERE user_id = ? ORDER BY pinned DESC, last_at DESC LIMIT ?',
    [user.id, Math.max(1, Math.min(100, limit))],
  )
  return ok(rows)
})

router.post('/ai/sessions', async ctx => {
  const user = ctx.user
  const sid = execute(ctx.db, 'INSERT INTO ai_session(user_id,title,model,last_at) VALUES (?,?,?,?)', [user.id, '新对话', configured() ? modelName() : '内置', now()])
  return ok({ id: sid })
})

router.patch('/ai/sessions/:sid', async ctx => {
  const user = ctx.user
  const sid = intParam(ctx.params.sid)
  ownedSession(ctx.db, user, sid)
  const body = ctx.body || {}
  const sets = []
  const params = []
  if ('title' in body) {
    sets.push('title = ?')
    params.push(String(body.title || '新对话').slice(0, 40))
  }
  if ('pinned' in body) {
    sets.push('pinned = ?')
    params.push(body.pinned ? 1 : 0)
  }
  if (!sets.length) throw new ApiError('没有需要更新的字段')
  execute(ctx.db, `UPDATE ai_session SET ${sets.join(', ')} WHERE id = ?`, [...params, sid])
  return ok(null, '已更新')
})

router.delete('/ai/sessions/:sid', async ctx => {
  const user = ctx.user
  const sid = intParam(ctx.params.sid)
  const row = ownedSession(ctx.db, user, sid)
  execute(ctx.db, 'DELETE FROM ai_session WHERE id = ?', [sid])
  audit('删除AI会话', 'ai_session', row.title, { user })
  return ok(null, '已删除')
})

router.get('/ai/sessions/:sid/messages', async ctx => {
  const user = ctx.user
  const sid = intParam(ctx.params.sid)
  ownedSession(ctx.db, user, sid)
  const rows = dbQuery(ctx.db, 'SELECT * FROM ai_message WHERE session_id = ? ORDER BY id', [sid])
  return ok(rows)
})

router.get('/ai/context', async ctx => {
  const user = ctx.user
  const sid = intParam(ctx.query.sid)
  ownedSession(ctx.db, user, sid)
  const [, view] = buildMessages(ctx.db, user, '', sid)
  return ok(view)
})

router.post('/ai/chat', async ctx => {
  const user = ctx.user
  const body = ctx.body || {}
  const question = String(body.content || '').trim()
  if (!question) throw new ApiError('请输入内容')
  if (!param(ctx.db, 'ai_enabled', 1)) throw new ApiError('AI 助手已在系统参数中关闭')

  let sid = body.sessionId
  if (sid) {
    ownedSession(ctx.db, user, intParam(sid))
    sid = intParam(sid) // 对齐 Python int(sid) 的后续使用口径
  } else {
    sid = execute(ctx.db, 'INSERT INTO ai_session(user_id,title,model,last_at) VALUES (?,?,?,?)', [user.id, '新对话', configured() ? modelName() : '内置', now()])
  }

  const qid = execute(ctx.db, 'INSERT INTO ai_message(session_id,role,content,tokens) VALUES (?,?,?,?)', [sid, 'user', question, Math.max(1, Math.floor(question.length / 2))])

  const [messagesPayload, view] = buildMessages(ctx.db, user, question, sid)
  const facts = crmFacts(ctx.db, user, question)

  // SSE 流式改造：源版 gen() 逐事件 yield；此处按序拼接全部事件为完整文本。
  const parts = []
  parts.push(sse({ event: 'meta', sessionId: sid, messageId: qid, context: view }))
  const buf = []
  let err = null
  const dshLlm = typeof ctx.dshLlm === 'function' ? ctx.dshLlm() : null
  if (dshLlm) {
    // DSH 模型路径：与 Harness 模型接入同源（默认模型选择 + 模型池适配器）
    try {
      const delta = await dshLlm(messagesPayload, null, null, sid)
      for (let i = 0; i < delta.length; i += 48) {
        const chunk = delta.slice(i, i + 48)
        buf.push(chunk)
        parts.push(sse({ event: 'delta', text: chunk }))
      }
    } catch (exc) {
      err = `${exc?.name ?? 'Error'}: ${exc?.message ?? exc}`.slice(0, 180)
      try {
        engine.db.prepare('INSERT INTO audit_log(obj_type,obj_id,action,after_value,acted_at) VALUES (?,?,?,?,?)')
          .run('dsh-llm-err', 'chat', '诊断', String(exc?.stack ?? '').slice(0, 900), now())
      } catch { /* 审计失败不影响 */ }
    }
  } else if (view.configured) {
    try {
      for await (const delta of streamLLM(ctx.db, messagesPayload)) {
        buf.push(delta)
        parts.push(sse({ event: 'delta', text: delta }))
      }
    } catch (exc) {
      err = `${exc?.name ?? 'Error'}: ${exc?.message ?? exc}`.slice(0, 180)
    }
  }
  if (!buf.length) {
    let text = localAnswer(ctx.db, user, question, facts)
    if (err) text = `（模型调用失败：${err}）\n` + text
    for (let i = 0; i < text.length; i += 48) {
      const chunk = text.slice(i, i + 48)
      buf.push(chunk)
      parts.push(sse({ event: 'delta', text: chunk }))
    }
  }
  const actions = matchActions(question)
  const reply = buf.join('')
  const mid = execute(
    ctx.db,
    'INSERT INTO ai_message(session_id,role,content,tokens,cites,memories_used) VALUES (?,?,?,?,?,?)',
    [sid, 'assistant', reply, Math.max(1, Math.floor(reply.length / 2)), JSON.stringify(facts.matched.map(m => m.row.code ?? '')), view.memories],
  )
  let title = null
  const sess = queryOne(ctx.db, 'SELECT title,msg_count FROM ai_session WHERE id = ?', [sid])
  if (sess && sess.title === '新对话') {
    title = autoTitle(question, reply)
    execute(ctx.db, 'UPDATE ai_session SET title = ? WHERE id = ?', [title, sid])
  }
  execute(ctx.db, 'UPDATE ai_session SET msg_count = msg_count + 2, last_at = ? WHERE id = ?', [now(), sid])
  const added = extractMemories(ctx.db, user, sid, question, qid)
  parts.push(sse({ event: 'done', messageId: mid, title, context: view, memoryAdded: added, actions }))

  // 不包 ok 信封：响应契约的流形态等价对象
  return { status: 200, raw: parts.join(''), contentType: 'text/event-stream' }
})

router.get('/ai/memories', async ctx => {
  const user = ctx.user
  const kw = String(ctx.query.kw ?? '')
  let rows
  if (kw) {
    rows = dbQuery(ctx.db, 'SELECT * FROM ai_memory WHERE user_id = ? AND content LIKE ? ORDER BY hits DESC, updated_at DESC', [user.id, `%${kw}%`])
  } else {
    rows = dbQuery(ctx.db, 'SELECT * FROM ai_memory WHERE user_id = ? ORDER BY enabled DESC, hits DESC, updated_at DESC', [user.id])
  }
  return ok({ rows, cap: param(ctx.db, 'ai_memory_cap', 50), enabled: !!param(ctx.db, 'ai_memory_enabled', 1) })
})

router.delete('/ai/memories/:mid', async ctx => {
  const user = ctx.user
  const mid = intParam(ctx.params.mid)
  const row = queryOne(ctx.db, 'SELECT * FROM ai_memory WHERE id = ? AND user_id = ?', [mid, user.id])
  if (!row) throw new ApiError('记忆不存在', { http: 404 })
  execute(ctx.db, 'DELETE FROM ai_memory WHERE id = ?', [mid])
  audit('删除AI记忆', 'ai_memory', row.content, { before: { hits: row.hits }, user })
  return ok(null, '已删除')
})

router.delete('/ai/memories', async ctx => {
  const user = ctx.user
  const n = scalar(ctx.db, 'SELECT COUNT(*) FROM ai_memory WHERE user_id = ?', [user.id], 0) || 0
  execute(ctx.db, 'DELETE FROM ai_memory WHERE user_id = ?', [user.id])
  audit('清空AI记忆', 'ai_memory', String(user.id), { before: { count: n }, user })
  return ok({ removed: n }, '已清空')
})

router.post('/ai/forget', async ctx => {
  // 撤回某轮抽取的记忆，并把该轮标记为不再参与抽取。
  const user = ctx.user
  const body = ctx.body || {}
  const mid = intParam(body.messageId || 0)
  const msg = queryOne(ctx.db, 'SELECT * FROM ai_message WHERE id = ?', [mid])
  if (!msg) throw new ApiError('消息不存在', { http: 404 })
  const sess = ownedSession(ctx.db, user, msg.session_id)
  const rows = dbQuery(ctx.db, 'SELECT id,content FROM ai_memory WHERE user_id = ? AND source_msg IN (SELECT id FROM ai_message WHERE session_id = ? AND id <= ?)', [user.id, sess.id, mid])
  let removed = 0
  for (const r of rows) {
    execute(ctx.db, 'DELETE FROM ai_memory WHERE id = ?', [r.id])
    audit('撤回AI记忆', 'ai_memory', r.content, { user })
    removed += 1
  }
  execute(ctx.db, 'UPDATE ai_message SET memorized = 2 WHERE id = ?', [mid])
  return ok({ removed }, '已撤回并停用该轮抽取')
})
