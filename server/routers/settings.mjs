// 系统设置路由（忠实移植 server/routers/settings.py）：
// 数据字典 CRUD、商机阶段 CRUD、系统参数（params-meta/params）、成员管理、审计查询。
// pwd_hash 只进不出：任何查询都不返回该列（对齐 Python 版的字段口径）。
// 注：引擎分发前已执行 currentUser 注入 ctx.user，对应 Python 每个接口开头的 current_user(request)。

import { createRouter } from '../router.mjs'
import { ApiError, ok, paging, audit } from '../common.mjs'
import { query as dbQuery, queryOne, execute, scalar, writeTx } from '../db.mjs'
import { requireAdmin, hashPassword, randomPassword } from '../auth.mjs'

export const router = createRouter()

// 字典选项的实际引用位置：删除前必须查这些列，避免历史数据显示成空
const DICT_USAGE = {
  src: [['lead', 'source'], ['customer', 'source']],
  ind: [['lead', 'industry'], ['customer', 'industry']],
  size: [['lead', 'size'], ['customer', 'size']],
  fway: [['follow_up', 'way']],
  logi: [['shipment', 'logistics']],
  payw: [['payment_record', 'method']],
}

function dictUsage(db, key, value) {
  let total = 0
  for (const [table, column] of DICT_USAGE[key] ?? []) {
    total += scalar(db, `SELECT COUNT(*) FROM ${table} WHERE ${column} = ?`, [value], 0) || 0
  }
  return total
}

router.get('/settings/dicts', async ctx => {
  const user = ctx.user
  const out = []
  for (const t of dbQuery(ctx.db, 'SELECT key,label FROM dict_type ORDER BY key')) {
    const items = dbQuery(ctx.db, 'SELECT id,value,seq,enabled FROM dict_item WHERE type_key = ? ORDER BY seq,id', [t.key])
    for (const it of items) {
      it.used = dictUsage(ctx.db, t.key, it.value)
    }
    out.push({ ...t, items })
  }
  return ok({
    dicts: out,
    usage: Object.fromEntries(Object.entries(DICT_USAGE).map(([k, v]) => [k, v.map(([tb, col]) => `${tb}.${col}`)])),
    role: user.role,
  })
})

router.post('/settings/dicts', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  requireAdmin(user)
  const key = (body.key || '').trim()
  const label = (body.label || '').trim()
  if (!key || !label) throw new ApiError('字典标识与名称必填')
  if (queryOne(ctx.db, 'SELECT key FROM dict_type WHERE key = ?', [key])) throw new ApiError('字典标识已存在')
  execute(ctx.db, 'INSERT INTO dict_type(key,label) VALUES (?,?)', [key, label])
  audit('新增数据字典', 'dict_type', key, { user })
  return ok(null, '已新增')
})

router.post('/settings/dicts/:key/items', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  const key = ctx.params.key
  requireAdmin(user)
  const value = (body.value || '').trim()
  if (!value) throw new ApiError('选项值必填')
  if (!queryOne(ctx.db, 'SELECT key FROM dict_type WHERE key = ?', [key])) throw new ApiError('字典不存在')
  if (queryOne(ctx.db, 'SELECT id FROM dict_item WHERE type_key = ? AND value = ?', [key, value])) {
    throw new ApiError('该选项已存在')
  }
  const seq = (scalar(ctx.db, 'SELECT MAX(seq) FROM dict_item WHERE type_key = ?', [key]) || 0) + 1
  execute(ctx.db, 'INSERT INTO dict_item(type_key,value,seq) VALUES (?,?,?)', [key, value, seq])
  audit('数据字典新增选项', 'dict_item', `${key}:${value}`, { user })
  return ok({ seq }, '已新增')
})

