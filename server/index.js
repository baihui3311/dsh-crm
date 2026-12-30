// M10 CRM · DSH 插件服务端入口
// 契约：export apply(ctx, config)；失败上抛 {ok:false,message}；
// 两路注册（exact 挂 client.js 产物 / prefix 挂 API）；ctx.effect 登记清理。

import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEngine } from './engine.mjs'

export const PANEL_ID = 'm10-crm.main'
export const ROUTE_PREFIX_DEFAULT = '/m10-crm'

export const name = 'dsh-plugin-m10-crm'
export const version = '0.1.0'
// 模块级服务依赖声明：webServer 缺失时条目 pending 而非崩（aipp 同款）
export const inject = ['webServer']

export function apply(ctx, config = {}) {
  const routePrefix = String(config.routePrefix ?? ROUTE_PREFIX_DEFAULT)

  let engine
  try {
    engine = createEngine({ ...config, routePrefix })
  } catch (e) {
    throw { ok: false, message: `本地数据初始化失败：${e?.message ?? e}` }
  }

  // 排查探针：确认 apply 是否随重装重新执行
  try {
    engine.db.prepare('INSERT INTO audit_log(obj_type,obj_id,action,acted_at) VALUES (?,?,?,?)')
      .run('dsh-apply', 'probe', 'apply 执行', new Date().toISOString().slice(0, 19).replace('T', ' '))
  } catch { /* 审计失败不影响 */ }

  // 读包内静态资源备好伺服（路径相对 import.meta.url 定位，勿依赖 cwd）
  let assets = new Map()
  try { assets = loadAssetsSync() } catch (e) { console.error('[dsh-plugin-m10-crm] load assets failed:', e?.message) }

  const handler = wrapHandler(engine, routePrefix, assets)

  // 左下角用户与 Harness 登录身份对齐：Host ctx 上的 deepseekAccount 服务
  // （官方可选访问 ctx.get，部分时序下服务晚于插件挂载，做几次延迟重试）。
  // 取登录账号的平台资料名（getProfile → AccountProfile.name）注入显示层；
  // 结果写审计便于排查；未登录/资料缺失时静默，保持库内用户名。
  let bridged = false
  const bridgeDshUser = (attempt = 0) => {
    if (bridged) return
    let acc
    try { acc = ctx.get('deepseekAccount') } catch { acc = undefined }
    if (!acc || typeof acc.getProfile !== 'function') {
      if (attempt < 5) setTimeout(() => { try { bridgeDshUser(attempt + 1) } catch {} }, 3000)
      return
    }
    bridged = true
    const client = { version: '0.1.9', locale: 'zh-CN', timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60 }
    acc.getProfile(client).then(profile => {
      engine.setDshProfile(profile ?? null)
      const p = profile && profile.status === 'ready' ? profile.value : null
      // 与 Harness 账号区显示同源：profile.name（平台资料里填什么就显示什么）
      const name = p && p.name ? String(p.name) : null
      if (name) engine.setDshName(name)
    }).catch(() => {})
  }
  bridgeDshUser()

  // AI 问答与 Harness 模型接入对齐：Host ctx 上的 llm 服务（模型池适配器注册表）
  // + agentDefaultModel（DSH 默认模型选择），把「流式模型调用」桥接给 CRM。
  // 服务晚于插件挂载时做几次延迟重试；拿到后注入 engine（chat 优先走此路径）。
  let llmBridged = false
  const bridgeDshLlm = (attempt = 0) => {
    if (llmBridged) return
    let llm
    let adm
    try {
      llm = ctx.get('llm')
      adm = ctx.get('agentDefaultModel')
    } catch { llm = undefined }
    if (!llm || typeof llm.stream !== 'function' || !adm || typeof adm.currentSelection !== 'function') {
      if (attempt < 6) setTimeout(() => { try { bridgeDshLlm(attempt + 1) } catch {} }, 4000)
      return
    }
    const sel = adm.currentSelection()
    llmBridged = true
    engine.setDshLlm(async (messages, system, signal, sessionId) => {
      const cur = adm.currentSelection?.() ?? sel
      const provider = cur?.provider ?? sel.provider
      const model = cur?.model ?? sel.model
      // DSH llm 适配器期望 content 为 ContentBlock 数组；CRM 内部是纯字符串
      const norm = messages.map(m => ({
        role: m.role,
        content: typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content,
      }))
      const out = []
      const options = { provider, model, messages: norm }
      if (signal) options.signal = signal
      if (sessionId) options.sessionId = sessionId
      if (system) options.system = system
      for await (const chunk of llm.stream(options)) {
        if (chunk.type === 'text-delta') out.push(chunk.text)
        if (chunk.type === 'finish' && chunk.reason?.kind === 'error') {
          throw new Error(chunk.reason.failure?.message ?? 'DSH model call failed')
        }
      }
      return out.join('')
    }, `${sel.provider} · ${sel.model}`)
  }
  bridgeDshLlm()
  setTimeout(() => { try { bridgeDshLlm() } catch {} }, 6000)
  setTimeout(() => { try { bridgeDshLlm() } catch {} }, 15000)

  // 同源路由注册（幂等）：inject 即时回调 + 启动轮询兜底。
  // aipp 实测：webServer 服务组装时序存在间歇竞态——inject 回调可能不触发，
  // 轮询直到注册成功；auth: 'anonymous' 必须显式声明（桌面壳页面靠 URL token
  // 鉴权，iframe 导航请求带不上凭据，缺省 required 会 401 空响应 = 面板空白根因）。
  let registered = false
  const registerRoutes = scope => {
    if (registered) return null
    try {
      // 兼容两种传入形态：inject 回调给 { webServer } 包装或服务实例本身（aipp 同款）
      const svc = scope && scope.webServer ? scope.webServer : scope
      if (!svc || typeof svc.register !== 'function') return null
      const disposers = []
      disposers.push(svc.register({ kind: 'exact', path: `${routePrefix}/client.js`, handler, auth: 'anonymous' }))
      disposers.push(svc.register({ kind: 'prefix', path: routePrefix, handler, auth: 'anonymous' }))
      registered = true
      console.info(`[dsh-plugin-m10-crm] webServer routes registered: ${routePrefix}/*`)
      // 必须把路由 disposer 交给宿主（返回给 inject）：否则条目卸载时路由成孤儿，
      // 重装后 duplicate throw、旧路由（无 auth）一直生效——面板 401 空白（实测教训）
      return () => { for (const d of disposers) { try { d() } catch { /* 已清理 */ } } }
    } catch (e) {
      console.error('[dsh-plugin-m10-crm] webServer registration failed:', e?.message)
      if (String(e?.message ?? '').toLowerCase().includes('duplicate')) {
        // 同路径孤儿路由占位（旧实例无 disposer 残留）：本进程内无法替换，需重启 Harness
        registered = true
        console.error('[dsh-plugin-m10-crm] duplicate route: an orphan route from a previous instance occupies ' + routePrefix + ' — restart Harness to clear it')
      }
      return null
    }
  }
  // ctx.inject 回调的返回值作为注册的清理函数，由宿主在条目卸载时调用
  ctx.inject(['webServer'], scope => registerRoutes(scope))
  ctx.effect(() => {
    const t = setInterval(() => {
      if (registered) { clearInterval(t); return }
      const ws = typeof ctx.get === 'function' ? ctx.get('webServer') : null
      registerRoutes(ws)
      if (registered) clearInterval(t)
    }, 3000)
    setTimeout(() => { clearInterval(t) }, 300000)
    return () => clearInterval(t)
  }, 'dsh-plugin-m10-crm: webServer registration retry')

  ctx.effect(() => {
    // setup 直接返回清理函数（宿主卸载/停用时调用；aipp/mold/erp 同款单层形态）
    return () => {
      try { engine.close() } catch { /* 已关闭 */ }
    }
  }, 'dsh-plugin-m10-crm: engine close')

}

