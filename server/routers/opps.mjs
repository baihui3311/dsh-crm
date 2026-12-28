// 商机：阶段推进（相邻校验）、输单闭环、成交录入（PRD 5.5 / 6.1）。

import { createRouter } from '../router.mjs'
import { ApiError, audit, now, ok, paging, toFen, toWan, today } from '../common.mjs'
import { execute, query as dbQuery, queryOne, scalar, writeTx } from '../db.mjs'
import { scopeSql } from '../auth.mjs'
import { nextCode } from '../codes.mjs'

export const router = createRouter()

const LOSS_REASONS = ['价格', '产品', '交期', '竞对', '其他']

// 原版 opps.py 内置 now()（datetime.now → 'YYYY-MM-DD HH:MM:SS'），与 common.now() 同语义，直接复用。

function stageNames(db) {
  return dbQuery(db, 'SELECT name FROM opp_stage WHERE enabled = 1 ORDER BY seq').map(r => r.name)
}

function terminalNames(db) {
  return new Set(dbQuery(db, 'SELECT name FROM opp_stage WHERE terminal = 1').map(r => r.name))
}

function _check(db, user, oid) {
  const row = queryOne(db, 'SELECT * FROM opportunity WHERE id = ?', [oid])
  if (!row) throw new ApiError('商机不存在', { http: 404 })
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond && !queryOne(db, `SELECT id FROM opportunity WHERE id = ? AND ${cond}`, [oid, ...args])) {
    throw new ApiError('该商机不在你的数据范围内', { http: 403 })
  }
  return row
}

router.get('/opps', async ctx => {
  const user = ctx.user
  const where = ['1=1']
  const params = []
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond) {
    where.push(cond)
    params.push(...args)
  }
  const stage = ctx.query.stage ?? ''
  const owner = ctx.query.owner ?? ''
  const kw = ctx.query.kw ?? ''
  if (stage) {
    where.push('stage = ?')
    params.push(stage)
  }
  if (owner) {
    where.push('owner_id = ?')
    params.push(Number(owner))
  }
  if (kw) {
    where.push('(name LIKE ? OR code LIKE ?)')
    params.push(`%${kw}%`, `%${kw}%`)
  }
  const clause = where.join(' AND ')
  // 原版 size 默认 50（FastAPI Query 默认值），paging 缺省是 20，这里显式保住 50
  const [page, size] = paging({ ...ctx.query, size: ctx.query.size ?? 50 })
  const rows = dbQuery(ctx.db,
    `SELECT o.*, c.name AS customer_name,
            CAST(julianday(date('now','localtime')) - julianday(o.stage_since) AS INTEGER) AS stayDays,
            EXISTS(SELECT 1 FROM contract k WHERE k.opportunity_id = o.id) AS hasContract
     FROM opportunity o JOIN customer c ON c.id = o.customer_id
     WHERE ${clause} ORDER BY o.amount_fen DESC LIMIT ? OFFSET ?`,
    [...params, size, (page - 1) * size])
  const total = scalar(ctx.db, `SELECT COUNT(*) FROM opportunity WHERE ${clause}`, params, 0) || 0
  const users = Object.fromEntries(dbQuery(ctx.db, 'SELECT id,name FROM sys_user').map(r => [r.id, r.name]))
  for (const r of rows) {
    r.ownerName = users[r.owner_id] || '—'
  }
  const facets = dbQuery(ctx.db, `SELECT stage, COUNT(*) n, IFNULL(SUM(amount_fen),0) amount FROM opportunity WHERE ${clause} GROUP BY stage`, params)
  const order = stageNames(ctx.db)
  const fmap = Object.fromEntries(facets.map(f => [f.stage, f]))
  const board = order.map(s => ({ stage: s, n: fmap[s]?.n ?? 0, amount: fmap[s]?.amount ?? 0 }))
  for (const s of Object.keys(fmap)) {
    if (!order.includes(s)) board.push({ stage: s, n: fmap[s]?.n ?? 0, amount: fmap[s]?.amount ?? 0 })
  }
  return ok({ rows, total, page, size, board, scope: user.scope })
})

