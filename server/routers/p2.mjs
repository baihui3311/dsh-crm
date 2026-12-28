// P2 写入与下推链路：合同 → 订单 → 发货 → 回款。
//
// 口径（PRD 5.6-5.8 / 7.4）：
// - 订单行合计 ≤ 合同金额 − 该合同已下推订单金额（允许多张订单分批下推）
// - 发货数量按订单封顶：订单已发货数量 = SUM(shipment.qty where order_id)
// - 签收回写：订单数量全部签收 → 「已签收」；已发部分 → 「部分发货」；发完未签完 → 「已发货」
// - 回款分期合计 = 合同金额；期次核销累计 ≤ 期次金额；期次核销满 → 「已回款」
// - 合同全部期次「已回款」→ 合同自动置「已回清」
// 单用户版：写操作要求登录，owner 默认当前用户；行级范围沿用 current_user 的 ALL 口径。

import { createRouter } from '../router.mjs'
import { ApiError, audit, jdays, now, ok, paging, toFen, today } from '../common.mjs'
import { execute, query as dbQuery, queryOne, scalar, writeTx } from '../db.mjs'
import { nextCodeOn } from '../codes.mjs'

export const router = createRouter()

// 原版定义但未参与逻辑，忠实保留
const CONTRACT_FLOW = { '待签署': '履行中', '履行中': '已回清' }

function _contractView(db, row) {
  const paid = scalar(db,
    'SELECT IFNULL(SUM(pr.paid_amount_fen),0) FROM payment_record pr JOIN payment_plan pp ON pp.id=pr.plan_id WHERE pp.contract_id=?',
    [row.id], 0)
  const planned = scalar(db, 'SELECT IFNULL(SUM(plan_amount_fen),0) FROM payment_plan WHERE contract_id=?', [row.id], 0)
  const ordered = scalar(db, 'SELECT IFNULL(SUM(amount_fen),0) FROM sales_order WHERE contract_id=?', [row.id], 0)
  const cust = queryOne(db, 'SELECT name FROM customer WHERE id=?', [row.customer_id])
  const opp = row.opportunity_id ? queryOne(db, 'SELECT name,code FROM opportunity WHERE id=?', [row.opportunity_id]) : null
  const out = { ...row }
  Object.assign(out, {
    customerName: cust?.name ?? '—',
    paidFen: paid, plannedFen: planned, orderedFen: ordered,
    oppName: opp?.name ?? null, oppCode: opp?.code ?? null,
  })
  return out
}

function _contractBy(db, cid) {
  const row = queryOne(db, 'SELECT * FROM contract WHERE id=?', [cid])
  if (!row) throw new ApiError('合同不存在', { http: 404 })
  return row
}

function _syncContractPaidStatus(db, cid) {
  // 全部期次已回款 → 合同自动「已回清」。
  const total = scalar(db, 'SELECT COUNT(*) FROM payment_plan WHERE contract_id=?', [cid], 0)
  const done = scalar(db, "SELECT COUNT(*) FROM payment_plan WHERE contract_id=? AND status='已回款'", [cid], 0)
  if (total && total === done) {
    execute(db, "UPDATE contract SET status='已回清', row_version=row_version+1 WHERE id=? AND status<>'已回清'", [cid])
  }
}

router.get('/p2/contracts', async ctx => {
  const user = ctx.user
  const where = ['1=1']
  const params = []
  const kw = ctx.query.kw ?? ''
  const status = ctx.query.status ?? ''
  if (kw) {
    where.push('(k.code LIKE ? OR k.project_name LIKE ? OR c.name LIKE ?)')
    params.push(`%${kw}%`, `%${kw}%`, `%${kw}%`)
  }
  if (status) {
    where.push('k.status=?')
    params.push(status)
  }
  const clause = where.join(' AND ')
  const total = scalar(ctx.db, 'SELECT COUNT(*) FROM contract k JOIN customer c ON c.id=k.customer_id WHERE ' + clause, params, 0)
  const [page, size] = paging(ctx.query)
  const rows = dbQuery(ctx.db,
    'SELECT k.* FROM contract k JOIN customer c ON c.id=k.customer_id WHERE '
    + clause + ' ORDER BY k.created_at DESC LIMIT ? OFFSET ?',
    [...params, size, (page - 1) * size])
  const views = rows.map(r => _contractView(ctx.db, r))
  const counts = dbQuery(ctx.db, 'SELECT status AS status, COUNT(*) AS n FROM contract GROUP BY status')
  return ok({ rows: views, total: total || 0, page, size, statusCounts: counts, scope: user.scope })
})

