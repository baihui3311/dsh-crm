// 密码散列、会话签名、数据范围。单用户版：接口免登录，currentUser 直接返回库内第一个启用账号。
// 语义与 Python 版 server/auth.py 对齐；散列/签名用 node:crypto 等价实现。

import { pbkdf2Sync, randomBytes, createHmac, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { queryOne, execute } from './db.mjs'
import { ApiError, now } from './common.mjs'

const TTL_SECONDS = 8 * 3600
const ITERATIONS = 200_000

let secretFilePath = null

// engine 建库后调用：告知会话密钥文件位置（数据目录内）
export function configureAuth({ secretFile }) {
  secretFilePath = secretFile ?? null
}

function secret() {
  const env = process.env.M10_CRM_SECRET
  if (env) return env
  if (secretFilePath) {
    if (!existsSync(secretFilePath)) writeFileSync(secretFilePath, randomBytes(32).toString('hex'), 'utf-8')
    return readFileSync(secretFilePath, 'utf-8').trim()
  }
  return randomBytes(32).toString('hex')
}

export function hashPassword(plain) {
  const salt = randomBytes(16).toString('hex')
  const digest = pbkdf2Sync(plain, Buffer.from(salt, 'hex'), ITERATIONS, 32, 'sha256').toString('hex')
  return `pbkdf2$${ITERATIONS}$${salt}$${digest}`
}

export function verifyPassword(plain, stored) {
  if (!stored) return false
  const parts = String(stored).split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false
  const [, iters, salt, digest] = parts
  const calc = pbkdf2Sync(plain, Buffer.from(salt, 'hex'), Number(iters) || ITERATIONS, 32, 'sha256').toString('hex')
  const a = Buffer.from(calc)
  const b = Buffer.from(digest)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function randomPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  let out = 'M10'
  const bytes = randomBytes(9)
  for (let i = 0; i < 9; i++) out += alphabet[bytes[i] % alphabet.length]
  return out
}

function sign(payload) {
  return createHmac('sha256', secret()).update(payload).digest('hex').slice(0, 32)
}

export function issueSession(userId) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS }))
  const body = payload.toString('base64url')
  return `${body}.${sign(Buffer.from(body))}`
}

export function readSession(token) {
  if (!token || !String(token).includes('.')) return null
  const idx = String(token).lastIndexOf('.')
  const body = String(token).slice(0, idx)
  const sig = String(token).slice(idx + 1)
  const raw = Buffer.from(body)
  const expect = Buffer.from(sign(raw))
  const got = Buffer.from(sig)
  if (expect.length !== got.length || !timingSafeEqual(expect, got)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'))
    return payload.exp > Date.now() / 1000 ? payload.uid : null
  } catch {
    return null
  }
}

export function publicUser(db, user) {
  const team = user.team_id != null
    ? queryOne(db, 'SELECT name, region FROM sys_team WHERE id = ?', [user.team_id])
    : null
  const role = queryOne(db, 'SELECT scope FROM sys_role WHERE code = ?', [user.role])
  return {
    id: user.id,
    account: user.account,
    name: user.name,
    role: user.role,
    scope: role?.scope ?? 'SELF',
    teamId: user.team_id,
    teamName: team?.name ?? null,
    region: team?.region ?? null,
    mustChange: !!user.must_change,
  }
}

export function currentUser(db) {
  // 单用户版：免登录，固定返回库内第一个启用账号（通常是管理员，数据范围 ALL）
  const user = queryOne(db, 'SELECT * FROM sys_user WHERE active = 1 ORDER BY id LIMIT 1')
  if (!user) throw new ApiError('库内没有启用用户，请先初始化数据库', { http: 401 })
  return publicUser(db, user)
}

export function requireAdmin(user) {
  if (user.role !== 'admin') throw new ApiError('仅管理员可执行此操作', { http: 403 })
}

export function scopeSql(user, owner = 'owner_id', team = 'team_id') {
  // 行级数据范围：管理员=全部，经理=本团队，专员=仅本人。空串表示不加限制。
  if (user.scope === 'ALL') return ['', []]
  if (user.scope === 'TEAM') {
    if (team) return [`(${team} = ? OR ${owner} = ?)`, [user.teamId, user.id]]
    return [`${owner} IN (SELECT id FROM sys_user WHERE team_id = ?)`, [user.teamId]]
  }
  return [`${owner} = ?`, [user.id]]
}

export function setPassword(db, userId, plain, mustChange = 0) {
  execute(db, 'UPDATE sys_user SET pwd_hash = ?, must_change = ?, row_version = row_version + 1 WHERE id = ?',
    [hashPassword(plain), mustChange, userId])
  auditLogin(db, userId, '设置密码')
}

export function auditLogin(db, userId, action) {
  const user = queryOne(db, 'SELECT name FROM sys_user WHERE id = ?', [userId])
  execute(db,
    'INSERT INTO audit_log(actor_id,actor_name,obj_type,obj_id,action,acted_at) VALUES (?,?,?,?,?,?)',
    [userId, user?.name ?? null, 'auth', String(userId), action, now()],
  )
}
