// 元信息与全局检索：导航、调度器状态、演示数据标注、全局搜索（FTS5 三元组 / LIKE 回退）、W1 自检。
// 移植自 server/routers/meta.py（忠实移植，不优化不省略）。

import { statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createRouter } from '../router.mjs'
import { ApiError, ok, now, today } from '../common.mjs'
import { query as dbQuery, queryOne, scalar, execute, pragmas, writeTx } from '../db.mjs'
import { requireAdmin, scopeSql } from '../auth.mjs'

export const router = createRouter()

// FastAPI int 参数口径：非法值在本契约无 422 形态，归 0（对齐 routers/ai.mjs 的 intParam 约定）
function intParam(v) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

// ---- server/version.py 的内联等价移植（插件侧暂无共享 version 模块）----
const VERSION = '0.1.0'
const PHASE = 'P1-W1 底座'

function buildDate() {
  // Python 版回退取 app.py 的修改时间；插件侧等价取引擎入口 engine.mjs 的修改时间；环境变量优先
  const env = process.env.M10_CRM_BUILD
  if (env) return env
  const entry = join(dirname(fileURLToPath(import.meta.url)), '..', 'engine.mjs')
  try {
    const d = statSync(entry).mtime
    const p = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  } catch {
    return ''
  }
}

// 版本与构建信息：回滚核对时以 buildDate + version 证明加载的是哪一版
function versionInfo(db) {
  return {
    name: 'M10 CRM',
    version: VERSION,
    phase: PHASE,
    buildDate: buildDate(),
    node: process.version, // 源版字段名为 python（解释器版本），插件运行于 Node，字段名随运行时调整
    sqlite: scalar(db, 'SELECT sqlite_version() AS v', [], ''),
    // 服务器时区：前端按此偏移把库内本地时间字符串换算到目标时区显示（UTC 以东为正）
    tzOffsetMin: -new Date().getTimezoneOffset(),
    tzName: new Intl.DateTimeFormat().resolvedOptions().timeZone, // 源版为 time.tzname 本地化名，此处为 IANA 名
  }
}

// ---- 单据取号（PRD 8.3 编码规则）：server/codes.py 的内联等价移植 ----
// 插件侧暂无共享 codes 模块，对齐 routers/customers.mjs 的内联先例；Node 单连接同步模型下，
// BEGIN IMMEDIATE 事务内「UPDATE 自增 + 回读」与 Python 的 UPDATE...RETURNING 原子性一致。
const CODE_RULES = {
  lead: ['L-', '', 4],
  customer: ['C-', '', 3],
  opportunity: ['OPP-', 'Y', 4],
  contract: ['HT-', 'Y', 3],
  sales_order: ['SO-', 'Y', 3],
  shipment: ['DH-', 'Y', 3],
  payment_plan: ['PM-', 'Y', 3],
  payment_record: ['RC-', 'Y', 4],
  approval: ['A-', '', 3],
  import: ['IMP-', 'D', 3],
  recycle: ['RCV-', 'D', 3],
}

function codeKey(obj) {
  // scope 决定流水是否按期重置：''=全库自增，'Y'=按年重置，'D'=按日重置
  const [, scope] = CODE_RULES[obj]
  if (scope === 'Y') return `${obj}:${today().slice(0, 4)}`
  if (scope === 'D') return `${obj}:${today().replaceAll('-', '')}`
  return obj
}

function nextCode(db, obj) {
  if (!(obj in CODE_RULES)) throw new ApiError(`未定义的取号对象：${obj}`)
  return writeTx(db, conn => {
    const [prefix, scope, width] = CODE_RULES[obj]
    const key = codeKey(obj)
    const stamp = now()
    conn.prepare('INSERT INTO code_seq(key, seq, updated_at) VALUES(?, 0, ?) ON CONFLICT(key) DO NOTHING').run(key, stamp)
    conn.prepare('UPDATE code_seq SET seq = seq + 1, updated_at = ? WHERE key = ?').run(stamp, key)
    const seq = conn.prepare('SELECT seq FROM code_seq WHERE key = ?').get(key).seq
    let middle = ''
    if (scope === 'Y') middle = today().slice(0, 4)
    else if (scope === 'D') middle = today().replaceAll('-', '')
    const body = String(seq).padStart(width, '0')
    return middle ? `${prefix}${middle}-${body}` : `${prefix}${body}`
  })
}