router.patch('/settings/dict-items/:item_id', async ctx => {
  const itemId = Number(ctx.params.item_id)
  const user = ctx.user
  const body = ctx.body ?? {}
  requireAdmin(user)
  const row = queryOne(ctx.db, 'SELECT * FROM dict_item WHERE id = ?', [itemId])
  if (!row) throw new ApiError('选项不存在', { http: 404 })
  const enabled = body.enabled ? 1 : 0
  execute(ctx.db, 'UPDATE dict_item SET enabled = ? WHERE id = ?', [enabled, itemId])
  audit((enabled ? '启用' : '停用') + '字典选项', 'dict_item', `${row.type_key}:${row.value}`, { user })
  return ok(null, '已更新')
})

router.delete('/settings/dict-items/:item_id', async ctx => {
  const itemId = Number(ctx.params.item_id)
  const user = ctx.user
  requireAdmin(user)
  const row = queryOne(ctx.db, 'SELECT * FROM dict_item WHERE id = ?', [itemId])
  if (!row) throw new ApiError('选项不存在', { http: 404 })
  const used = dictUsage(ctx.db, row.type_key, row.value)
  if (used) throw new ApiError(`「${row.value}」被 ${used} 条数据引用，不可删除，请改为停用`)
  execute(ctx.db, 'DELETE FROM dict_item WHERE id = ?', [itemId])
  audit('删除字典选项', 'dict_item', `${row.type_key}:${row.value}`, { user })
  return ok(null, '已删除')
})

router.get('/settings/stages', async ctx => {
  // Python 版仅做 current_user 鉴权；引擎分发前已统一注入并校验
  const rows = dbQuery(ctx.db, 'SELECT id,name,seq,color,terminal,enabled FROM opp_stage ORDER BY seq')
  for (const r of rows) {
    r.used = scalar(ctx.db, 'SELECT COUNT(*) FROM opportunity WHERE stage = ?', [r.name], 0)
  }
  return ok(rows)
})

router.post('/settings/stages', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  requireAdmin(user)
  const name = (body.name || '').trim()
  if (!name) throw new ApiError('阶段名必填')
  if (queryOne(ctx.db, 'SELECT id FROM opp_stage WHERE name = ?', [name])) throw new ApiError('阶段名已存在')
  const seq = (scalar(ctx.db, 'SELECT MAX(seq) FROM opp_stage') || 0) + 1
  execute(ctx.db, 'INSERT INTO opp_stage(name,seq,color,terminal) VALUES (?,?,?,0)', [name, seq, body.color || '#0070D6'])
  audit('新增商机阶段', 'opp_stage', name, { user })
  return ok({ seq }, '已新增')
})

router.patch('/settings/stages/:stage_id', async ctx => {
  const stageId = Number(ctx.params.stage_id)
  const user = ctx.user
  const body = ctx.body ?? {}
  requireAdmin(user)
  const row = queryOne(ctx.db, 'SELECT * FROM opp_stage WHERE id = ?', [stageId])
  if (!row) throw new ApiError('阶段不存在', { http: 404 })
  const name = (body.name || row.name).trim()
  if (name !== row.name && queryOne(ctx.db, 'SELECT id FROM opp_stage WHERE name = ? AND id <> ?', [name, stageId])) {
    throw new ApiError('阶段名已存在')
  }
  // Python 语义：body.get("enabled") == 0，即 False 与 0 都会被拒绝（显式关停终态阶段的意图）
  if (row.terminal && (body.enabled === 0 || body.enabled === false)) throw new ApiError('终态阶段不可停用')
  const seq = Math.trunc(Number(body.seq ?? row.seq))
  writeTx(ctx.db, conn => {
    conn
      .prepare('UPDATE opp_stage SET name=?, color=?, seq=?, enabled=? WHERE id=?')
      .run(name, body.color || row.color, seq, (body.enabled ?? row.enabled) ? 1 : 0, stageId)
    if (name !== row.name) {
      conn.prepare('UPDATE opportunity SET stage = ? WHERE stage = ?').run(name, row.name)
      conn.prepare('UPDATE stage_log SET from_stage = ? WHERE from_stage = ?').run(name, row.name)
      conn.prepare('UPDATE stage_log SET to_stage = ? WHERE to_stage = ?').run(name, row.name)
    }
  })
  audit('修改商机阶段', 'opp_stage', `${row.name} → ${name}`, { before: row, after: body, user })
  return ok(null, '已更新')
})

