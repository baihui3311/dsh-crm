// 线索域路由：列表 / 详情 / 新建 / 修改 / 跟进 / 转化 / 退回公海 / 批量导入。
// 由 Python 版 server/routers/leads.py 忠实移植；业务逻辑、参数口径与错误文案保持一致。

import { query as dbQuery, queryOne, scalar, writeTx, dbNow } from '../db.mjs'
import { ApiError, ok, audit, paging, today, jdays } from '../common.mjs'
import { scopeSql } from '../auth.mjs'
import { nextCode, nextCodeOn } from '../codes.mjs'
import { createRouter } from '../router.mjs'

export const router = createRouter()

const STATUS = ['待跟进', '跟进中', '已入公海', '已转化', '已关闭']

// 字段名到字典类型的映射：source 落在 src、industry 落在 ind
const DICT_OF = { source: 'src', industry: 'ind', size: 'size' }

function dictOk(db, key, value) {
  if (!value) return true
  return !!queryOne(db, 'SELECT id FROM dict_item WHERE type_key=? AND value=? AND enabled=1', [key, value])
}

// Python _owner：返回 [ownerId, teamId]；owner 为空时按数据范围回落到当前用户
function ownerOf(db, body, user) {
  const raw = body?.ownerId
  if (raw == null || raw === '' || raw === 0) {
    return [user.scope !== 'ALL' ? user.id : null, user.scope !== 'ALL' ? user.teamId : null]
  }
  const owner = Number(raw)
  const row = queryOne(db, 'SELECT id,team_id,active FROM sys_user WHERE id = ?', [owner])
  if (!row || !row.active) throw new ApiError('负责人不存在或已停用')
  if (user.scope === 'SELF' && owner !== user.id) throw new ApiError('销售专员只能把线索分配给自己', { http: 403 })
  if (user.scope === 'TEAM' && row.team_id !== user.teamId && owner !== user.id) throw new ApiError('只能分配给本团队成员', { http: 403 })
  return [owner, row.team_id]
}

// Python _shape：补 ownerName 与停留天数（原地修改行，语义一致）
function shapeRows(db, rows) {
  const users = {}
  for (const r of dbQuery(db, 'SELECT id,name FROM sys_user')) users[r.id] = r.name
  const now = today()
  for (const r of rows) {
    r.ownerName = users[r.owner_id] || '公海'
    const base = r.status === '已入公海' ? r.pool_in_at : (r.last_follow_at || r.created_at)
    if (base) r.stayDays = jdays(base, now)
  }
  return rows
}

router.get('/leads', async ctx => {
  const { user, db } = ctx
  const query = ctx.query
  const allowed = new Set(['created_at', 'updated_at', 'next_follow_date', 'name', 'code', 'status', 'last_follow_at'])
  const sort = query.sort ?? 'updated_at DESC'
  const ci = sort.indexOf(':')
  let key = ci >= 0 ? sort.slice(0, ci) : sort
  let direction = ci >= 0 ? sort.slice(ci + 1) : ''
  if (!allowed.has(key)) {
    key = 'updated_at'
    direction = 'desc'
  }
  const where = ['1=1']
  const params = []
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond) {
    where.push(cond)
    params.push(...args)
  }
  if (query.status) {
    where.push('status = ?')
    params.push(query.status)
  }
  if (query.source) {
    where.push('source = ?')
    params.push(query.source)
  }
  if (query.owner) {
    where.push('owner_id = ?')
    params.push(Number(query.owner))
  }
  if (query.kw) {
    where.push('(name LIKE ? OR phone LIKE ? OR contact_name LIKE ?)')
    params.push(`%${query.kw}%`, `%${query.kw}%`, `%${query.kw}%`)
  }
  const clause = where.join(' AND ')
  const [page, size] = paging(query)
  const total = scalar(db, `SELECT COUNT(*) FROM lead WHERE ${clause}`, params, 0) || 0
  const rows = dbQuery(
    db,
    `SELECT *, CAST(julianday(date('now','localtime')) - julianday(
       CASE WHEN status = '已入公海' THEN COALESCE(pool_in_at, created_at) ELSE COALESCE(last_follow_at, created_at) END
     ) AS INTEGER) AS stayDays
     FROM lead WHERE ${clause} ORDER BY ${key} ${direction.trim() === 'asc' ? 'ASC' : 'DESC'} LIMIT ? OFFSET ?`,
    [...params, size, (page - 1) * size],
  )
  const facets = Object.fromEntries(
    dbQuery(db, `SELECT status, COUNT(*) n FROM lead WHERE ${clause} GROUP BY status`, params).map(r => [r.status, r.n]),
  )
  return ok({ rows: shapeRows(db, rows), total, page, size, facets, scope: user.scope })
})