const NAV = [
  { key: 'ai', label: 'AI 工作台', phase: 'P1' },
  { key: 'home', label: '首页 · 数据地图', phase: 'P1' },
  { key: 'dashboard', label: '工作台', phase: 'P2' },
  { key: 'customers', label: '客户管理', phase: 'P1' },
  { key: 'pool', label: '公海池', phase: 'P1' },
  { key: 'leads', label: '线索管理', phase: 'P1' },
  { key: 'opportunities', label: '商机管理', phase: 'P1' },
  { key: 'contracts', label: '合同管理', phase: 'P2' },
  { key: 'orders', label: '订单管理', phase: 'P2' },
  { key: 'shipments', label: '发货管理', phase: 'P2' },
  { key: 'payments', label: '回款管理', phase: 'P2' },
  { key: 'analytics', label: '数据分析', phase: 'P2' },
  { key: 'settings', label: '系统设置', phase: 'P1' },
]

const EXPECTED_TABLES = [
  'sys_user', 'sys_team', 'sys_role', 'sys_param', 'dict_type', 'dict_item', 'opp_stage',
  'product_line', 'custom_field', 'customer', 'contact', 'lead', 'pool_flow', 'opportunity',
  'stage_log', 'follow_up', 'todo', 'contract', 'sales_order', 'order_line', 'shipment',
  'shipment_line', 'payment_plan', 'payment_record', 'approval', 'batch_run', 'audit_log', 'code_seq',
]

// 鉴权说明：源版每个接口先 auth.current_user(request)；本引擎在分发层统一注入 ctx.user

router.get('/meta/nav', async ctx => {
  return ok({ nav: NAV, user: ctx.user })
})

router.get('/meta/scheduler', async ctx => {
  requireAdmin(ctx.user)
  // 引擎稍后注入 scheduler（createScheduler 实例）；未注入时按空载状态返回
  const sched = ctx.scheduler?.status?.() ?? { running: false, jobs: [] }
  return ok(sched)
})

router.get('/meta/dataset', async ctx => {
  // 界面据此标注「演示数据」：seed_demo 载入的批次在 batch_run.detail 里带 ids 清单。
  const row = queryOne(ctx.db, 'SELECT code, created_at FROM batch_run WHERE detail LIKE ? ORDER BY id DESC LIMIT 1', ['%"mark":%'])
  return ok({ demo: !!row, batch: row?.code ?? null, at: row?.created_at ?? null })
})

router.get('/search', async ctx => {
  const user = ctx.user
  const kw = String(ctx.query.kw ?? '').trim()
  if (kw.length < 1) {
    throw new ApiError('请输入关键词')
  }
  let limit = ctx.query.limit == null || ctx.query.limit === '' ? 20 : intParam(ctx.query.limit)
  limit = Math.max(1, Math.min(50, limit))
  const useFts = kw.length >= 3
  const out = { mode: useFts ? 'fts5-trigram' : 'like', leads: [], customers: [], follows: [] }
  if (useFts) {
    const match = '"' + kw.replaceAll('"', '""') + '"'
    const [condL, paramsL] = scopeSql(user, 'l.owner_id', 'l.team_id')
    out.leads = dbQuery(
      ctx.db,
      `SELECT l.id,l.code,l.name,l.phone FROM lead_fts f JOIN lead l ON l.id = f.rowid
       WHERE lead_fts MATCH ? ${condL ? 'AND ' + condL : ''} LIMIT ?`,
      [match, ...paramsL, limit],
    )
    const [condC, paramsC] = scopeSql(user, 'c.owner_id', 'c.team_id')
    out.customers = dbQuery(
      ctx.db,
      `SELECT c.id,c.code,c.name FROM customer_fts f JOIN customer c ON c.id = f.rowid
       WHERE customer_fts MATCH ? ${condC ? 'AND ' + condC : ''} LIMIT ?`,
      [match, ...paramsC, limit],
    )
    out.follows = dbQuery(
      ctx.db,
      `SELECT fu.id,fu.obj_type,fu.obj_id,fu.content,fu.follow_at FROM follow_fts f
       JOIN follow_up fu ON fu.id = f.rowid WHERE follow_fts MATCH ? LIMIT ?`,
      [match, limit],
    )
  } else {
    const like = `%${kw}%`
    const [condL, paramsL] = scopeSql(user, 'l.owner_id', 'l.team_id')
    out.leads = dbQuery(
      ctx.db,
      `SELECT id,code,name,phone FROM lead WHERE (name LIKE ? OR phone LIKE ?) ${condL ? 'AND ' + condL : ''} LIMIT ?`,
      [like, like, ...paramsL, limit],
    )
    const [condC, paramsC] = scopeSql(user, 'c.owner_id', 'c.team_id')
    out.customers = dbQuery(
      ctx.db,
      `SELECT id,code,name FROM customer WHERE name LIKE ? ${condC ? 'AND ' + condC : ''} LIMIT ?`,
      [like, ...paramsC, limit],
    )
  }
  return ok(out)
})

