// 公海池：认领、分配、回收扫描（PRD 5.3 / 7.3）。
// 由 Python 版 server/routers/pool.py 忠实移植；业务逻辑、参数口径与错误文案保持一致。

import { query as dbQuery, queryOne, scalar, writeTx, getDefaultDb, dbNow } from '../db.mjs'
import { ApiError, ok, audit, today } from '../common.mjs'
import { requireAdmin } from '../auth.mjs'
import { nextCodeOn } from '../codes.mjs'
import { createRouter } from '../router.mjs'

export const router = createRouter()

// date.today() + timedelta(days=n) 的本地日期等价实现
function plusDays(n) {
  const [y, m, d] = today().split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  const p = x => String(x).padStart(2, '0')
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`
}

// Python quota(user)：认领额度（user 参数原版未用，保留形参对齐签名）
function quota(db, user) {
  const row = queryOne(db, "SELECT value FROM sys_param WHERE key = 'claim_quota'")
  return row ? Number(row.value) : 20
}

function holding(db, userId) {
  return scalar(db, 'SELECT COUNT(*) FROM lead WHERE owner_id = ?', [userId], 0) || 0
}

router.get('/pool', async ctx => {
  const { user, db } = ctx
  const query = ctx.query
  const where = ['owner_id IS NULL']
  const params = []
  if (query.kw) {
    where.push('(name LIKE ? OR phone LIKE ?)')
    params.push(`%${query.kw}%`, `%${query.kw}%`)
  }
  if (query.source) {
    where.push('source = ?')
    params.push(query.source)
  }
  const clause = where.join(' AND ')
  const total = scalar(db, `SELECT COUNT(*) FROM lead WHERE ${clause}`, params, 0) || 0
  let page = Number.parseInt(query.page ?? '1', 10)
  if (!Number.isFinite(page)) page = 1
  let size = Number.parseInt(query.size ?? '20', 10)
  if (!Number.isFinite(size)) size = 20
  const offset = (Math.max(1, page) - 1) * size
  const rows = dbQuery(
    db,
    `SELECT *, CAST(julianday(date('now','localtime')) - julianday(COALESCE(pool_in_at, created_at)) AS INTEGER) AS poolDays FROM lead WHERE ${clause} ORDER BY pool_in_at DESC LIMIT ? OFFSET ?`,
    [...params, size, offset],
  )
  const q = quota(db, user)
  return ok({
    rows,
    total,
    page,
    size,
    mine: { holding: holding(db, user.id), quota: q, left: Math.max(0, q - holding(db, user.id)) },
    stats: {
      today: scalar(db, "SELECT COUNT(*) FROM lead WHERE owner_id IS NULL AND date(pool_in_at) = date('now','localtime')", [], 0) || 0,
      avgDays: scalar(
        db,
        "SELECT CAST(IFNULL(AVG(julianday(date('now','localtime')) - julianday(COALESCE(pool_in_at, created_at))), 0) AS INTEGER) FROM lead WHERE owner_id IS NULL",
        [],
        0,
      ) || 0,
      byReason: dbQuery(db, "SELECT COALESCE(pool_reason,'未记录') AS reason, COUNT(*) AS n FROM lead WHERE owner_id IS NULL GROUP BY pool_reason ORDER BY n DESC"),
    },
  })
})

router.post('/pool/claim', async ctx => {
  // 批量认领：单事务内原子校验额度，超限整批拦截（PRD 7.3）
  const { user, db, body } = ctx
  const ids = (body?.ids ?? []).filter(i => String(i).trim()).map(i => Number(i))
  if (!ids.length) throw new ApiError('请选择要认领的线索')
  const limit = quota(db, user)
  const protect = String(scalar(db, "SELECT value FROM sys_param WHERE key='protect_days'", [], '7') || '7')
  const ts = dbNow()
  const claimed = writeTx(db, c => {
    const held = Number(scalar(c, 'SELECT COUNT(*) FROM lead WHERE owner_id = ?', [user.id], 0))
    const rows = dbQuery(c, `SELECT id,code,name FROM lead WHERE id IN (${ids.map(() => '?').join(',')}) AND owner_id IS NULL`, ids)
    if (rows.length !== ids.length) {
      throw new ApiError('部分线索已被他人认领，请刷新后重试', { code: 409, http: 409 })
    }
    if (held + rows.length > limit) {
      throw new ApiError(`认领后在持 ${held + rows.length} 条，超出上限 ${limit} 条：本次整批未执行`)
    }
    const until = plusDays(Number(protect))
    for (const r of rows) {
      c.prepare("UPDATE lead SET owner_id=?, team_id=(SELECT team_id FROM sys_user WHERE id=?), status='跟进中', protect_until=?, pool_reason=NULL, pool_in_at=NULL, updated_at=?, row_version = row_version + 1 WHERE id = ?")
        .run(user.id, user.id, until, ts, r.id)
      c.prepare("INSERT INTO pool_flow(lead_id,action,to_owner_id,reason,acted_at,operator_id) VALUES (?, '认领', ?, ?, ?, ?)")
        .run(r.id, user.id, `保护期至 ${until}`, ts, user.id)
    }
    return rows
  })
  audit('公海认领', 'lead', claimed.map(r => r.code).join(','), { after: { count: claimed.length }, user: ctx.user, ip: ctx.ip })
  return ok({ claimed: claimed.length, holding: holding(db, user.id), quota: limit }, `已认领 ${claimed.length} 条`)
})

router.post('/pool/assign', async ctx => {
  const { user, db, body } = ctx
  if (user.role === 'rep') throw new ApiError('仅管理员或经理可分配', { http: 403 })
  const ids = (body?.ids ?? []).map(i => Number(i))
  const to = Number(body?.ownerId || 0)
  const target = queryOne(db, 'SELECT id,name,team_id,active FROM sys_user WHERE id = ?', [to])
  if (!ids.length || !target || !target.active) throw new ApiError('请选择线索与有效的接收人')
  if (user.scope === 'TEAM' && target.team_id !== user.teamId) throw new ApiError('只能分配给本团队成员', { http: 403 })
  const ts = dbNow()
  const protect = String(scalar(db, "SELECT value FROM sys_param WHERE key='protect_days'", [], '7') || '7')
  const until = plusDays(Number(protect))
  const assigned = writeTx(db, c => {
    const rows = dbQuery(c, `SELECT id,code,owner_id FROM lead WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
    for (const r of rows) {
      c.prepare("UPDATE lead SET owner_id=?, team_id=?, status='跟进中', protect_until=?, pool_in_at=NULL, pool_reason=NULL, updated_at=?, row_version = row_version + 1 WHERE id = ?")
        .run(to, target.team_id, until, ts, r.id)
      c.prepare("INSERT INTO pool_flow(lead_id,action,from_owner_id,to_owner_id,reason,acted_at,operator_id) VALUES (?, '分配', ?, ?, ?, ?, ?)")
        .run(r.id, r.owner_id, to, `管理员分配 · 保护期至 ${until}`, ts, user.id)
    }
    return rows
  })
  audit('公海分配', 'lead', assigned.map(r => r.code).join(','), { after: { to: target.name }, user: ctx.user, ip: ctx.ip })
  return ok({ assigned: assigned.length }, `已分配 ${assigned.length} 条给 ${target.name}`)
})