router.post('/leads', async ctx => {
  const { user, db, body } = ctx
  const phone = String(body?.phone ?? '').trim()
  const name = String(body?.name ?? '').trim()
  if (!name || !phone) throw new ApiError('客户名称与手机号必填')
  for (const [key, label] of [['source', '线索来源'], ['industry', '所属行业'], ['size', '企业规模']]) {
    if (!dictOk(db, DICT_OF[key], body?.[key] ?? '')) {
      throw new ApiError(`${label}「${body?.[key]}」不在启用的字典选项内`)
    }
  }
  const hit = queryOne(db, 'SELECT id,code,name,owner_id,status FROM lead WHERE phone = ?', [phone])
  if (hit) {
    throw new ApiError(`手机号已存在：${hit.code} ${hit.name}（${!hit.owner_id ? '公海' : '在持'}）`, { code: 409, http: 409 })
  }
  const [ownerId, teamId] = ownerOf(db, body, user)
  const code = nextCode(db, 'lead')
  const lid = writeTx(db, c => {
    const r = c.prepare(
      'INSERT INTO lead(code,name,contact_name,phone,source,industry,size,status,owner_id,team_id,next_follow_date,intro,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    ).run(
      code, name, body?.contactName ?? null, phone, body?.source ?? null, body?.industry ?? null, body?.size ?? null,
      ownerId ? '跟进中' : '已入公海', ownerId, teamId, body?.nextFollowDate ?? null, body?.intro ?? null, dbNow(), dbNow(),
    )
    const newId = Number(r.lastInsertRowid)
    if (!ownerId) {
      c.prepare("INSERT INTO pool_flow(lead_id,action,reason,acted_at) VALUES (?, '掉入', '新建未分配', ?)").run(newId, dbNow())
    }
    return newId
  })
  audit('新建线索', 'lead', code, { after: { name, phone }, user: ctx.user, ip: ctx.ip })
  return ok({ id: lid, code }, '已创建')
})

router.get('/leads/:lead_id', async ctx => {
  const leadId = Number(ctx.params.lead_id)
  const { user, db } = ctx
  const row = queryOne(db, 'SELECT * FROM lead WHERE id = ?', [leadId])
  if (!row) throw new ApiError('线索不存在', { http: 404 })
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond && !queryOne(db, `SELECT id FROM lead WHERE id = ? AND ${cond}`, [leadId, ...args])) {
    throw new ApiError('该线索不在你的数据范围内', { http: 403 })
  }
  const follows = dbQuery(db, "SELECT * FROM follow_up WHERE obj_type='lead' AND obj_id = ? ORDER BY follow_at DESC", [leadId])
  const flows = dbQuery(db, 'SELECT * FROM pool_flow WHERE lead_id = ? ORDER BY acted_at DESC', [leadId])
  const cust = row.converted_customer_id
    ? queryOne(db, 'SELECT id,code,name FROM customer WHERE id = ?', [row.converted_customer_id])
    : null
  return ok({ lead: shapeRows(db, [row])[0], follows, flows, customer: cust })
})