router.get('/settings/selftest', async ctx => {
  // W1 自检：PRAGMA 基线、建表完整性、取号并发、FTS 中文检索、审计只追加。
  //
  // 取号自测会真实消耗流水号（结果里标 codeBurned）；FTS 自测插入的探针线索在结束时删除并复核基线行数。
  const user = ctx.user
  requireAdmin(user)
  const threads = ctx.query.threads == null || ctx.query.threads === '' ? 20 : intParam(ctx.query.threads)
  const results = { version: versionInfo(ctx.db), checks: [] }

  const add = (name, passed, detail) => {
    results.checks.push({ name, pass: !!passed, detail })
  }

  const pr = pragmas(ctx.db)
  add('pragma-baseline', pr.journal_mode === 'wal' && String(pr.foreign_keys) === '1', pr)

  const have = new Set(dbQuery(ctx.db, "SELECT name FROM sqlite_master WHERE type='table'").map(r => r.name))
  const missing = EXPECTED_TABLES.filter(t => !have.has(t))
  add('tables-complete', missing.length === 0, { missing, count: have.size })

  // 源版用线程池并发抢号验证取号原子性；Node 同步单线程模型无并发通道，
  // 改为顺序连取 n 个后核对零重号（每次取号各自 BEGIN IMMEDIATE，自增逻辑与源码一致）。
  const burned = []
  const errors = []
  const n = Math.max(2, Math.min(50, threads))
  for (let i = 0; i < n; i++) {
    try {
      burned.push(nextCode(ctx.db, 'opportunity'))
    } catch (exc) {
      errors.push(String(exc?.message ?? exc))
    }
  }
  const dup = burned.length - new Set(burned).size
  add('code-seq-concurrency', dup === 0 && errors.length === 0, { threads: n, duplicates: dup, errors: errors.slice(0, 3), codeBurned: burned.length })

  const before = scalar(ctx.db, 'SELECT COUNT(*) FROM lead', [], 0) || 0
  const phone = '00000000000'
  const probeCode = nextCode(ctx.db, 'lead')
  execute(ctx.db, 'INSERT INTO lead(code,name,phone,source,status) VALUES (?,?,?,?,?)', [probeCode, '自检探针·三合测试', phone, '自检', '待跟进'])
  const hit = dbQuery(ctx.db, 'SELECT rowid FROM lead_fts WHERE lead_fts MATCH ?', ['"三合测试"'])
  execute(ctx.db, 'DELETE FROM lead WHERE phone = ?', [phone])
  const after = scalar(ctx.db, 'SELECT COUNT(*) FROM lead', [], 0) || 0
  add('fts5-chinese-trigram', hit.length === 1 && before === after, { hits: hit.length, rowsBefore: before, rowsAfter: after })

  const trig = scalar(
    ctx.db,
    "SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('trg_audit_no_update','trg_audit_no_delete')",
  )
  const rows = scalar(ctx.db, 'SELECT COUNT(*) FROM audit_log', [], 0) || 0
  let blocked = null
  if (rows) {
    try {
      execute(ctx.db, 'UPDATE audit_log SET action = action WHERE id = (SELECT MIN(id) FROM audit_log)')
      blocked = 'not-blocked'
    } catch (exc) {
      blocked = String(exc?.message ?? exc)
    }
  }
  add(
    'audit-append-only',
    trig === 2 && (blocked === null || String(blocked).includes('append-only')),
    { triggers: trig, auditRows: rows, updateAttempt: blocked },
  )

  add('all-pass', results.checks.every(c => c.pass), { failed: results.checks.filter(c => !c.pass).map(c => c.name) })
  return ok(results)
})
