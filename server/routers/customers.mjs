// 客户域路由（忠实移植 server/routers/customers.py）：
// 列表 / 新建（同名与近似查重）/ 详情 / 修改（乐观锁 + 字典校验 + 流失约束）/ 联系人 / 跟进。

import { createRouter } from '../router.mjs'
import { ApiError, ok, paging, audit, now, today } from '../common.mjs'
import { query as dbQuery, queryOne, scalar, execute, writeTx } from '../db.mjs'
import { scopeSql } from '../auth.mjs'

export const router = createRouter()

const FIELDS = {
  name: 'name',
  legalName: 'legal_name',
  industry: 'industry',
  size: 'size',
  source: 'source',
  website: 'website',
  address: 'address',
  region: 'region',
  note: 'note',
  status: 'status',
}
// PRD 4.1 状态口径：合作中 / 培育 / 流失
const STATUS = ['合作中', '培育', '流失']
const SUFFIX = ['有限公司', '股份有限公司', '有限责任公司', '集团', '科技', '技术', '信息', '股份', '公司']

function similar(a, b) {
  // 去掉常见后缀与空格后比较，用于 PRD 4.1 的「同音近似查重提示」。
  const norm = x => {
    let s = x
    for (const suf of SUFFIX) s = s.replaceAll(suf, '')
    return s.trim().toLowerCase()
  }
  const na = norm(a)
  const nb = norm(b)
  return !!na && (na === nb || (na.length >= 3 && (na.includes(nb) || nb.includes(na))))
}

function checkCustomer(db, user, cid) {
  const row = queryOne(db, 'SELECT * FROM customer WHERE id = ?', [cid])
  if (!row) throw new ApiError('客户不存在', { http: 404 })
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond && !queryOne(db, `SELECT id FROM customer WHERE id = ? AND ${cond}`, [cid, ...args])) {
    throw new ApiError('该客户不在你的数据范围内', { http: 403 })
  }
  return row
}

// 字段名到字典类型的映射：source 落在 src、industry 落在 ind
const DICT_OF = { source: 'src', industry: 'ind', size: 'size' }

function dictOk(db, key, value) {
  if (!value) return true
  return !!queryOne(db, 'SELECT id FROM dict_item WHERE type_key=? AND value=? AND enabled=1', [key, value])
}

// ---- 单据取号（PRD 8.3 编码规则）：server/codes.py 的内联等价移植 ----
// 插件侧暂无共享 codes 模块，此处按 RULES 忠实内联；Node 单连接同步模型下，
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

function takeCode(conn, obj) {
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
}

function nextCode(db, obj) {
  if (!(obj in CODE_RULES)) throw new ApiError(`未定义的取号对象：${obj}`)
  return writeTx(db, conn => takeCode(conn, obj))
}

router.get('/customers', async ctx => {
  const user = ctx.user
  const where = ['1=1']
  const params = []
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond) {
    where.push(cond)
    params.push(...args)
  }
  const kw = ctx.query.kw ?? ''
  if (kw) {
    where.push('(name LIKE ? OR code LIKE ?)')
    params.push(`%${kw}%`, `%${kw}%`)
  }
  const industry = ctx.query.industry ?? ''
  if (industry) {
    where.push('industry = ?')
    params.push(industry)
  }
  const status = ctx.query.status ?? ''
  if (status) {
    where.push('status = ?')
    params.push(status)
  }
  const owner = ctx.query.owner ?? ''
  if (owner) {
    where.push('owner_id = ?')
    params.push(Number(owner))
  }
  const clause = where.join(' AND ')
  const [page, size] = paging({ page: ctx.query.page ?? 1, size: ctx.query.size ?? 20 })
  const total = scalar(ctx.db, `SELECT COUNT(*) FROM customer WHERE ${clause}`, params, 0) || 0
  const rows = dbQuery(
    ctx.db,
    `SELECT c.*,
        (SELECT COUNT(*) FROM opportunity o WHERE o.customer_id = c.id AND o.stage NOT IN ('已赢单','已输单')) AS openOpps,
        (SELECT IFNULL(SUM(o.amount_fen),0) FROM opportunity o WHERE o.customer_id = c.id AND o.stage NOT IN ('已赢单','已输单')) AS openAmount,
        (SELECT COUNT(*) FROM contact p WHERE p.customer_id = c.id) AS contacts,
        (SELECT COUNT(*) FROM contract k WHERE k.customer_id = c.id) AS contracts
        FROM customer c WHERE ${clause} ORDER BY c.updated_at DESC LIMIT ? OFFSET ?`,
    [...params, size, (page - 1) * size],
  )
  const users = Object.fromEntries(dbQuery(ctx.db, 'SELECT id,name FROM sys_user').map(r => [r.id, r.name]))
  for (const r of rows) {
    r.ownerName = users[r.owner_id] || '—'
  }
  const facets = Object.fromEntries(
    dbQuery(ctx.db, `SELECT status, COUNT(*) n FROM customer WHERE ${clause} GROUP BY status`, params).map(r => [r.status, r.n]),
  )
  return ok({ rows, total, page, size, facets, scope: user.scope })
})