router.post('/p2/contracts', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const cid = body.customerId
  const name = (body.projectName || '').trim()
  if (!cid || !name) throw new ApiError('客户与项目名必填')
  const amount = toFen(body.amount)
  if (amount <= 0) throw new ApiError('合同金额必须大于 0')
  const oppId = body.opportunityId || null
  if (oppId) {
    const opp = queryOne(ctx.db, 'SELECT id,customer_id,stage FROM opportunity WHERE id=?', [oppId])
    if (!opp) throw new ApiError('关联网商机不存在', { http: 404 })
    if (opp.customer_id !== cid) throw new ApiError('商机的客户与合同客户不一致')
  }
  let code = null
  let newId = null
  writeTx(ctx.db, conn => {
    code = nextCodeOn(conn, 'contract')
    const cur = conn.prepare(
      'INSERT INTO contract(code,opportunity_id,customer_id,project_name,amount_fen,sign_date,deadline,status,owner_id,team_id,created_at,updated_at) '
      + 'VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
    ).run(code, oppId, cid, name, amount, body.signDate || today(),
      body.deadline || null, '待签署', user.id, user.teamId ?? null, now(), now())
    newId = Number(cur.lastInsertRowid)
  })
  audit('新建合同', 'contract', code, { after: { project: name, amount }, user, ip: ctx.ip })
  return ok({ id: newId, code }, '已创建')
})

router.patch('/p2/contracts/:cid', async ctx => {
  const user = ctx.user
  const cid = Number(ctx.params.cid)
  const row = _contractBy(ctx.db, cid)
  const body = ctx.body ?? {}
  const sets = []
  const args = []
  let note = ''
  if (Object.hasOwn(body, 'projectName')) {
    const name = (body.projectName || '').trim()
    if (name) {
      sets.push('project_name=?')
      args.push(name)
    }
  }
  if (Object.hasOwn(body, 'amount')) {
    const amount = toFen(body.amount)
    if (amount > 0 && amount !== row.amount_fen) {
      const ordered = scalar(ctx.db, 'SELECT IFNULL(SUM(amount_fen),0) FROM sales_order WHERE contract_id=?', [cid], 0)
      if (amount < ordered) throw new ApiError('金额不能低于已下推订单合计')
      sets.push('amount_fen=?')
      args.push(amount)
    }
  }
  if (Object.hasOwn(body, 'signDate')) {
    sets.push('sign_date=?')
    args.push(body.signDate || null)
  }
  if (Object.hasOwn(body, 'deadline')) {
    sets.push('deadline=?')
    args.push(body.deadline || null)
  }
  if (Object.hasOwn(body, 'status') && body.status !== row.status) {
    const target = body.status
    if (target === '已回清') {
      const total = scalar(ctx.db, 'SELECT COUNT(*) FROM payment_plan WHERE contract_id=?', [cid], 0)
      const done = scalar(ctx.db, "SELECT COUNT(*) FROM payment_plan WHERE contract_id=? AND status='已回款'", [cid], 0)
      const paid = scalar(ctx.db,
        'SELECT IFNULL(SUM(pr.paid_amount_fen),0) FROM payment_record pr JOIN payment_plan pp ON pp.id=pr.plan_id WHERE pp.contract_id=?',
        [cid], 0)
      if (total && done < total) throw new ApiError('存在未回款期次，不能置「已回清」')
      if (!total && paid < row.amount_fen) throw new ApiError('未设回款分期时，核销合计须覆盖合同金额')
    }
    sets.push('status=?')
    args.push(target)
    note = '推进状态'
  }
  if (!sets.length) return ok(null, '无变更')
  sets.push('updated_at=?')
  sets.push('row_version=row_version+1')
  args.push(now(), cid)
  execute(ctx.db, `UPDATE contract SET ${sets.join(', ')} WHERE id=?`, args)
  audit(note || '编辑合同', 'contract', row.code, { before: { status: row.status }, after: body, user, ip: ctx.ip })
  return ok(null, '已更新')
})

