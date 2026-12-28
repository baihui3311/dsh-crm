// 工作台：KPI、今日待办、漏斗（PRD 5.1）。
// 移植自 server/routers/dashboard.py（忠实移植，不优化不省略）。

import { createRouter } from '../router.mjs'
import { ok } from '../common.mjs'
import { query as dbQuery, scalar } from '../db.mjs'
import { scopeSql } from '../auth.mjs'

export const router = createRouter()

// Python round(x, 1) 的 JS 等价（本库统一 Math.round 口径，见 routers/ai.mjs）
const round1 = v => Math.round(v * 10) / 10

function scopeWhere(user, owner = 'owner_id', team = 'team_id') {
  const [cond, args] = scopeSql(user, owner, team)
  return [cond ? ' AND ' + cond : '', args]
}

router.get('/dashboard', async ctx => {
  const user = ctx.user

  const [lw, la] = scopeWhere(user)
  const [ow, oa] = scopeWhere(user)
  const [cw, ca] = scopeWhere(user)

  const newLeads = scalar(ctx.db, `SELECT COUNT(*) FROM lead WHERE created_at >= date('now','start of month')${lw}`, la, 0)
  const holding = scalar(ctx.db, `SELECT COUNT(*) FROM lead WHERE owner_id IS NOT NULL AND status IN ('待跟进','跟进中')${lw}`, la, 0)
  const pool = scalar(ctx.db, 'SELECT COUNT(*) FROM lead WHERE owner_id IS NULL', [], 0)
  const pipeline = scalar(ctx.db, `SELECT IFNULL(SUM(amount_fen),0) FROM opportunity WHERE stage NOT IN ('已赢单','已输单')${ow}`, oa, 0)
  const wins = scalar(ctx.db, `SELECT COUNT(*) FROM opportunity WHERE stage='已赢单'${ow}`, oa, 0) || 0
  const loss = scalar(ctx.db, `SELECT COUNT(*) FROM opportunity WHERE stage='已输单'${ow}`, oa, 0) || 0
  const winRate = wins + loss ? round1((wins * 100) / (wins + loss)) : 0
  const wonAmount = scalar(ctx.db, `SELECT IFNULL(SUM(COALESCE(win_amount_fen, amount_fen)),0) FROM opportunity WHERE stage='已赢单'${ow}`, oa, 0)

  const overdue = dbQuery(
    ctx.db,
    `SELECT p.code,p.due_date,p.plan_amount_fen,k.code AS contract,c.name AS customer,
            CAST(julianday(date('now','localtime')) - julianday(p.due_date) AS INTEGER) AS days
     FROM payment_plan p JOIN contract k ON k.id=p.contract_id JOIN customer c ON c.id=k.customer_id
     WHERE p.due_date < date('now','localtime') AND p.status <> '已回款'${cw.replaceAll('owner_id', 'k.owner_id')}
     ORDER BY p.due_date`,
    ca,
  )
  const unsigned = dbQuery(
    ctx.db,
    `SELECT code,project_name,amount_fen,customer_id FROM contract WHERE status='待签署'${cw}`,
    ca,
  )
  const todos = dbQuery(ctx.db, 'SELECT * FROM todo WHERE done=0 AND (owner_id = ? OR owner_id IS NULL) ORDER BY due_at', [user.id])

  const funnel = dbQuery(
    ctx.db,
    `SELECT stage, COUNT(*) n, IFNULL(SUM(amount_fen),0) amount FROM opportunity WHERE 1=1${ow} GROUP BY stage`,
    oa,
  )
  const stageOrder = dbQuery(ctx.db, 'SELECT name FROM opp_stage ORDER BY seq').map(r => r.name)
  const byStage = Object.fromEntries(funnel.map(f => [f.stage, f]))
  const funnelRows = stageOrder.map(s => ({ stage: s, n: byStage[s]?.n ?? 0, amount: byStage[s]?.amount ?? 0 }))

  return ok({
    kpi: {
      newLeads,
      holding,
      pool: pool || 0,
      pipeline,
      wonAmount,
      winRate,
      wins,
      loss,
      overdueCount: overdue.length,
      overdueAmount: overdue.reduce((s, p) => s + (p.plan_amount_fen || 0), 0),
      unsignedCount: unsigned.length,
      todoCount: todos.length + overdue.length + unsigned.length,
    },
    todos,
    overdue,
    unsigned,
    funnel: funnelRows,
    scope: user.scope,
  })
})