router.delete('/settings/stages/:stage_id', async ctx => {
  const stageId = Number(ctx.params.stage_id)
  const user = ctx.user
  requireAdmin(user)
  const row = queryOne(ctx.db, 'SELECT * FROM opp_stage WHERE id = ?', [stageId])
  if (!row) throw new ApiError('阶段不存在', { http: 404 })
  if (row.terminal) throw new ApiError('终态阶段不可删除')
  const used = scalar(ctx.db, 'SELECT COUNT(*) FROM opportunity WHERE stage = ?', [row.name], 0)
  if (used) throw new ApiError(`「${row.name}」上有 ${used} 个商机，不可删除`)
  execute(ctx.db, 'DELETE FROM opp_stage WHERE id = ?', [stageId])
  audit('删除商机阶段', 'opp_stage', row.name, { user })
  return ok(null, '已删除')
})

// 参数中文名、说明、单位与分组：界面只给业务人员看中文，键名作为次要信息
const PARAM_META = {
  recycle_days: ['超期未跟进掉入公海', '连续多少天没有跟进记录就自动回收', '天', '公海规则'],
  protect_days: ['认领保护期', '认领或分配后这段时间内不参与回收', '天', '公海规则'],
  claim_quota: ['单人在持上限', '一个人同时在手的线索条数上限', '条', '公海规则'],
  discount_threshold: ['折扣审批阈值', '报价折扣超过该比例记为超权限并留痕', '%', '商机与折扣'],
  recycle_scan_cron: ['回收扫描时刻', '每日自动执行回收的时间', 'HH:MM', '定时任务'],
  overdue_scan_cron: ['逾期扫描时刻', '每日生成催收待办的时间', 'HH:MM', '定时任务'],
  ai_enabled: ['AI 助手开关', '关闭后对话入口不可用', '1 开 / 0 关', 'AI 助手'],
  ai_window_rounds: ['上下文窗口', '每次提问携带的最近对话轮数', '轮', 'AI 助手'],
  ai_summary_max: ['早期摘要段数', '超出窗口的对话压缩成几段', '段', 'AI 助手'],
  ai_memory_enabled: ['跨会话自动记忆', '自动记住你的偏好与结论', '1 开 / 0 关', 'AI 助手'],
  ai_memory_cap: ['记忆条数上限', '每人最多保留多少条记忆', '条', 'AI 助手'],
  ai_ctx_budget: ['注入字符上限', '业务事实拼进提示词的字符预算', '字符', 'AI 助手'],
}

router.get('/settings/params-meta', async ctx => {
  // Python 版仅做 current_user 鉴权；引擎分发前已统一注入并校验
  const groups = {}
  for (const [key, [label, desc, unit, group]] of Object.entries(PARAM_META)) {
    if (!groups[group]) groups[group] = []
    groups[group].push({ key, label, desc, unit })
  }
  return ok({ meta: PARAM_META, groups })
})

router.get('/settings/params', async ctx => {
  // Python 版仅做 current_user 鉴权；引擎分发前已统一注入并校验
  return ok(Object.fromEntries(dbQuery(ctx.db, 'SELECT key,value FROM sys_param ORDER BY key').map(r => [r.key, r.value])))
})

router.put('/settings/params', async ctx => {
  const user = ctx.user
  requireAdmin(user)
  const changed = {}
  for (const [key, value] of Object.entries(ctx.body ?? {})) {
    const old = queryOne(ctx.db, 'SELECT value FROM sys_param WHERE key = ?', [key])
    if (!old) throw new ApiError(`未知参数：${key}`)
    if (String(old.value) === String(value)) continue
    execute(
      ctx.db,
      "UPDATE sys_param SET value = ?, updated_at = datetime('now','localtime'), updated_by = ? WHERE key = ?",
      [value, user.name, key],
    )
    changed[key] = { from: old.value, to: value }
  }
  const keys = Object.keys(changed)
  if (keys.length) {
    audit(
      '修改系统参数',
      'sys_param',
      keys.join(','),
      {
        before: Object.fromEntries(keys.map(k => [k, changed[k].from])),
        after: Object.fromEntries(keys.map(k => [k, changed[k].to])),
        user,
      },
    )
  }
  return ok(changed, keys.length ? '已保存' : '无变更')
})

