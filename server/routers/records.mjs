// 各业务模块的只读列表骨架：统一走数据范围过滤 + 服务端分页。
// 由 Python 版 server/routers/records.py 忠实移植。
//
// W1 只提供读接口与计数（表已建好，写入接口在 W2-W5 逐模块补齐），
// 这样前端导航可以直接对接真实 API，而不是等所有模块做完才联调。

import { query as dbQuery, scalar } from '../db.mjs'
import { ApiError, ok, paging } from '../common.mjs'
import { scopeSql } from '../auth.mjs'
import { createRouter } from '../router.mjs'

export const router = createRouter()

const MODULES = {
  leads: { table: 'lead', owner: 'owner_id', team: 'team_id', order: 'updated_at DESC', like: ['name', 'phone', 'contact_name'], status: 'status' },
  pool: { table: 'lead', owner: 'owner_id', team: null, order: 'pool_in_at DESC', like: ['name', 'phone'], status: 'status', extra: 'owner_id IS NULL' },
  customers: { table: 'customer', owner: 'owner_id', team: 'team_id', order: 'updated_at DESC', like: ['name'], status: 'status' },
  opportunities: { table: 'opportunity', owner: 'owner_id', team: 'team_id', order: 'updated_at DESC', like: ['name', 'code'], status: 'stage' },
  contracts: { table: 'contract', owner: 'owner_id', team: 'team_id', order: 'created_at DESC', like: ['code', 'project_name'], status: 'status' },
  orders: { table: 'sales_order', owner: 'owner_id', team: null, order: 'created_at DESC', like: ['code'], status: 'status' },
  shipments: { table: 'shipment', owner: 'operator_id', team: null, order: 'created_at DESC', like: ['code', 'so_code'], status: 'status' },
  payments: { table: 'payment_plan', owner: '(SELECT c.owner_id FROM contract c WHERE c.id = payment_plan.contract_id)', team: null, order: 'due_date', like: ['code'], status: 'status' },
  follows: { table: 'follow_up', owner: 'operator_id', team: null, order: 'follow_at DESC', like: ['content'], status: null },
  todos: { table: 'todo', owner: 'owner_id', team: null, order: 'created_at DESC', like: ['title'], status: null },
  contacts: { table: 'contact', owner: '(SELECT c.owner_id FROM customer c WHERE c.id = contact.customer_id)', team: '(SELECT c.team_id FROM customer c WHERE c.id = contact.customer_id)', order: 'id DESC', like: ['name', 'phone', 'title'], status: null },
  imports: { table: 'batch_run', owner: 'operator_id', team: null, order: 'id DESC', like: ['code', 'detail'], status: 'kind' },
}

router.get('/records/:module', async ctx => {
  const cfg = MODULES[ctx.params.module]
  if (!cfg) throw new ApiError(`未定义的模块：${ctx.params.module}`, { http: 404 })
  const { user, db } = ctx
  const query = ctx.query
  const where = ['1=1']
  const params = []
  const [cond, args] = scopeSql(user, cfg.owner, cfg.team)
  if (cond) {
    where.push(cond)
    params.push(...args)
  }
  if (cfg.extra) where.push(cfg.extra)
  if (query.kw) {
    const likes = cfg.like.map(col => `${col} LIKE ?`).join(' OR ')
    where.push(`(${likes})`)
    params.push(...cfg.like.map(() => `%${query.kw}%`))
  }
  const baseClause = where.join(' AND ')
  const baseParams = [...params]
  if (query.status && cfg.status) {
    where.push(`${cfg.status} = ?`)
    params.push(query.status)
  }
  const clause = where.join(' AND ')
  const total = scalar(db, `SELECT COUNT(*) FROM ${cfg.table} WHERE ${clause}`, params, 0)
  const [page, size] = paging(query)
  const rows = dbQuery(
    db,
    `SELECT * FROM ${cfg.table} WHERE ${clause} ORDER BY ${cfg.order} LIMIT ? OFFSET ?`,
    [...params, size, (page - 1) * size],
  )
  // 状态计数按数据范围与关键词统计，不受当前 status 筛选影响，否则选中某状态后其余计数会归零
  const counts = cfg.status
    ? dbQuery(db, `SELECT ${cfg.status} AS status, COUNT(*) AS n FROM ${cfg.table} WHERE ${baseClause} GROUP BY ${cfg.status}`, baseParams)
    : []
  if (ctx.params.module === 'imports') {
    const names = {}
    for (const r of dbQuery(db, 'SELECT id,name FROM sys_user')) names[r.id] = r.name
    for (const r of rows) r.operatorName = names[r.operator_id] || '系统'
  }
  return ok({ rows, total: total || 0, page, size, statusCounts: counts, scope: user.scope })
})