router.get('/opps/:oid', async ctx => {
  const user = ctx.user
  const oid = Number(ctx.params.oid)
  const row = _check(ctx.db, user, oid)
  const cust = queryOne(ctx.db, 'SELECT id,code,name,industry FROM customer WHERE id = ?', [row.customer_id])
  const logs = dbQuery(ctx.db, 'SELECT * FROM stage_log WHERE opportunity_id = ? ORDER BY changed_at DESC, id DESC', [oid])
  const follows = dbQuery(ctx.db, "SELECT * FROM follow_up WHERE obj_type='opportunity' AND obj_id = ? ORDER BY follow_at DESC", [oid])
  const contracts = dbQuery(ctx.db, 'SELECT id,code,project_name,amount_fen,status FROM contract WHERE opportunity_id = ?', [oid])
  const names = Object.fromEntries(dbQuery(ctx.db, 'SELECT id,name FROM sys_user').map(r => [r.id, r.name]))
  for (const l of logs) {
    l.operatorName = names[l.operator_id] || '系统'
  }
  for (const f of follows) {
    f.operatorName = names[f.operator_id] || '—'
  }
  return ok({ opp: row, customer: cust, logs, follows, contracts, stages: stageNames(ctx.db) })
})

router.post('/opps', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const name = (body.name || '').trim()
  const cid = body.customerId
  if (!name || !cid) throw new ApiError('商机名称与所属客户必填')
  const cust = queryOne(ctx.db, 'SELECT id,name,owner_id,team_id FROM customer WHERE id = ?', [Number(cid)])
  if (!cust) throw new ApiError('客户不存在')
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond && !queryOne(ctx.db, `SELECT id FROM customer WHERE id = ? AND ${cond}`, [Number(cid), ...args])) {
    throw new ApiError('该客户不在你的数据范围内', { http: 403 })
  }
  const first = body.stage || (stageNames(ctx.db)[0] ?? '初步接触')
  const code = nextCode('opportunity')
  const oid = execute(ctx.db,
    'INSERT INTO opportunity(code,name,customer_id,stage,amount_fen,expect_close_date,product_line,owner_id,team_id,stage_since,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    [code, name, cust.id, first, toFen(body.amountWan) * 10000, body.expectCloseDate ?? null, body.productLine ?? null,
      cust.owner_id, cust.team_id, today(), now(), now()])
  execute(ctx.db, 'INSERT INTO stage_log(opportunity_id,from_stage,to_stage,operator_id,note) VALUES (?,?,?,?,?)',
    [oid, null, first, user.id, '建单'])
  audit('新建商机', 'opportunity', code, { after: { name, stage: first }, user, ip: ctx.ip })
  return ok({ id: oid, code }, '已创建')
})

router.post('/opps/:oid/stage', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const oid = Number(ctx.params.oid)
  const row = _check(ctx.db, user, oid)
  const to = (body.to || '').trim()
  const names = stageNames(ctx.db)
  if (!names.includes(to)) throw new ApiError('目标阶段不存在')
  if (terminalNames(ctx.db).has(row.stage)) throw new ApiError('终态商机不可再变更阶段')
  if (Math.abs(names.indexOf(to) - names.indexOf(row.stage)) !== 1) {
    throw new ApiError('只允许推进到相邻阶段或退回上一阶段')
  }
  // Python `x in (None, "")` 的等价判空
  const isBlank = v => v === null || v === undefined || v === ''
  if (to === '方案报价' && isBlank(body.discountPct)) throw new ApiError('进入方案报价必须填写报价折扣率')
  const disc = body.discountPct
  let over = 0
  let threshold = null
  if (!isBlank(disc)) {
    threshold = Number(scalar(ctx.db, "SELECT value FROM sys_param WHERE key='discount_threshold'", [], '15') || 15)
    over = Number(disc) > threshold ? 1 : 0
    if (over) {
      execute(ctx.db, 'INSERT INTO approval(code,type,obj_type,obj_id,payload,status,submitter_id) VALUES (?,?,?,?,?,?,?)',
        [nextCode('approval'), '折扣审批', 'opportunity', oid, `折扣 ${disc}% · ${row.name}`, '待审批', user.id])
    }
  }
  writeTx(ctx.db, conn => {
    const amount = !isBlank(body.amountWan) ? toFen(body.amountWan) * 10000 : row.amount_fen
    conn.prepare(
      'UPDATE opportunity SET stage=?, stage_since=?, amount_fen=?, discount_pct=?, over_authority=?, next_follow_date=?, updated_at=?, row_version = row_version + 1 WHERE id = ?'
    ).run(to, today(), amount, disc ?? null, over, body.nextFollowDate || row.next_follow_date, now(), oid)
    conn.prepare('INSERT INTO stage_log(opportunity_id,from_stage,to_stage,operator_id,note) VALUES (?,?,?,?,?)')
      .run(oid, row.stage, to, user.id, body.note ?? null)
  })
  if (over) {
    audit('超权限折扣留痕', 'opportunity', row.code, { after: { discountPct: disc, threshold }, user, ip: ctx.ip })
  }
  audit('商机阶段变更', 'opportunity', row.code, { before: { stage: row.stage }, after: { stage: to }, user, ip: ctx.ip })
  return ok({ stage: to, overAuthority: Boolean(over) }, `已推进至「${to}」` + (over ? '（折扣超权限已留痕）' : ''))
})

