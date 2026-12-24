// 迷你路由器：对齐 FastAPI 用法（装饰器注册 → 表驱动分发）。
// 路径参数用 :name 形态；handler 收到统一上下文 { user, query, body, params, request, ip }，
// 返回数据即按 ok(data) 信封包装；抛 ApiError 由分发层转 {code,msg,data} 响应。

import { ApiError, ok } from './common.mjs'

export function createRouter() {
  const routes = []

  const add = method => (path, handler) => {
    routes.push({ method, path, segs: path.split('/').filter(Boolean), handler })
  }

  const api = {
    routes,
    get: add('GET'),
    post: add('POST'),
    patch: add('PATCH'),
    put: add('PUT'),
    delete: add('DELETE'),
  }
  return api
}

export function matchRoute(routes, method, pathPathname) {
  const parts = pathPathname.split('/').filter(Boolean)
  for (const r of routes) {
    if (r.method !== method) continue
    if (r.segs.length !== parts.length) continue
    const params = {}
    let hit = true
    for (let i = 0; i < r.segs.length; i++) {
      const seg = r.segs[i]
      if (seg.startsWith(':')) {
        params[seg.slice(1)] = decodeURIComponent(parts[i])
      } else if (seg !== parts[i]) {
        hit = false
        break
      }
    }
    if (hit) return { route: r, params }
  }
  return null
}

// 把一个 router 的所有路由挂到统一路由表
export function mount(table, router) {
  for (const r of router.routes) table.push(r)
}
