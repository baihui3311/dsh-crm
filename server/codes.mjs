// 单据取号（PRD 8.3 编码规则）。语义与 Python 版 server/codes.py 对齐。
// 原子自增：同一 BEGIN IMMEDIATE 事务内 UPDATE 后回读，禁止 MAX(code)+1（并发下会重号）。
// scope 决定流水是否按期重置：''=全库自增，'Y'=按年重置，'D'=按日重置。
//
// 调用形态（全兼容）：
//   nextCode('lead')            —— 单参：用默认连接自开事务
//   nextCode(db, 'lead')        —— 双参：在给定连接上自开事务
//   nextCodeOn(conn, 'lead')    —— 在调用方已有的事务连接上取号（不嵌套开事务）

import { writeTx, queryOne, getDefaultDb, dbNow } from './db.mjs'
import { ApiError } from './common.mjs'

export const RULES = {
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

function dayStamp(d) {
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`
}

function keyOf(obj) {
  const [, scope] = RULES[obj]
  const d = new Date()
  if (scope === 'Y') return `${obj}:${d.getFullYear()}`
  if (scope === 'D') return `${obj}:${dayStamp(d)}`
  return obj
}

function take(conn, obj) {
  const [prefix, scope, width] = RULES[obj]
  const key = keyOf(obj)
  const stamp = dbNow()
  conn.prepare('INSERT INTO code_seq(key, seq, updated_at) VALUES(?, 0, ?) ON CONFLICT(key) DO NOTHING').run(key, stamp)
  conn.prepare('UPDATE code_seq SET seq = seq + 1, updated_at = ? WHERE key = ?').run(stamp, key)
  const seq = Number(queryOne(conn, 'SELECT seq FROM code_seq WHERE key = ?', [key])?.seq ?? 0)
  const d = new Date()
  let middle = ''
  if (scope === 'Y') middle = String(d.getFullYear())
  else if (scope === 'D') middle = dayStamp(d)
  const body = String(seq).padStart(width, '0')
  return middle ? `${prefix}${middle}-${body}` : `${prefix}${body}`
}

export function nextCode(...args) {
  let db, obj
  if (typeof args[1] === 'string') { db = args[0]; obj = args[1] }
  else { db = getDefaultDb(); obj = args[0] }
  if (!db) throw new ApiError('取号失败：数据库未就绪')
  if (!RULES[obj]) throw new ApiError(`未定义的取号对象：${obj}`)
  return writeTx(db, conn => take(conn, obj))
}

export function nextCodeOn(conn, obj) {
  // 在调用方已有的事务连接上取号：SQLite 单写者，嵌套开新事务会自锁
  if (!RULES[obj]) throw new ApiError(`未定义的取号对象：${obj}`)
  return take(conn, obj)
}

export function current(...args) {
  let db, obj
  if (typeof args[1] === 'string') { db = args[0]; obj = args[1] }
  else { db = getDefaultDb(); obj = args[0] }
  if (!db) return 0
  return Number(queryOne(db, 'SELECT seq FROM code_seq WHERE key = ?', [keyOf(obj)])?.seq ?? 0)
}