router.patch('/leads/:lead_id', async ctx => {
  const leadId = Number(ctx.params.lead_id)
  const { user, db, body } = ctx
  const row = queryOne(db, 'SELECT * FROM lead WHERE id = ?', [leadId])
  if (!row) throw new ApiError('线索不存在', { http: 404 })
  const [cond, args] = scopeSql(user, 'owner_id', 'team_id')
  if (cond && !queryOne(db, `SELECT id FROM lead WHERE id = ? AND ${cond}`, [leadId, ...args])) {
    throw new ApiError('该线索不在你的数据范围内', { http: 403 })
  }
  if (body?.rowVersion != null && Number(body.rowVersion) !== row.row_version) {
    throw new ApiError('该记录已被他人修改，请刷新后重试', { code: 409, http: 409 })
  }
  const phone = String(body?.phone || row.phone).trim()
  if (phone !== row.phone) {
    const hit = queryOne(db, 'SELECT code,name FROM lead WHERE phone = ? AND id <> ?', [phone, leadId])
    if (hit) throw new ApiError(`手机号与 ${hit.code} ${hit.name} 重复`, { code: 409, http: 409 })
  }
  const sets = []
  const params = []
  const mapping = {
    name: 'name', contactName: 'contact_name', phone: 'phone', source: 'source', industry: 'industry',
    size: 'size', intro: 'intro', nextFollowDate: 'next_follow_date', status: 'status',
  }
  const b = body ?? {}
  for (const [k, col] of Object.entries(mapping)) {
    if (!(k in b)) continue
    if (col in DICT_OF && !dictOk(db, DICT_OF[col], b[k] || '')) {
      throw new ApiError(`「${b[k]}」不在启用的字典选项内`)
    }
    if (col === 'status' && !STATUS.includes(b[k])) throw new ApiError('状态取值不合法')
    sets.push(`${col} = ?`)
    params.push(b[k])
  }
  if (!sets.length) throw new ApiError('没有需要更新的字段')
  sets.push('updated_at = ?')
  params.push(dbNow())
  writeTx(db, c => {
    c.prepare(`UPDATE lead SET ${sets.join(', ')}, row_version = row_version + 1 WHERE id = ?`).run(...params, leadId)
  })
  const before = Object.fromEntries(Object.entries(mapping).filter(([k]) => k in b).map(([k, v]) => [k, row[v] ?? null]))
  const after = Object.fromEntries(Object.keys(b).filter(k => k in mapping).map(k => [k, b[k]]))
  audit('修改线索', 'lead', row.code, { before, after, user: ctx.user, ip: ctx.ip })
  return ok(null, '已保存')
})

router.post('/leads/:lead_id/follow', async ctx => {
  const leadId = Number(ctx.params.lead_id)
  const { user, db, body } = ctx
  const row = queryOne(db, 'SELECT * FROM lead WHERE id = ?', [leadId])
  if (!row) throw new ApiError('线索不存在', { http: 404 })
  const content = String(body?.content ?? '').trim()
  const way = body?.way || '电话'
  if (!content) throw new ApiError('跟进内容必填')
  if (!dictOk(db, 'fway', way)) throw new ApiError(`跟进方式「${way}」不在启用的字典选项内`)
  const ts = dbNow()
  const fid = writeTx(db, c => {
    const r = c.prepare(
      "INSERT INTO follow_up(obj_type,obj_id,way,content,next_date,operator_id,follow_at) VALUES ('lead',?,?,?,?,?,?)",
    ).run(leadId, way, content, body?.nextDate ?? null, user.id, ts)
    const id = Number(r.lastInsertRowid)
    c.prepare(
      "UPDATE lead SET status = CASE WHEN status = '待跟进' THEN '跟进中' ELSE status END, last_follow_at = ?, next_follow_date = ?, updated_at = ?, row_version = row_version + 1 WHERE id = ?",
    ).run(ts, body?.nextDate || row.next_follow_date, ts, leadId)
    return id
  })
  audit('记跟进', 'lead', row.code, { after: { way, content }, user: ctx.user, ip: ctx.ip })
  return ok({ id: fid }, '已记录')
})