router.post('/customers', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const name = (body.name || '').trim()
  if (!name) throw new ApiError('客户名称必填')
  const hit = queryOne(ctx.db, 'SELECT code,name FROM customer WHERE name = ?', [name])
  if (hit) throw new ApiError(`同名客户已存在：${hit.code} ${hit.name}`, { code: 409, http: 409 })
  const near = dbQuery(ctx.db, 'SELECT code,name FROM customer').filter(r => similar(name, r.name))
  if (near.length && !body.allowDuplicate) {
    throw new ApiError(
      '疑似重复：' + near.slice(0, 3).map(r => `${r.code} ${r.name}`).join('、') + '（确认不同主体可继续）',
      { code: 409, http: 409 },
    )
  }
  for (const [key, label] of [['industry', '行业'], ['size', '规模'], ['source', '来源']]) {
    if (!dictOk(ctx.db, DICT_OF[key], body[key] || '')) {
      throw new ApiError(`${label}「${body[key]}」不在启用的字典选项内`)
    }
  }
  let ownerId
  let teamId
  if (user.scope !== 'ALL') {
    ownerId = user.id
    teamId = user.teamId
  } else {
    ownerId = body.ownerId || null
    teamId = null
  }
  let region = body.region ?? null
  if (ownerId) {
    const row = queryOne(
      ctx.db,
      'SELECT u.team_id, t.region FROM sys_user u LEFT JOIN sys_team t ON t.id = u.team_id WHERE u.id = ?',
      [ownerId],
    )
    teamId = row?.team_id ?? null
    region = region || row?.region || null
  }
  const code = nextCode(ctx.db, 'customer')
  const cid = writeTx(ctx.db, conn => {
    const r = conn
      .prepare(
        'INSERT INTO customer(code,name,legal_name,industry,size,source,website,address,region,note,owner_id,team_id,status,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        code,
        name,
        body.legalName ?? null,
        body.industry ?? null,
        body.size ?? null,
        body.source ?? null,
        body.website ?? null,
        body.address ?? null,
        region,
        body.note ?? null,
        ownerId,
        teamId,
        body.status || '培育',
        user.name,
      )
    return Number(r.lastInsertRowid)
  })
  audit('新建客户', 'customer', code, { after: { name }, user })
  return ok({ id: cid, code }, '已创建')
})

router.get('/customers/:cid', async ctx => {
  const cid = Number(ctx.params.cid)
  const user = ctx.user
  const row = checkCustomer(ctx.db, user, cid)
  const contacts = dbQuery(ctx.db, 'SELECT * FROM contact WHERE customer_id = ? ORDER BY is_primary DESC, id', [cid])
  const opps = dbQuery(
    ctx.db,
    'SELECT id,code,name,stage,amount_fen,expect_close_date,owner_id FROM opportunity WHERE customer_id = ? ORDER BY updated_at DESC',
    [cid],
  )
  const contracts = dbQuery(
    ctx.db,
    `SELECT k.id,k.code,k.project_name,k.amount_fen,k.status,k.sign_date,k.deadline,
            (SELECT IFNULL(SUM(r.paid_amount_fen),0) FROM payment_record r JOIN payment_plan p ON p.id = r.plan_id WHERE p.contract_id = k.id) AS paid
       FROM contract k WHERE k.customer_id = ?`,
    [cid],
  )
  const follows = dbQuery(
    ctx.db,
    "SELECT * FROM follow_up WHERE (obj_type='customer' AND obj_id = ?) OR (obj_type='opportunity' AND obj_id IN (SELECT id FROM opportunity WHERE customer_id = ?)) ORDER BY follow_at DESC LIMIT 30",
    [cid, cid],
  )
  const users = Object.fromEntries(dbQuery(ctx.db, 'SELECT id,name FROM sys_user').map(r => [r.id, r.name]))
  for (const o of opps) {
    o.ownerName = users[o.owner_id] || '—'
  }
  return ok({ customer: row, contacts, opps, contracts, follows })
})