// 包内静态资源：client.js（宿主拉取）+ web 同源面（iframe SPA）
function loadAssetsSync() {
  const read = rel => {
    try { return readFileSync(new URL(`../${rel}`, import.meta.url)) } catch { return null }
  }
  const map = new Map()
  const JS = 'text/javascript; charset=utf-8'
  const specs = [
    ['client.js', 'client.js', JS],
    ['index.html', 'web/index.html', 'text/html; charset=utf-8'],
    ['app.css', 'web/app.css', 'text/css; charset=utf-8'],
    ['js/app.js', 'web/js/app.js', JS],
    ['js/api.js', 'web/js/api.js', JS],
    ['vendor/vue.esm-browser.prod.js', 'web/vendor/vue.esm-browser.prod.js', JS],
  ]
  for (const [key, rel, type] of specs) {
    const body = read(rel)
    if (body) map.set(key, { body, contentType: type })
  }
  return map
}

// 兼容两种宿主回调形态：Node 风格 (req,res) 与契约风格 (request)→response
function wrapHandler(engine, routePrefix, assets) {
  return function handle(a, b) {
    if (b && typeof b.end === 'function') {
      return dispatchNode(engine, routePrefix, assets, a, b)
    }
    return dispatchContract(engine, routePrefix, assets, a)
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' }

// ---- Node 风格外壳 ----
async function dispatchNode(engine, routePrefix, assets, req, res) {
  try {
    const url = new URL(req.url, 'http://local')
    const bodyText = await readBody(req)
    const request = {
      method: (req.method ?? 'GET').toUpperCase(),
      pathname: url.pathname,
      query: Object.fromEntries(url.searchParams),
      bodyText,
      ip: req.socket?.remoteAddress ?? '',
    }
    const resp = await serveCore(engine, routePrefix, assets, request)
    sendNode(res, resp)
  } catch (e) {
    sendNode(res, errorResponse(e))
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    req.on('error', reject)
  })
}

function sendNode(res, resp) {
  const headers = { ...NO_STORE }
  if (resp.json !== undefined) {
    headers['Content-Type'] = 'application/json; charset=utf-8'
    const body = Buffer.from(JSON.stringify(resp.json), 'utf-8')
    res.writeHead(resp.status ?? 200, headers)
    res.end(body)
    return
  }
  if (resp.raw !== undefined) {
    headers['Content-Type'] = resp.contentType ?? 'application/octet-stream'
    res.writeHead(resp.status ?? 200, headers)
    res.end(resp.raw)
    return
  }
  if (resp.filename !== undefined) {
    headers['Content-Type'] = resp.contentType ?? 'application/octet-stream'
    headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(resp.filename)}`
    res.writeHead(resp.status ?? 200, headers)
    res.end(resp.raw ?? Buffer.alloc(0))
    return
  }
  res.writeHead(500, headers)
  res.end(Buffer.from(JSON.stringify({ code: 500, msg: 'empty response', data: null }), 'utf-8'))
}

// ---- 契约风格外壳：request 结构化对象，返回内部响应结构（三形态）----
async function dispatchContract(engine, routePrefix, assets, request) {
  try {
    const parsed = parseContractRequest(request)
    return await serveCore(engine, routePrefix, assets, parsed)
  } catch (e) {
    return errorResponse(e)
  }
}

function parseContractRequest(request) {
  let pathname = '/'
  const query = {}
  if (typeof request?.url === 'string') {
    const u = new URL(request.url, 'http://local')
    pathname = u.pathname
    for (const [k, v] of u.searchParams) query[k] = v
  } else if (typeof request?.path === 'string') {
    pathname = request.path
    Object.assign(query, request?.query ?? {})
  }
  let bodyText = ''
  const raw = request?.body
  if (typeof raw === 'string') bodyText = raw
  else if (raw !== undefined && raw !== null) bodyText = JSON.stringify(raw)
  return {
    method: String(request?.method ?? 'GET').toUpperCase(),
    pathname,
    query,
    bodyText,
    ip: request?.ip ?? '',
  }
}

// ---- 分发核心 ----
async function serveCore(engine, routePrefix, assets, request) {
  const { method, pathname } = request

  if (!pathname.startsWith(`${routePrefix}/`)) {
    return { status: 404, json: { code: 404, msg: 'not found', data: null } }
  }
  const rel = pathname.slice(routePrefix.length) // '' | '/xxx'
  if (method === 'GET') {
    if (rel === '/' || rel === '') {
      const index = assets.get('index.html')
      if (index) return { status: 200, raw: index.body, contentType: index.contentType }
    } else {
      const key = rel.slice(1)
      const asset = assets.get(key)
      if (asset) return { status: 200, raw: asset.body, contentType: asset.contentType }
    }
  }
  const pathAfterPrefix = rel.startsWith('/') ? rel.slice(1) : rel
  return engine.handleCore({ ...request, pathAfterPrefix })
}

function errorResponse(e) {
  if (e && typeof e === 'object' && 'msg' in e && 'http' in e) {
    return { status: e.http, json: { code: e.code, msg: e.msg, data: null } }
  }
  const trace = String(Date.now() % 1000000).padStart(6, '0')
  try {
    // 与 Python 版一致：未处理异常写审计，留 trace + 堆栈供排查
    import('./db.mjs').then(({ getDefaultDb, dbNow }) => {
      const db = getDefaultDb()
      if (db) {
        db.prepare('INSERT INTO audit_log(obj_type,obj_id,action,after_value,acted_at) VALUES (?,?,?,?,?)')
          .run('server-error', 'unhandled', '未处理异常', `trace=${trace} ${e?.name ?? 'Error'}: ${e?.message ?? e}\nSTACK: ${String(e?.stack ?? '').slice(0, 700)}`, dbNow())
      }
    }).catch(() => {})
  } catch { /* 审计失败不影响响应 */ }
  return { status: 500, json: { code: 500, msg: `服务内部错误（trace ${trace}）`, data: null } }
}