// 回收扫描：在持超期且不在保护期的线索掉入公海（PRD 7.3）。
// Python 版为模块级函数、经 scheduler.register 挂到定时任务；此处默认用引擎注册的默认连接。
export function recycleScan() {
  const db = getDefaultDb()
  const days = Number(scalar(db, "SELECT value FROM sys_param WHERE key='recycle_days'", [], '14') || 14)
  const ts = dbNow()
  return writeTx(db, c => {
    const rows = dbQuery(
      c,
      `SELECT id,code,name,owner_id FROM lead
       WHERE owner_id IS NOT NULL AND status IN ('待跟进','跟进中')
         AND COALESCE(next_follow_date, date(last_follow_at,'+' || ? || ' days')) < date('now','localtime')
         AND (protect_until IS NULL OR protect_until < date('now','localtime'))`,
      [days],
    )
    const batch = rows.length ? nextCodeOn(c, 'recycle') : null
    for (const r of rows) {
      c.prepare("UPDATE lead SET owner_id=NULL, team_id=NULL, status='已入公海', pool_in_at=?, pool_reason=?, updated_at=?, row_version = row_version + 1 WHERE id = ?")
        .run(ts, `超期 ${days} 天未跟进`, ts, r.id)
      c.prepare("INSERT INTO pool_flow(lead_id,action,from_owner_id,reason,batch_no,acted_at) VALUES (?, '回收', ?, ?, ?, ?)")
        .run(r.id, r.owner_id, `超期 ${days} 天未跟进`, batch, ts)
    }
    if (batch) {
      c.prepare("INSERT INTO batch_run(code,kind,total,ok,failed,detail) VALUES (?, '回收', ?, ?, 0, ?)")
        .run(batch, rows.length, rows.length, '自动回收扫描')
      c.prepare('INSERT INTO audit_log(obj_type,obj_id,action,after_value,acted_at) VALUES (?,?,?,?,?)')
        .run('batch_run', batch, '回收扫描', `掉池 ${rows.length} 条`, ts)
    }
    return { hit: rows.length, batch: null }
  })
}

router.post('/pool/recycle', async ctx => {
  const { user, db } = ctx
  requireAdmin(user)
  const days = Number(scalar(db, "SELECT value FROM sys_param WHERE key='recycle_days'", [], '14') || 14)
  const rows = dbQuery(
    db,
    `SELECT id,code,name FROM lead WHERE owner_id IS NOT NULL AND status IN ('待跟进','跟进中')
     AND COALESCE(next_follow_date, date(last_follow_at,'+' || ? || ' days')) < date('now','localtime')
     AND (protect_until IS NULL OR protect_until < date('now','localtime'))`,
    [days],
  )
  recycleScan()
  audit('手动回收扫描', 'pool', String(rows.length), { after: { hit: rows.length }, user: ctx.user, ip: ctx.ip })
  return ok({ hit: rows.length, rows }, `命中 ${rows.length} 条，已掉入公海`)
})

// Python 版在模块导入时执行 scheduler.register("recycle_scan", "recycle_scan_cron", recycle_scan, "02:00")；
// Node 侧 scheduler 实例由 engine 创建，装载路由后调用本钩子完成等价接线。
export function registerSchedulerJobs(scheduler) {
  scheduler.register('recycle_scan', 'recycle_scan_cron', recycleScan, '02:00')
}