router.post('/settings/users', async ctx => {
  const user = ctx.user
  const body = ctx.body ?? {}
  requireAdmin(user)
  const account = (body.account || '').trim()
  const name = (body.name || '').trim()
  const role = body.role || 'rep'
  if (!account || !name) throw new ApiError('账号与姓名必填')
  if (!['admin', 'manager', 'rep'].includes(role)) throw new ApiError('角色只能是 admin / manager / rep')
  if (queryOne(ctx.db, 'SELECT id FROM sys_user WHERE account = ?', [account])) throw new ApiError('账号已存在')
  // 对齐 Python 版：随机初始密码 + 哈希直接随 INSERT 落库（must_change=1），pwd_hash 不出现在任何返回里
  const pwd = randomPassword()
  const uid = execute(
    ctx.db,
    'INSERT INTO sys_user(account,name,role,team_id,pwd_hash,must_change) VALUES (?,?,?,?,?,1)',
    [account, name, role, body.team_id ?? null, hashPassword(pwd)],
  )
  audit('新增成员', 'sys_user', account, { user })
  return ok({ id: uid, account, initialPassword: pwd }, '已创建，初始密码仅本次返回')
})

router.patch('/settings/users/:user_id', async ctx => {
  const userId = Number(ctx.params.user_id)
  const user = ctx.user
  requireAdmin(user)
  const row = queryOne(ctx.db, 'SELECT * FROM sys_user WHERE id = ?', [userId])
  if (!row) throw new ApiError('成员不存在', { http: 404 })
  const body = ctx.body ?? {}
  const sets = []
  const args = []
  if (Object.hasOwn(body, 'name')) {
    const name = (body.name || '').trim()
    if (!name) throw new ApiError('姓名不能为空')
    if (name !== row.name) {
      sets.push('name = ?')
      args.push(name)
      audit('改名成员', 'sys_user', row.account, { before: { name: row.name }, after: { name }, user })
    }
  }
  if (Object.hasOwn(body, 'active')) {
    if (userId === user.id) throw new ApiError('不能停用当前登录账号')
    const active = body.active ? 1 : 0
    sets.push('active = ?')
    args.push(active)
    audit((active ? '启用' : '停用') + '成员', 'sys_user', row.account, {
      before: { active: row.active },
      after: { active },
      user,
    })
  }
  if (!sets.length) return ok(null, '无变更')
  sets.push('row_version = row_version + 1')
  execute(ctx.db, `UPDATE sys_user SET ${sets.join(', ')} WHERE id = ?`, [...args, userId])
  return ok(null, '已更新')
})

router.get('/settings/audit', async ctx => {
  const user = ctx.user
  if (user.role !== 'admin') throw new ApiError('仅管理员可查看审计日志', { http: 403 })
  const [page, size] = paging({ page: ctx.query.page ?? 1, size: ctx.query.size ?? 20 })
  const where = ['1=1']
  const params = []
  const obj = ctx.query.obj ?? ''
  if (obj) {
    where.push('(obj_type LIKE ? OR obj_id LIKE ? OR action LIKE ?)')
    params.push(`%${obj}%`, `%${obj}%`, `%${obj}%`)
  }
  const actor = ctx.query.actor ?? ''
  if (actor) {
    where.push('actor_name = ?')
    params.push(actor)
  }
  const clause = where.join(' AND ')
  const total = scalar(ctx.db, `SELECT COUNT(*) FROM audit_log WHERE ${clause}`, params, 0)
  const rows = dbQuery(
    ctx.db,
    `SELECT * FROM audit_log WHERE ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, size, (page - 1) * size],
  )
  return ok({ rows, total, page, size })
})