router.delete('/p2/contracts/:cid', async ctx => {
  const user = ctx.user
  const cid = Number(ctx.params.cid)
  const row = _contractBy(ctx.db, cid)
  const orders = scalar(ctx.db, 'SELECT COUNT(*) FROM sales_order WHERE contract_id=?', [cid], 0)
  const plans = scalar(ctx.db, 'SELECT COUNT(*) FROM payment_plan WHERE contract_id=?', [cid], 0)
  if (orders || plans) throw new ApiError('合同已下推订单或存在回款分期，不能删除')
  execute(ctx.db, 'DELETE FROM contract WHERE id=?', [cid])
  audit('删除合同', 'contract', row.code, { before: { project: row.project_name }, user, ip: ctx.ip })
  return ok(null, '已删除')
})

router.post('/p2/contracts/:cid/plans', async ctx => {
  const user = ctx.user
  const cid = Number(ctx.params.cid)
  const row = _contractBy(ctx.db, cid)
  const existed = scalar(ctx.db, 'SELECT COUNT(*) FROM payment_plan WHERE contract_id=?', [cid], 0)
  if (existed) throw new ApiError('该合同已存在回款分期，不能重复生成')
  const body = ctx.body ?? {}
  const plans = body.plans || []
  const rows = []
  let total = 0
  for (const p of plans) {
    const amt = toFen(p?.amount)
    const name = (p?.periodName || '').trim()
    const due = (p?.dueDate || '').trim()
    if (!name || !due || amt <= 0) throw new ApiError('每期需填写期名、金额与到期日')
    rows.push([name, amt, due])
    total += amt
  }
  if (!rows.length) throw new ApiError('请至少填写一期')
  if (total !== row.amount_fen) {
    throw new ApiError(`分期合计须等于合同金额（当前差 ${(Math.abs(total - row.amount_fen) / 100).toFixed(2)} 元）`)
  }
  const codesOut = []
  writeTx(ctx.db, conn => {
    for (const [name, amt, due] of rows) {
      const code = nextCodeOn(conn, 'payment_plan')
      conn.prepare(
        "INSERT INTO payment_plan(code,contract_id,period_name,plan_amount_fen,due_date,status,created_at) VALUES (?,?,?,?,?, '未回款', ?)"
      ).run(code, cid, name, amt, due, now())
      codesOut.push(code)
    }
  })
  audit('生成回款分期', 'contract', row.code, { after: { plans: codesOut, total }, user, ip: ctx.ip })
  return ok({ codes: codesOut }, '已生成')
})


router.post('/p2/plans', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const cid = Number(body.contractId)
  const row = _contractBy(ctx.db, cid)
  const name = (body.periodName || '').trim()
  const amount = toFen(body.amount)
  const due = (body.dueDate || '').trim()
  if (!name || !due) throw new ApiError('期名与到期日必填')
  if (amount <= 0) throw new ApiError('金额必须大于 0')
  const planned = scalar(ctx.db, 'SELECT IFNULL(SUM(plan_amount_fen),0) FROM payment_plan WHERE contract_id=?', [cid], 0)
  if (planned + amount > row.amount_fen) {
    const remain = ((row.amount_fen - planned) / 100).toFixed(2)
    throw new ApiError(`分期合计超出合同金额（剩余可分期 ${remain} 元）`)
  }
  let code = ''
  writeTx(ctx.db, conn => {
    code = nextCodeOn(conn, 'payment_plan')
    conn.prepare(
      "INSERT INTO payment_plan(code,contract_id,period_name,plan_amount_fen,due_date,status,created_at) VALUES (?,?,?,?,?, '未回款', ?)"
    ).run(code, cid, name, amount, due, now())
  })
  audit('新增回款分期', 'payment_plan', code, { after: { contract: row.code, amount }, user, ip: ctx.ip })
  return ok({ code }, '已新增')
})

