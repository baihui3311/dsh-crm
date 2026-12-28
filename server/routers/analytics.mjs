// 数据分析：漏斗、趋势、排行（PRD 5.8 / 7.1 / 7.2）。
// 移植自 server/routers/analytics.py（忠实移植，不优化不省略）。

import { createRouter } from '../router.mjs'
import { ok } from '../common.mjs'
import { query as dbQuery } from '../db.mjs'
import { scopeSql } from '../auth.mjs'

export const router = createRouter()

// Python round(x, 1) 的 JS 等价（本库统一 Math.round 口径，见 routers/ai.mjs）
const round1 = v => Math.round(v * 10) / 10

// FastAPI int 参数口径：非法值在本契约无 422 形态，归 0（对齐 routers/ai.mjs 的 intParam 约定）
function intParam(v) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

function where(user, owner = 'owner_id', team = 'team_id') {
  const [cond, args] = scopeSql(user, owner, team)
  return [cond ? ' AND ' + cond : '', args]
}

router.get('/analytics', async ctx => {
  const user = ctx.user
  const [ow, oa] = where(user)
  const [lw, la] = where(user)
  const months = Math.max(2, Math.min(12, ctx.query.months == null || ctx.query.months === '' ? 6 : intParam(ctx.query.months)))

  const stages = dbQuery(ctx.db, 'SELECT name FROM opp_stage ORDER BY seq').map(r => r.name)
  // 漏斗：按 stage_log 统计「到达过该阶段」的去重商机数（PRD 7.1），转化率 = 到达下一阶段 / 到达本阶段
  const ow2 = ow.replaceAll('owner_id', 'o.owner_id')
  const cnt = dbQuery(
    ctx.db,
    `SELECT g.to_stage AS stage, COUNT(DISTINCT g.opportunity_id) AS n FROM stage_log g JOIN opportunity o ON o.id = g.opportunity_id WHERE 1=1${ow2} GROUP BY g.to_stage`,
    oa,
  )
  const amt = dbQuery(
    ctx.db,
    `SELECT t.to_stage AS stage, IFNULL(SUM(o.amount_fen),0) AS amount FROM
       (SELECT DISTINCT opportunity_id, to_stage FROM stage_log) t JOIN opportunity o ON o.id = t.opportunity_id
      WHERE 1=1${ow2} GROUP BY t.to_stage`,
    oa,
  )
  const nmap = Object.fromEntries(cnt.map(r => [r.stage, r.n]))
  const amap = Object.fromEntries(amt.map(r => [r.stage, r.amount]))
  const reached = stages.map(s => ({ stage: s, reached: nmap[s] ?? 0, amount: amap[s] ?? 0 }))
  for (let i = 0; i < reached.length - 1; i++) {
    const cur = reached[i].reached
    const nxt = reached[i + 1].reached
    reached[i].rate = cur ? round1((nxt * 100) / cur) : 0
  }
  if (reached.length) reached[reached.length - 1].rate = null

  const trend = dbQuery(
    ctx.db,
    `SELECT strftime('%Y-%m', created_at) m, COUNT(*) n FROM lead WHERE 1=1${lw} GROUP BY m ORDER BY m DESC LIMIT ?`,
    [...la, months],
  )
  const wins = dbQuery(
    ctx.db,
    `SELECT strftime('%Y-%m', updated_at) m, COUNT(*) n, IFNULL(SUM(COALESCE(win_amount_fen, amount_fen)),0) amount
     FROM opportunity WHERE stage='已赢单'${ow} GROUP BY m ORDER BY m DESC LIMIT ?`,
    [...oa, months],
  )
  const monthsAxis = [...new Set([...trend.map(t => t.m), ...wins.map(w => w.m)])].sort()
  const tmap = Object.fromEntries(trend.map(t => [t.m, t.n]))
  const wmap = Object.fromEntries(wins.map(w => [w.m, w]))
  const series = monthsAxis.map(m => ({ month: m, leads: tmap[m] ?? 0, won: wmap[m]?.n ?? 0, wonAmount: wmap[m]?.amount ?? 0 }))

  const owners = dbQuery(
    ctx.db,
    `SELECT u.id, u.name,
            COUNT(o.id) opps,
            IFNULL(SUM(CASE WHEN o.stage NOT IN ('已赢单','已输单') THEN o.amount_fen ELSE 0 END),0) pipeline,
            SUM(CASE WHEN o.stage='已赢单' THEN 1 ELSE 0 END) wins,
            SUM(CASE WHEN o.stage='已输单' THEN 1 ELSE 0 END) loss,
            IFNULL(SUM(CASE WHEN o.stage='已赢单' THEN COALESCE(o.win_amount_fen,o.amount_fen) ELSE 0 END),0) wonAmount
     FROM sys_user u LEFT JOIN opportunity o ON o.owner_id = u.id
     WHERE 1=1${ow.replaceAll('owner_id', 'u.id')}
     GROUP BY u.id ORDER BY wonAmount DESC, pipeline DESC`,
    oa,
  )
  for (const o of owners) {
    const decided = (o.wins || 0) + (o.loss || 0)
    o.winRate = decided ? round1(((o.wins || 0) * 100) / decided) : null
  }

  return ok({ funnel: reached, series, ranking: owners, scope: user.scope })
})