router.post('/leads/:lead_id/convert', async ctx => {
  // 转化：生成客户 + 主联系人，线索置为已转化并留回溯（PRD 5.2.4 / 8.1）
  const leadId = Number(ctx.params.lead_id)
  const { user, db, body } = ctx
  const row = queryOne(db, 'SELECT * FROM lead WHERE id = ?', [leadId])
  if (!row) throw new ApiError('线索不存在', { http: 404 })
  if (row.status === '已转化') throw new ApiError('该线索已转化')
  if (!row.owner_id) throw new ApiError('公海线索需先认领再转化')
  const dup = queryOne(db, 'SELECT code,name FROM customer WHERE name = ?', [row.name])
  if (dup && !body?.allowDuplicate) {
    throw new ApiError(`同名客户已存在：${dup.code} ${dup.name}（如需继续请确认合并）`, { code: 409, http: 409 })
  }
  const ts = dbNow()
  const cid = writeTx(db, c => {
    const r = c.prepare(
      'INSERT INTO customer(code,name,industry,size,source,owner_id,team_id,status,from_lead_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    ).run(nextCodeOn(c, 'customer'), row.name, row.industry, row.size, row.source, row.owner_id, row.team_id, '跟进中', leadId, ts, ts)
    const newCid = Number(r.lastInsertRowid)
    if (row.contact_name || row.phone) {
      c.prepare('INSERT INTO contact(customer_id,name,title,phone,is_primary) VALUES (?,?,?,?  ,1)')
        .run(newCid, row.contact_name || row.name, '', row.phone)
    }
    c.prepare("UPDATE lead SET status='已转化', converted_customer_id = ?, updated_at = ?, row_version = row_version + 1 WHERE id = ?")
      .run(newCid, ts, leadId)
    c.prepare("INSERT INTO pool_flow(lead_id,action,to_owner_id,reason,acted_at,operator_id) VALUES (?, '转化', ?, '线索转化生成客户', ?, ?)")
      .run(leadId, row.owner_id, ts, user.id)
    return newCid
  })
  audit('线索转化', 'lead', row.code, { after: { customer: cid }, user: ctx.user, ip: ctx.ip })
  return ok({ customerId: cid }, '已生成客户')
})

router.post('/leads/:lead_id/release', async ctx => {
  const leadId = Number(ctx.params.lead_id)
  const { user, db, body } = ctx
  const row = queryOne(db, 'SELECT * FROM lead WHERE id = ?', [leadId])
  if (!row) throw new ApiError('线索不存在', { http: 404 })
  if (!row.owner_id) throw new ApiError('该线索已在公海')
  if (user.scope !== 'ALL' && row.owner_id !== user.id) throw new ApiError('只能退回自己名下的线索', { http: 403 })
  const reason = body?.reason || '手动退回'
  const ts = dbNow()
  writeTx(db, c => {
    c.prepare("UPDATE lead SET owner_id=NULL, team_id=NULL, status='已入公海', pool_in_at=?, pool_reason=?, updated_at=?, row_version = row_version + 1 WHERE id = ?")
      .run(ts, reason, ts, leadId)
    c.prepare("INSERT INTO pool_flow(lead_id,action,from_owner_id,to_owner_id,reason,acted_at,operator_id) VALUES (?, '退回', ?, NULL, ?, ?, ?)")
      .run(leadId, row.owner_id, reason, ts, user.id)
  })
  audit('线索退回公海', 'lead', row.code, { before: { owner: row.owner_id }, after: { reason }, user: ctx.user, ip: ctx.ip })
  return ok(null, '已退回公海')
})

// CSV 解析（对应 tools/xlsx_read.csv_rows）：按行做引号感知的逗号切分，空行跳过
function csvRows(text) {
  const out = []
  for (const line of String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')) {
    if (!line.trim()) continue
    const cells = []
    let buf = ''
    let quoted = false
    for (const ch of line) {
      if (ch === '"') {
        quoted = !quoted
      } else if (ch === ',' && !quoted) {
        cells.push(buf.trim())
        buf = ''
      } else {
        buf += ch
      }
    }
    cells.push(buf.trim())
    out.push(cells)
  }
  return out
}

router.post('/leads/import', async ctx => {
  // 批量导入：content 为 CSV 文本，或 fileBase64 为 xlsx 的 base64。
  // 手机号重复整行拦截并回执原因（PRD 10.2 导入查重 100%）。
  const { user, db, body } = ctx
  let rows = []
  if (body?.content) {
    rows = csvRows(body.content)
  } else if (body?.fileBase64) {
    // 原版走 tools/xlsx_read.read_rows 解析 xlsx；Node 插件版暂不支持
    throw new ApiError('xlsx 导入需在桌面版使用')
  }
  if (!rows.length) throw new ApiError('文件为空或格式不支持（支持 .csv / .xlsx）')
  const header = rows[0].map(x => String(x).trim())
  const alias = {
    客户名称: 'name', 名称: 'name', 联系人: 'contact_name', 手机号: 'phone', 电话: 'phone',
    来源: 'source', 行业: 'industry', 规模: 'size', 备注: 'intro',
  }
  const cols = header.map(h => alias[h] ?? null)
  if (!cols.includes('phone') || !cols.includes('name')) {
    throw new ApiError(`表头缺少必填列（客户名称 / 手机号），当前表头：${header.join('、')}`)
  }

  const batch = nextCode(db, 'import')
  let okc = 0
  let skipped = 0
  const detail = []
  writeTx(db, c => {
    rows.slice(1).forEach((raw, idx) => {
      const i = idx + 2 // 行号从 2 起（1 为表头），对齐 Python enumerate(rows[1:], start=2)
      const rec = {}
      cols.forEach((col, j) => { if (col) rec[col] = j < raw.length ? raw[j] : '' })
      const phone = String(rec.phone ?? '').trim()
      const name = String(rec.name ?? '').trim()
      if (!phone || !name) {
        skipped += 1
        detail.push({ row: i, reason: '客户名称或手机号为空' })
        return
      }
      if (queryOne(db, 'SELECT id FROM lead WHERE phone = ?', [phone]) || queryOne(db, 'SELECT id FROM customer WHERE name = ?', [name])) {
        skipped += 1
        detail.push({ row: i, reason: '手机号或客户名重复' })
        return
      }
      if (rec.source && !dictOk(db, 'src', rec.source)) {
        skipped += 1
        detail.push({ row: i, reason: `来源「${rec.source}」不在字典内` })
        return
      }
      c.prepare(
        'INSERT INTO lead(code,name,contact_name,phone,source,industry,size,status,intro,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      ).run(
        nextCodeOn(c, 'lead'), name, rec.contact_name ?? null, phone, rec.source ?? null,
        rec.industry ?? null, rec.size ?? null, '已入公海', rec.intro ?? null, dbNow(), dbNow(),
      )
      okc += 1
    })
    c.prepare("INSERT INTO batch_run(code,kind,total,ok,failed,detail,operator_id) VALUES (?, '导入', ?, ?, ?, ?, ?)")
      .run(batch, rows.length - 1, okc, skipped, JSON.stringify(detail.slice(0, 20)), user.id)
  })
  audit('批量导入线索', 'batch_run', batch, { after: { total: rows.length - 1, ok: okc, failed: skipped }, user: ctx.user, ip: ctx.ip })
  return ok({ batch, total: rows.length - 1, ok: okc, failed: skipped, detail })
})