router.patch('/customers/:cid', async ctx => {
  const cid = Number(ctx.params.cid)
  const user = ctx.user
  const body = ctx.body ?? {}
  const row = checkCustomer(ctx.db, user, cid)
  if (body.rowVersion != null && Math.trunc(Number(body.rowVersion)) !== row.row_version) {
    throw new ApiError('该记录已被他人修改，请刷新后重试', { code: 409, http: 409 })
  }
  const sets = []
  const params = []
  const before = {}
  const after = {}
  for (const [key, col] of Object.entries(FIELDS)) {
    if (!Object.hasOwn(body, key)) continue
    if (DICT_OF[col] && !dictOk(ctx.db, DICT_OF[col], body[key] || '')) {
      throw new ApiError(`「${body[key]}」不在启用的字典选项内`)
    }
    if (col === 'status' && !STATUS.includes(body[key])) {
      throw new ApiError('状态取值不合法')
    }
    sets.push(`${col} = ?`)
    params.push(body[key])
    before[col] = row[col]
    after[col] = body[key]
  }
  if (body.status === '流失') {
    const openOpp = scalar(
      ctx.db,
      "SELECT COUNT(*) FROM opportunity WHERE customer_id = ? AND stage NOT IN ('已赢单','已输单')",
      [cid],
      0,
    )
    const unpaid = scalar(ctx.db, "SELECT COUNT(*) FROM contract k WHERE k.customer_id = ? AND k.status <> '已结清'", [cid], 0)
    if (openOpp || unpaid) {
      throw new ApiError(`该客户有 ${openOpp} 个在途商机、${unpaid} 份未结清合同，不可置为流失（PRD 4.1）`)
    }
  }
  if (!sets.length) throw new ApiError('没有需要更新的字段')
  sets.push("updated_at = datetime('now','localtime')")
  writeTx(ctx.db, conn => {
    conn.prepare(`UPDATE customer SET ${sets.join(', ')}, row_version = row_version + 1 WHERE id = ?`).run(...params, cid)
  })
  audit('修改客户', 'customer', row.code, { before, after, user })
  return ok(null, '已保存')
})

router.post('/customers/:cid/contacts', async ctx => {
  const cid = Number(ctx.params.cid)
  const user = ctx.user
  const body = ctx.body ?? {}
  const row = checkCustomer(ctx.db, user, cid)
  const name = (body.name || '').trim()
  if (!name) throw new ApiError('联系人姓名必填')
  const phone = (body.phone || '').trim()
  if (phone && queryOne(ctx.db, 'SELECT id FROM contact WHERE customer_id = ? AND phone = ?', [cid, phone])) {
    throw new ApiError('该客户下已存在同手机号联系人', { code: 409, http: 409 })
  }
  const primary = body.isPrimary ? 1 : 0
  const fid = writeTx(ctx.db, conn => {
    if (primary) {
      conn.prepare('UPDATE contact SET is_primary = 0 WHERE customer_id = ?').run(cid)
    }
    const r = conn
      .prepare('INSERT INTO contact(customer_id,name,title,phone,email,is_primary) VALUES (?,?,?,?,?,?)')
      .run(cid, name, body.title ?? null, phone || null, body.email ?? null, primary)
    return Number(r.lastInsertRowid)
  })
  audit('新增联系人', 'customer', row.code, { after: { name }, user })
  return ok({ id: fid }, '已新增')
})

router.delete('/contacts/:contact_id', async ctx => {
  const contactId = Number(ctx.params.contact_id)
  const user = ctx.user
  const row = queryOne(ctx.db, 'SELECT * FROM contact WHERE id = ?', [contactId])
  if (!row) throw new ApiError('联系人不存在', { http: 404 })
  checkCustomer(ctx.db, user, row.customer_id)
  execute(ctx.db, 'DELETE FROM contact WHERE id = ?', [contactId])
  audit('删除联系人', 'contact', String(contactId), { before: { name: row.name }, user })
  return ok(null, '已删除')
})

router.post('/customers/:cid/follow', async ctx => {
  const cid = Number(ctx.params.cid)
  const user = ctx.user
  const body = ctx.body ?? {}
  const row = checkCustomer(ctx.db, user, cid)
  const content = (body.content || '').trim()
  const way = body.way || '电话'
  if (!content) throw new ApiError('跟进内容必填')
  if (!dictOk(ctx.db, 'fway', way)) {
    throw new ApiError(`跟进方式「${way}」不在启用的字典选项内`)
  }
  const fid = execute(
    ctx.db,
    "INSERT INTO follow_up(obj_type,obj_id,way,content,next_date,operator_id) VALUES ('customer',?,?,?,?,?)",
    [cid, way, content, body.nextDate ?? null, user.id],
  )
  execute(ctx.db, "UPDATE customer SET updated_at = datetime('now','localtime') WHERE id = ?", [cid])
  audit('记跟进', 'customer', row.code, { after: { way, content }, user })
  return ok({ id: fid }, '已记录')
})