router.get('/p2/orders', async ctx => {
  const user = ctx.user
  const where = ['1=1']
  const params = []
  const kw = ctx.query.kw ?? ''
  const status = ctx.query.status ?? ''
  if (kw) {
    where.push('(o.code LIKE ? OR k.project_name LIKE ?)')
    params.push(`%${kw}%`, `%${kw}%`)
  }
  if (status) {
    where.push('o.status=?')
    params.push(status)
  }
  const clause = where.join(' AND ')
  const total = scalar(ctx.db,
    'SELECT COUNT(*) FROM sales_order o JOIN contract k ON k.id=o.contract_id WHERE ' + clause, params, 0)
  const [page, size] = paging(ctx.query)
  const rows = dbQuery(ctx.db,
    'SELECT o.*, k.code AS contract_code, k.project_name, c.name AS customerName FROM sales_order o '
    + 'JOIN contract k ON k.id=o.contract_id JOIN customer c ON c.id=o.customer_id WHERE '
    + clause + ' ORDER BY o.created_at DESC LIMIT ? OFFSET ?',
    [...params, size, (page - 1) * size])
  const counts = dbQuery(ctx.db, 'SELECT status AS status, COUNT(*) AS n FROM sales_order GROUP BY status')
  for (const r of rows) {
    const ordered = scalar(ctx.db, 'SELECT IFNULL(SUM(qty),0) FROM order_line WHERE order_id=?', [r.id], 0)
    const shipped = scalar(ctx.db, 'SELECT IFNULL(SUM(qty),0) FROM shipment WHERE order_id=?', [r.id], 0)
    const lines = dbQuery(ctx.db, 'SELECT product,qty,unit_price_fen,amount_fen FROM order_line WHERE order_id=?', [r.id])
    Object.assign(r, { orderedQty: ordered, shippedQty: shipped, lines })
  }
  return ok({ rows, total: total || 0, page, size, statusCounts: counts, scope: user.scope })
})

function _orderPushable(db, contractId) {
  const row = _contractBy(db, contractId)
  const ordered = scalar(db, 'SELECT IFNULL(SUM(amount_fen),0) FROM sales_order WHERE contract_id=?', [contractId], 0)
  return row.amount_fen - ordered
}

router.get('/p2/contracts/:cid/pushable', async ctx => {
  // 原版 auth.current_user(request) 仅做登录校验；引擎已统一注入 ctx.user
  const cid = Number(ctx.params.cid)
  return ok({ pushableFen: _orderPushable(ctx.db, cid) })
})

router.post('/p2/orders', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const cid = body.contractId
  const row = _contractBy(ctx.db, cid)
  const lines = []
  for (const ln of body.lines || []) {
    const product = (ln?.product || '').trim()
    const qty = Math.trunc(Number(ln?.qty ?? 0)) || 0
    const price = toFen(ln?.price)
    if (product && qty > 0) lines.push([product, qty, price, qty * price])
  }
  if (!lines.length) throw new ApiError('请至少填写一行商品（产品、数量）')
  const total = lines.reduce((sum, ln) => sum + ln[3], 0)
  const pushable = _orderPushable(ctx.db, cid)
  if (total > pushable) {
    throw new ApiError(`订单行合计超出合同可下推余额（余 ${(pushable / 100).toFixed(2)} 元）`)
  }
  let code = null
  let oid = null
  writeTx(ctx.db, conn => {
    code = nextCodeOn(conn, 'sales_order')
    const cur = conn.prepare(
      'INSERT INTO sales_order(code,contract_id,customer_id,amount_fen,status,owner_id,created_at,updated_at) '
      + 'VALUES (?,?,?,?,?,?,?,?)'
    ).run(code, cid, row.customer_id, total, '待发货', user.id, now(), now())
    oid = Number(cur.lastInsertRowid)
    for (const [product, qty, price, amt] of lines) {
      conn.prepare('INSERT INTO order_line(order_id,product,qty,unit_price_fen,amount_fen) VALUES (?,?,?,?,?)')
        .run(oid, product, qty, price, amt)
    }
  })
  audit('合同下推订单', 'sales_order', code,
    { after: { contract: row.code, total, lines: lines.length }, user, ip: ctx.ip })
  return ok({ id: oid, code, amountFen: total }, '已下推')
})