router.post('/opps/:oid/win', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const oid = Number(ctx.params.oid)
  const row = _check(ctx.db, user, oid)
  if (terminalNames(ctx.db).has(row.stage)) throw new ApiError('终态商机不可再变更')
  const amount = toFen(body.amountWan) * 10000 || row.amount_fen
  const names = stageNames(ctx.db) // 原版同样调用了 stage_names() 但未使用，忠实保留
  const target = body.stage || '已赢单'
  writeTx(ctx.db, conn => {
    conn.prepare("UPDATE opportunity SET stage=?, status='已赢单', win_amount_fen=?, stage_since=?, updated_at=?, row_version = row_version + 1 WHERE id = ?")
      .run(target, amount, today(), now(), oid)
    conn.prepare('INSERT INTO stage_log(opportunity_id,from_stage,to_stage,operator_id,note) VALUES (?,?,?,?,?)')
      .run(oid, row.stage, target, user.id, `成交金额 ${toWan(amount, 1)} 万`)
  })
  audit('商机赢单', 'opportunity', row.code, { before: { stage: row.stage }, after: { win: amount }, user, ip: ctx.ip })
  return ok({ win: amount }, '已记赢单')
})

router.post('/opps/:oid/loss', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const oid = Number(ctx.params.oid)
  const row = _check(ctx.db, user, oid)
  const reason = (body.reason || '').trim()
  if (!LOSS_REASONS.includes(reason)) throw new ApiError('输单归因必须是：价格 / 产品 / 交期 / 竞对 / 其他')
  if (terminalNames(ctx.db).has(row.stage)) throw new ApiError('终态商机不可再变更')
  const names = stageNames(ctx.db)
  const target = names.includes('已输单') ? '已输单' : names[names.length - 1]
  let reclaimed = null
  writeTx(ctx.db, conn => {
    conn.prepare("UPDATE opportunity SET stage=?, status='已输单', loss_reason=?, stage_since=?, updated_at=?, row_version = row_version + 1 WHERE id = ?")
      .run(target, reason, today(), now(), oid)
    conn.prepare('INSERT INTO stage_log(opportunity_id,from_stage,to_stage,operator_id,note) VALUES (?,?,?,?,?)')
      .run(oid, row.stage, target, user.id, `输单归因：${reason}`)
    if (body.reclaimLead) {
      const lead = conn.prepare('SELECT id,owner_id FROM lead WHERE name = ? AND owner_id IS NOT NULL').get(row.name)
        ?? conn.prepare('SELECT id,owner_id FROM lead WHERE industry = (SELECT industry FROM customer WHERE id = ?) AND owner_id IS NOT NULL ORDER BY id LIMIT 1').get(row.customer_id)
      if (lead) {
        conn.prepare("UPDATE lead SET owner_id=NULL, team_id=NULL, status='已入公海', pool_in_at=?, pool_reason='商机输单回收', updated_at=? WHERE id = ?")
          .run(now(), now(), lead.id)
        conn.prepare("INSERT INTO pool_flow(lead_id,action,from_owner_id,reason,acted_at,operator_id) VALUES (?, '回收', ?, '商机输单回收', ?, ?)")
          .run(lead.id, lead.owner_id, now(), user.id)
        reclaimed = lead.id
      }
    }
  })
  audit('标记输单', 'opportunity', row.code,
    { before: { stage: row.stage }, after: { reason, reclaimedLead: reclaimed }, user, ip: ctx.ip })
  return ok({ reason, reclaimedLead: reclaimed }, `已标记输单（${reason}）` + (reclaimed ? '，原线索已回公海' : ''))
})

router.post('/opps/:oid/follow', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const oid = Number(ctx.params.oid)
  const row = _check(ctx.db, user, oid)
  const content = (body.content || '').trim()
  if (!content) throw new ApiError('跟进内容必填')
  const way = body.way || '电话'
  const fid = execute(ctx.db,
    "INSERT INTO follow_up(obj_type,obj_id,way,content,next_date,operator_id) VALUES ('opportunity',?,?,?,?,?)",
    [oid, way, content, body.nextDate ?? null, user.id])
  execute(ctx.db, 'UPDATE opportunity SET last_follow_at=?, next_follow_date=?, updated_at=? WHERE id = ?',
    [now(), body.nextDate || row.next_follow_date, now(), oid])
  audit('记跟进', 'opportunity', row.code, { after: { way, content }, user, ip: ctx.ip })
  return ok({ id: fid }, '已记录')
})
