// 引擎组装：数据目录解析、建库迁移、路由表装配、API 分发核心、生命周期关闭。

import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { mkdirSync } from 'node:fs'
import { openDb, initDb, pragmas, setDefaultDb, dbNow, setDshModelName } from './db.mjs'
import { ApiError, ok } from './common.mjs'
import { matchRoute } from './router.mjs'
import { createScheduler } from './scheduler.mjs'
import { currentUser } from './auth.mjs'
import * as rAnalytics from './routers/analytics.mjs'
import * as rAuth from './routers/auth.mjs'
import * as rAi from './routers/ai.mjs'
import * as rCustomers from './routers/customers.mjs'
import * as rDashboard from './routers/dashboard.mjs'
import * as rLeads from './routers/leads.mjs'
import * as rMeta from './routers/meta.mjs'
import * as rOpps from './routers/opps.mjs'
import * as rP2 from './routers/p2.mjs'
import * as rPool from './routers/pool.mjs'
import * as rRecords from './routers/records.mjs'
import * as rSettings from './routers/settings.mjs'

export function resolveDataDir(config = {}) {
  // 数据目录必须在用户目录、与插件包解耦（卸载不删数据）
  if (config.dataDir) return config.dataDir
  if (config.dbPath) return dirname(config.dbPath)
  if (process.env.M10_CRM_DB) return dirname(process.env.M10_CRM_DB)
  return join(homedir(), '.dsh-m10-crm', 'data')
}

export function resolveDbPath(config = {}) {
  if (config.dbPath) return config.dbPath
  if (process.env.M10_CRM_DB) return process.env.M10_CRM_DB
  return join(resolveDataDir(config), 'm10_crm.db')
}

export function createEngine(config = {}) {
  const routePrefix = String(config.routePrefix ?? '/m10-crm')
  const dataDir = resolveDataDir(config)
  const dbPath = resolveDbPath(config)
  mkdirSync(dataDir, { recursive: true })

  const db = openDb(dbPath)
  const ran = initDb(db, { withSeed: config.withSeed !== false })
  setDefaultDb(db)
  let dshUserName = null
  let dshProfileRaw = null
  let dshLlmBridge = null
  let dshModelName = null

  const scheduler = createScheduler(db)
  scheduler.start()

  // ---- 路由表装配（routers 逐个 mount 进来）----
  const table = []
  for (const mod of collectRouters(scheduler)) mountAll(table, mod.routes)

  // 引擎级兜底路由
  table.push({
    method: 'GET', segs: ['health'], handler: () =>
      ok({ version: engine.version, db: { path: dbPath, exists: true, pragmas: pragmas(db) } }),
  })
    table.push({
      method: 'GET', segs: ['ping'], handler: () => ok({ pong: true, at: new Date().toISOString() }),
    })
    // 临时诊断：观察 DSH 账号资料拉取状态（验证后移除）
    table.push({
      method: 'GET', segs: ['p2', 'dsh-debug'], handler: () =>
        ok({ dshUserName, dshProfileRaw: dshProfileRaw ?? null }),
    })

  const engine = {
    version: config.version ?? '0.1.0',
    dataDir,
    dbPath,
    db,
    scheduler,
    migrated: ran,

    setDshName(name) {
      if (name) dshUserName = String(name)
    },
    dshName() {
      return dshUserName
    },
    setDshProfile(raw) {
      dshProfileRaw = raw
    },
    dshProfile() {
      return dshProfileRaw
    },
    setDshLlm(bridge, modelName) {
      dshLlmBridge = typeof bridge === 'function' ? bridge : null
      setDshModelName(modelName ?? null)
    },
    dshLlm() {
      return dshLlmBridge
    },
    dshModel() {
      return dshModelName
    },

    close() {
      try { scheduler.stop() } catch { /* 已停止 */ }
      try { db.close() } catch { /* 已关闭 */ }
    },

    // API 分发核心：pathAfterPrefix 为去掉 `${routePrefix}/` 后的路径
    async handleCore({ pathAfterPrefix, method, query = {}, bodyText = '', ip = '' }) {
      if (!pathAfterPrefix.startsWith('api/')) {
        return { status: 404, json: { code: 404, msg: 'not found', data: null } }
      }
      const pathname = pathAfterPrefix.slice(4) // 去掉 'api/'
      let body = null
      if (bodyText) {
        try { body = JSON.parse(bodyText) } catch { throw new ApiError('请求体不是合法 JSON', { code: 1, http: 400 }) }
      }
      let user
      try {
        user = currentUser(db)
        if (dshUserName) user = { ...user, name: dshUserName }
      } catch (e) {
        return { status: e?.http ?? 401, json: { code: e?.code ?? 401, msg: e?.msg ?? String(e), data: null } }
      }
      const hit = matchRoute(table, method.toUpperCase(), pathname)
      if (!hit) return { status: 404, json: { code: 404, msg: 'not found', data: null } }
      const ctx = { user, query, body, params: hit.params, ip, db, routePrefix, method, path: pathname, scheduler,
        dshLlm: () => dshLlmBridge, dshModel: () => dshModelName }
      let data
      try {
        data = await hit.route.handler(ctx)
      } catch (e) {
        // ApiError → 业务错误响应（对齐 FastAPI exception_handler）
        if (e && typeof e === 'object' && 'msg' in e && 'http' in e) {
          return { status: e.http, json: { code: e.code, msg: e.msg, data: null } }
        }
        throw e
      }
      return { status: 200, json: data && typeof data === 'object' && 'code' in data ? data : ok(data) }
    },
  }

  return engine
}

function collectRouters(scheduler) {
  // 统一装配：12 个业务路由模块（顶部静态 import；统一挂 /api 前缀段）
  const mods = [
    rAnalytics, rAuth, rAi, rCustomers, rDashboard, rLeads,
    rMeta, rOpps, rP2, rPool, rRecords, rSettings,
  ]
  // 业务定时任务注册（如 pool 的回收扫描）：覆盖 scheduler.start() 里 fn=null 的占位
  for (const m of mods) {
    if (typeof m.registerSchedulerJobs === 'function') m.registerSchedulerJobs(scheduler)
  }
  return mods.map(m => m.router)
}

function mountAll(table, routes) {
  // 约定：table 中 segs 不含 'api' 段；handleCore 已去掉 'api/' 前缀后再匹配
  for (const r of routes) table.push(r)
}