function _syncOrderShipStatus(db, oid) {
  const ordered = scalar(db, 'SELECT IFNULL(SUM(qty),0) FROM order_line WHERE order_id=?', [oid], 0)
  const shipped = scalar(db, 'SELECT IFNULL(SUM(qty),0) FROM shipment WHERE order_id=?', [oid], 0)
  const signed = scalar(db, "SELECT IFNULL(SUM(qty),0) FROM shipment WHERE order_id=? AND status='已签收'", [oid], 0)
  let status = '待发货'
  if (signed && signed >= ordered && ordered > 0) status = '已签收'
  else if (shipped && shipped >= ordered) status = '已发货'
  else if (shipped > 0) status = '部分发货'
  execute(db, 'UPDATE sales_order SET status=?, updated_at=? WHERE id=?', [status, now(), oid])
}

router.post('/p2/orders/:oid/ship', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const oid = Number(ctx.params.oid)
  const order = queryOne(ctx.db, 'SELECT * FROM sales_order WHERE id=?', [oid])
  if (!order) throw new ApiError('订单不存在', { http: 404 })
  const ordered = scalar(ctx.db, 'SELECT IFNULL(SUM(qty),0) FROM order_line WHERE order_id=?', [oid], 0)
  const shipped = scalar(ctx.db, 'SELECT IFNULL(SUM(qty),0) FROM shipment WHERE order_id=?', [oid], 0)
  const qty = Math.trunc(Number(body.qty ?? 0)) || 0
  const remain = ordered - shipped
  if (qty <= 0) throw new ApiError('发货数量必须大于 0')
  if (qty > remain) throw new ApiError(`发货数量超出订单可发余量（余 ${remain}）`)
  const logistics = (body.logistics || '').trim() || null
  let code = null
  let newSid = null
  writeTx(ctx.db, conn => {
    code = nextCodeOn(conn, 'shipment')
    const cur = conn.prepare(
      'INSERT INTO shipment(code,so_code,order_id,qty,logistics,tracking_no,status,operator_id,created_at) '
      + "VALUES (?,?,?,?,?,?, '已发货', ?, ?)"
    ).run(code, order.code, oid, qty, logistics, (body.trackingNo || '').trim() || null, user.id, now())
    newSid = Number(cur.lastInsertRowid)
  })
  _syncOrderShipStatus(ctx.db, oid)
  audit('订单发货', 'shipment', code, { after: { order: order.code, qty }, user, ip: ctx.ip })
  return ok({ id: newSid, code }, '已发货')
})

router.get('/p2/shipments', async ctx => {
  const user = ctx.user
  const where = ['1=1']
  const params = []
  const kw = ctx.query.kw ?? ''
  const status = ctx.query.status ?? ''
  if (kw) {
    where.push('(s.code LIKE ? OR s.so_code LIKE ?)')
    params.push(`%${kw}%`, `%${kw}%`)
  }
  if (status) {
    where.push('s.status=?')
    params.push(status)
  }
  const clause = where.join(' AND ')
  const total = scalar(ctx.db, 'SELECT COUNT(*) FROM shipment s WHERE ' + clause, params, 0)
  const [page, size] = paging(ctx.query)
  const rows = dbQuery(ctx.db,
    'SELECT s.*, k.project_name FROM shipment s '
    + 'LEFT JOIN sales_order o ON o.id=s.order_id LEFT JOIN contract k ON k.id=o.contract_id WHERE '
    + clause + ' ORDER BY s.created_at DESC LIMIT ? OFFSET ?',
    [...params, size, (page - 1) * size])
  const counts = dbQuery(ctx.db, 'SELECT status AS status, COUNT(*) AS n FROM shipment GROUP BY status')
  return ok({ rows, total: total || 0, page, size, statusCounts: counts, scope: user.scope })
})

router.post('/p2/shipments/:sid/sign', async ctx => {
  const user = ctx.user
  const sid = Number(ctx.params.sid)
  const row = queryOne(ctx.db, 'SELECT * FROM shipment WHERE id=?', [sid])
  if (!row) throw new ApiError('发货单不存在', { http: 404 })
  if (row.status === '已签收') return ok(null, '已签收，无需重复操作')
  execute(ctx.db, "UPDATE shipment SET status='已签收', signed_at=? WHERE id=?", [now(), sid])
  if (row.order_id) _syncOrderShipStatus(ctx.db, row.order_id)
  audit('发货签收', 'shipment', row.code, { user, ip: ctx.ip })
  return ok(null, '已签收')
})

