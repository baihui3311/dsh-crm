// 路由层 auth：登录 / 登出 / 当前用户 / 改密 / 用户列表。
// 移植自 server/routers/auth.py（忠实移植，不优化不省略）。
//
// 会话适配说明：源版通过 response.set_cookie / delete_cookie 维护 m10_crm_session Cookie；
// 本插件引擎为单用户免登录模型（engine.handleCore 统一注入 ctx.user），响应契约无 Cookie 通道，
// login 改为把 issueSession 签发的 token 放进响应体下发以保留会话签发语义，logout 仅保留审计逻辑。
// pwd_hash 不出现在任何返回里（publicUser / users 的查询列均不含该列）。

import { createRouter } from '../router.mjs'
import { ApiError, ok } from '../common.mjs'
import { query as dbQuery, queryOne } from '../db.mjs'
import { verifyPassword, issueSession, publicUser, requireAdmin, setPassword, auditLogin } from '../auth.mjs'

export const router = createRouter()

router.post('/auth/login', async ctx => {
  const body = ctx.body || {}
  const account = String(body.account ?? '').trim()
  const password = String(body.password ?? '')
  if (!account || !password) {
    throw new ApiError('请填写账号与密码')
  }
  // 源版 auth.login(account, password) 的内联等价（server/auth.py）：
  // 账号不存在 / 已停用 → 401；密码不匹配 → 401；成功返回 public_user 形态。
  const row = queryOne(ctx.db, 'SELECT * FROM sys_user WHERE account = ?', [account])
  if (!row || !row.active) {
    throw new ApiError('账号不存在或已停用', { http: 401 })
  }
  if (!verifyPassword(password, row.pwd_hash)) {
    throw new ApiError('密码不正确', { http: 401 })
  }
  const user = publicUser(ctx.db, row)
  const token = issueSession(user.id) // 源版写入 Cookie；插件契约无 Cookie 通道，随响应体下发
  auditLogin(ctx.db, user.id, '登录成功')
  return ok({ user, mustChange: user.mustChange, token })
})

router.post('/auth/logout', async ctx => {
  const user = ctx.user // 源版 auth.current_user(request)
  // 源版 response.delete_cookie(...)：契约无 Cookie 通道，置空动作由前端清除本地凭证替代
  auditLogin(ctx.db, user.id, '退出登录')
  return ok(null, '已退出')
})

router.get('/auth/me', async ctx => {
  return ok(ctx.user)
})

router.post('/auth/password', async ctx => {
  const user = ctx.user
  const body = ctx.body || {}
  const row = queryOne(ctx.db, 'SELECT * FROM sys_user WHERE id = ?', [user.id])
  if (!verifyPassword(String(body.old ?? ''), row?.pwd_hash)) {
    throw new ApiError('原密码不正确')
  }
  const newPassword = String(body.new ?? '')
  if (newPassword.length < 8) {
    throw new ApiError('新密码至少 8 位')
  }
  setPassword(ctx.db, user.id, newPassword, 0)
  auditLogin(ctx.db, user.id, '修改密码')
  return ok(null, '密码已更新')
})

router.get('/auth/users', async ctx => {
  const user = ctx.user
  requireAdmin(user)
  const rows = dbQuery(
    ctx.db,
    `SELECT u.id,u.account,u.name,u.role,u.team_id,u.active,u.must_change,t.name AS team_name,t.region
     FROM sys_user u LEFT JOIN sys_team t ON t.id = u.team_id ORDER BY u.id`,
  )
  return ok(rows)
})
