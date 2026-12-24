// 通用工具：响应信封、错误、金额与日期口径、审计写入、分页。
// 语义与 Python 版 server/common.py 一一对齐。

import { dbNow, execute } from './db.mjs'

export class ApiError extends Error {
  constructor(msg, { code = 1, http = 400 } = {}) {
    super(msg)
    this.name = 'ApiError'
    this.msg = msg
    this.code = code
    this.http = http
  }
}

export function ok(data = null, msg = 'ok') {
  return { code: 0, msg, data }
}

export function now() {
  return dbNow()
}

export function today() {
  return dbNow().slice(0, 10)
}

export function toFen(value) {
  // 入参以元（数字或字符串）计，落库统一转「分」整数，避免浮点存钱
  if (value === null || value === undefined || value === '') return 0
  return Math.round(Number(value) * 100)
}

export function toYuan(fen) {
  if (fen === null || fen === undefined) return null
  return Math.round(fen) / 100
}

export function toWan(fen, digits = 1) {
  if (fen === null || fen === undefined) return null
  const p = 10 ** digits
  return Math.round((fen / 100 / 10000) * p) / p
}

export function jdays(a, b) {
  // 两个日期字符串相差天数（b - a），用于停留天数与逾期天数
  if (!a || !b) return 0
  const d1 = new Date(`${String(a).slice(0, 10)}T00:00:00`)
  const d2 = new Date(`${String(b).slice(0, 10)}T00:00:00`)
  return Math.round((d2 - d1) / 86400000)
}

export function audit(action, objType, objId, { before = null, after = null, user = null, ip = '' } = {}) {
  execute(
    `INSERT INTO audit_log(actor_id,actor_name,obj_type,obj_id,action,before_value,after_value,ip,acted_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [
      user?.id ?? null,
      user?.name ?? null,
      objType,
      objId === null || objId === undefined ? null : String(objId),
      action,
      before !== null ? JSON.stringify(before) : null,
      after !== null ? JSON.stringify(after) : null,
      ip,
      now(),
    ],
  )
}

export function paging(query = {}) {
  let page = Number.parseInt(query.page ?? '1', 10)
  let size = Number.parseInt(query.size ?? '20', 10)
  if (!Number.isFinite(page) || page < 1) page = 1
  if (!Number.isFinite(size) || size < 1) size = 20
  if (size > 200) size = 200
  return [page, size]
}
