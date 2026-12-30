// SQLite 数据访问层（node:sqlite）：连接基线、事务约定、顺序脚本执行。
// 语义与 Python 版 server/db.py 对齐；Node 同步单线程模型下使用单连接。

import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SQL_DIR = join(dirname(fileURLToPath(import.meta.url)), 'sql')

export const SCRIPTS = ['001_init.sql', '002_seed.sql', '003_fts.sql', '004_ai.sql', '005_ai_tune.sql']

// PRAGMA 基线：journal_mode 是库级持久设置，其余为连接级
const CONNECT_PRAGMAS = [
  ['journal_mode', 'WAL'],
  ['synchronous', 'NORMAL'],
  ['foreign_keys', 'ON'],
  ['busy_timeout', '5000'],
  ['temp_store', 'MEMORY'],
  ['wal_autocheckpoint', '1000'],
]

function applyPragmas(db) {
  for (const [key, value] of CONNECT_PRAGMAS) db.exec(`PRAGMA ${key}=${value}`)
}

export function openDb(dbPath) {
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  applyPragmas(db)
  return db
}

/* DSH 默认模型名（由插件宿主在桥接 llm 服务时注入），供 buildMessages 等底层模块读取 */
let dshModelName = null
export function setDshModelName(n) {
  dshModelName = n ? String(n) : null
}
export function getDshModelName() {
  return dshModelName
}

export function query(db, sql, params = []) {
  return db.prepare(sql).all(...params)
}

export function queryOne(db, sql, params = []) {
  return db.prepare(sql).get(...params) ?? null
}

export function writeTx(db, fn) {
  // 写路径统一 BEGIN IMMEDIATE：进事务即抢写锁，避免升级到写锁时的 SQLITE_BUSY
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } catch (e) {
    try { db.exec('ROLLBACK') } catch { /* 语句自身已触发隐式回滚 */ }
    throw e
  }
}

export function execute(dbOrSql, sqlOrParams, params = []) {
  // 两种形态：execute(db, sql, params) | execute(sql, params)（后者用注册的默认连接）
  let db, s, p
  if (typeof dbOrSql === 'string') { db = defaultDb; s = dbOrSql; p = sqlOrParams ?? [] }
  else { db = dbOrSql; s = sqlOrParams; p = params }
  return writeTx(db, conn => {
    const r = conn.prepare(s).run(...p)
    return Number(r.lastInsertRowid) || Number(r.changes)
  })
}

export function scalar(dbOrSql, sqlOrParams, params = [], fallback = null) {
  let db, s, p
  if (typeof dbOrSql === 'string') { db = defaultDb; s = dbOrSql; p = sqlOrParams ?? [] }
  else { db = dbOrSql; s = sqlOrParams; p = params }
  const row = db.prepare(s).get(...p)
  return row ? Object.values(row)[0] : fallback
}

let defaultDb = null
export function setDefaultDb(db) { defaultDb = db }
export function getDefaultDb() { return defaultDb }

export function dbNow() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

// 增量列：SQLite 的 ADD COLUMN 没有 IF NOT EXISTS，按 PRAGMA 检查结果再补，保证可重复执行
const COLUMNS = {
  customer: [
    ['legal_name', 'TEXT'],
    ['region', 'TEXT'],
    ['note', 'TEXT'],
    ['created_by', 'TEXT'],
  ],
}

function appliedScripts(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_script (name TEXT PRIMARY KEY, applied_at TEXT)')
  return new Set(query(db, 'SELECT name FROM schema_script').map(r => r.name))
}

function ensureColumns(db) {
  const added = []
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const have = new Set(query(db, `PRAGMA table_info(${table})`).map(r => r.name))
    for (const [name, decl] of cols) {
      if (have.has(name)) continue
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${decl}`)
      added.push(`${table}.${name}`)
    }
  }
  return added
}

export function initDb(db, { withSeed = true } = {}) {
  // 按序执行 server/sql 脚本，已执行过的跳过；脚本本身全部幂等，失败重跑即可收敛
  const done = appliedScripts(db)
  const ran = []
  for (const name of SCRIPTS) {
    if (name === '002_seed.sql' && !withSeed) continue
    if (done.has(name)) continue
    const file = join(SQL_DIR, name)
    if (!existsSync(file)) throw new Error(`迁移脚本缺失：${name}`)
    db.exec(readFileSync(file, 'utf-8'))
    db.prepare("INSERT OR REPLACE INTO schema_script(name, applied_at) VALUES (?, datetime('now','localtime'))").run(name)
    ran.push(name)
  }
  const added = ensureColumns(db)
  if (added.length) ran.push(`增量列：${added.join(', ')}`)
  return ran
}

export function pragmas(db) {
  const out = {}
  for (const [key] of CONNECT_PRAGMAS) {
    const row = db.prepare(`PRAGMA ${key}`).get()
    out[key] = row ? Object.values(row)[0] : null
  }
  return out
}