router.get('/p2/payments', async ctx => {
  const user = ctx.user
  const where = ['1=1']
  const params = []
  const kw = ctx.query.kw ?? ''
  const status = ctx.query.status ?? ''
  if (kw) {
    where.push('(p.code LIKE ? OR k.project_name LIKE ? OR c.name LIKE ?)')
    params.push(`%${kw}%`, `%${kw}%`, `%${kw}%`)
  }
  if (status) {
    where.push('p.status=?')
    params.push(status)
  }
  const clause = where.join(' AND ')
  const total = scalar(ctx.db,
    'SELECT COUNT(*) FROM payment_plan p JOIN contract k ON k.id=p.contract_id JOIN customer c ON c.id=k.customer_id WHERE '
    + clause, params, 0)
  const [page, size] = paging(ctx.query)
  const rows = dbQuery(ctx.db,
    'SELECT p.*, k.code AS contract_code, k.project_name, k.deadline, c.name AS customerName FROM payment_plan p '
    + 'JOIN contract k ON k.id=p.contract_id JOIN customer c ON c.id=k.customer_id WHERE '
    + clause + ' ORDER BY p.due_date ASC LIMIT ? OFFSET ?',
    [...params, size, (page - 1) * size])
  const counts = dbQuery(ctx.db, 'SELECT status AS status, COUNT(*) AS n FROM payment_plan GROUP BY status')
  const todayStr = today()
  for (const r of rows) {
    const paid = scalar(ctx.db, 'SELECT IFNULL(SUM(paid_amount_fen),0) FROM payment_record WHERE plan_id=?', [r.id], 0)
    r.paidFen = paid
    r.remainFen = Math.max(0, r.plan_amount_fen - paid)
    r.overdueDays = r.status !== '已回款' && jdays(r.due_date, todayStr) > 0 ? jdays(r.due_date, todayStr) : 0
  }
  return ok({ rows, total: total || 0, page, size, statusCounts: counts, scope: user.scope })
})

router.post('/p2/plans/:pid/writeoff', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const pid = Number(ctx.params.pid)
  const plan = queryOne(ctx.db, 'SELECT * FROM payment_plan WHERE id=?', [pid])
  if (!plan) throw new ApiError('回款期次不存在', { http: 404 })
  const paid = scalar(ctx.db, 'SELECT IFNULL(SUM(paid_amount_fen),0) FROM payment_record WHERE plan_id=?', [pid], 0)
  const remain = plan.plan_amount_fen - paid
  const amount = toFen(body.amount)
  if (amount <= 0) throw new ApiError('核销金额必须大于 0')
  if (amount > remain) throw new ApiError(`核销金额超出本期剩余（剩 ${(remain / 100).toFixed(2)} 元）`)
  const paidDate = (body.paidDate || '').trim() || today()
  const method = (body.method || '').trim() || null
  const contract = queryOne(ctx.db, 'SELECT * FROM contract WHERE id=?', [plan.contract_id])
  let code = null
  writeTx(ctx.db, conn => {
    code = nextCodeOn(conn, 'payment_record')
    conn.prepare(
      'INSERT INTO payment_record(code,plan_id,paid_amount_fen,paid_date,method,operator_id,created_at) VALUES (?,?,?,?,?,?,?)'
    ).run(code, pid, amount, paidDate, method, user.id, now())
    if (paid + amount >= plan.plan_amount_fen) {
      conn.prepare("UPDATE payment_plan SET status='已回款' WHERE id=?").run(pid)
    }
  })
  _syncContractPaidStatus(ctx.db, plan.contract_id)
  audit('回款核销', 'payment_record', code,
    { after: { plan: plan.code, amount, contract: contract?.code ?? null }, user, ip: ctx.ip })
  const done = paid + amount >= plan.plan_amount_fen
  return ok({ code, planClosed: done }, '已核销')
})
