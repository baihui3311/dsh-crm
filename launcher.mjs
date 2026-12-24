// 开发期自检 + 伺服工具（不进 npm 包）：
//   node launcher.mjs selfcheck   临时数据目录建库 → 跑核心业务链路断言
//   node launcher.mjs serve       仅监听 127.0.0.1 起测试页 + API，人工过面板 UI
// 测试一律临时 dataDir，不在生产库造数。

import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { createEngine } from './server/engine.mjs'

const PKG_ROOT = dirname(fileURLToPath(import.meta.url))
const ROUTE_PREFIX = '/m10-crm'

const command = process.argv[2] ?? 'selfcheck'

if (command === 'selfcheck') {
  await selfcheck()
} else if (command === 'serve') {
  serve()
} else {
  console.error('用法：node launcher.mjs <selfcheck|serve>')
  process.exit(2)
}

async function selfcheck() {
  const dir = mkdtempSync(join(tmpdir(), 'm10crm-selfcheck-'))
  const checks = []
  const assert = (name, cond, detail = '') => {
    checks.push({ name, ok: !!cond, detail })
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
  }

  let engine = null
  try {
    engine = await createEngine({ dataDir: dir, withSeed: true, routePrefix: ROUTE_PREFIX })

    assert('引擎创建 + 迁移收敛', engine.migrated.some(m => m.startsWith('001_init')))
    assert('迁移脚本全量执行', ['001_init.sql', '003_fts.sql', '004_ai.sql', '005_ai_tune.sql'].every(s => engine.migrated.includes(s)), engine.migrated.join(', '))

    const call = async (method, path, body, query) => {
      const r = await engine.handleCore({
        pathAfterPrefix: `api/${path}`,
        method,
        query: query ?? {},
        bodyText: body === undefined ? '' : JSON.stringify(body),
        ip: '127.0.0.1',
      })
      return { status: r.status, json: r.json, raw: r.raw }
    }

    const health = await call('GET', 'health')
    assert('GET /api/health = 200', health.status === 200)

    const me = await call('GET', 'auth/me')
    assert('GET /api/auth/me 返回管理员', me.status === 200 && me.json?.data?.role === 'admin', JSON.stringify(me.json?.data))

    const nav = await call('GET', 'meta/nav')
    assert('GET /api/meta/nav = 200', nav.status === 200)

    const dicts = await call('GET', 'settings/dicts')
    assert('GET /api/settings/dicts = 200', dicts.status === 200)

    // 核心业务链路：建客户 → 建商机 → 推进阶段 → 赢单 → 合同 → 订单 → 发货 → 回款核销
    const cust = await call('POST', 'customers', { name: `自检客户-${Date.now()}`, industry: '装备制造', size: '100-499人' })
    assert('POST /api/customers 建客户', cust.status === 200 && cust.json?.data?.id, JSON.stringify(cust.json))
    const custId = cust.json?.data?.id

    const opp = await call('POST', 'opps', { name: '自检商机', customerId: custId, amountWan: 100, expectCloseDate: '2027-01-31' })
    assert('POST /api/opps 建商机', opp.status === 200 && opp.json?.data?.id, JSON.stringify(opp.json))
    const oppId = opp.json?.data?.id
    const contracts = await call('GET', 'p2/contracts')
    assert('GET /api/p2/contracts = 200', contracts.status === 200)

    // p2 核心闭环：合同 → 回款分期 → 下推订单 → 发货 → 签收 → 核销 → 合同回清联动
    if (custId) {
      const contract = await call('POST', 'p2/contracts', { customerId: custId, projectName: '自检合同', amount: 80 })
      assert('POST /api/p2/contracts 建合同', contract.status === 200 && contract.json?.data?.code, JSON.stringify(contract.json))
      const contractId = contract.json?.data?.id
      if (contractId) {
        const plans = await call('POST', `p2/contracts/${contractId}/plans`, {
          plans: [{ periodName: '预付款', amount: 80, dueDate: '2027-06-30' }],
        })
        assert('POST plans 生成回款分期', plans.status === 200 && plans.json?.data?.codes?.length === 1, JSON.stringify(plans.json))

        const order = await call('POST', 'p2/orders', { contractId, lines: [{ product: 'MES', qty: 1, price: 80 }] })
        assert('POST /api/p2/orders 下推订单', order.status === 200 && order.json?.data?.code, JSON.stringify(order.json))
        const orderId = order.json?.data?.id

        if (orderId) {
          const ship = await call('POST', `p2/orders/${orderId}/ship`, { qty: 1, logistics: '厂商直发' })
          assert('POST ship 订单发货', ship.status === 200 && ship.json?.data?.code, JSON.stringify(ship.json))
          const shipId = ship.json?.data?.id
          if (shipId) {
            const sign = await call('POST', `p2/shipments/${shipId}/sign`, {})
            assert('POST sign 发货签收', sign.status === 200, JSON.stringify(sign.json))
          }
        }

        const payments = await call('GET', 'p2/payments')
        const planRow = (payments.json?.data?.rows ?? []).find(r => r.contract_id === contractId)
        assert('GET /api/p2/payments 含新分期', !!planRow)
        if (planRow) {
          const wo = await call('POST', `p2/plans/${planRow.id}/writeoff`, { amount: 80, method: '银行转账' })
          assert('POST writeoff 回款核销', wo.status === 200 && wo.json?.data?.planClosed === true, JSON.stringify(wo.json))
        }
        const after = await call('GET', 'p2/contracts')
        const afterRow = (after.json?.data?.rows ?? []).find(r => r.id === contractId)
        assert('合同联动置「已回清」', afterRow?.status === '已回清', `status=${afterRow?.status}`)
      }
    }

    if (oppId) {
      const dash = await call('GET', 'dashboard')
      assert('GET /api/dashboard = 200', dash.status === 200)
      const analytics = await call('GET', 'analytics', undefined, { range: '90' })
      assert('GET /api/analytics = 200', analytics.status === 200)
    }

    const ai = await call('GET', 'ai/status')
    assert('GET /api/ai/status = 200（未配 Key 降级）', ai.status === 200)

    const fail = checks.filter(c => !c.ok)
    console.log(`\nselfcheck：${checks.length - fail.length}/${checks.length} 通过`)
    if (fail.length) process.exitCode = 1
  } finally {
    try { engine?.close() } catch {}
    try { rmSync(dir, { recursive: true, force: true }) } catch {}
  }
}

function serve() {
  const dir = join(tmpdir(), `m10crm-serve-${process.pid}`)
  let engine = null
  try {
    engine = createEngine({ dataDir: dir, withSeed: true, routePrefix: ROUTE_PREFIX })
  } catch (e) {
    console.error('引擎创建失败：', e)
    process.exit(1)
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    const p = url.pathname
    const send = (status, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
      res.end(body)
    }
    if (!engine) return send(503, JSON.stringify({ code: 503, msg: '引擎启动中', data: null }))
    // 静态资源映射（与宿主伺服形态一致：web 同源面直接可测，无需 ctx 桩）
    const STATIC = [
      ['/app.css', join(PKG_ROOT, 'web', 'app.css'), 'text/css; charset=utf-8'],
      ['/js/app.js', join(PKG_ROOT, 'web', 'js', 'app.js'), 'text/javascript; charset=utf-8'],
      ['/js/api.js', join(PKG_ROOT, 'web', 'js', 'api.js'), 'text/javascript; charset=utf-8'],
      ['/vendor/vue.esm-browser.prod.js', join(PKG_ROOT, 'web', 'vendor', 'vue.esm-browser.prod.js'), 'text/javascript; charset=utf-8'],
    ]
    if (p === `${ROUTE_PREFIX}/client.js`) {
      return send(200, readFileSync(join(PKG_ROOT, 'client.js')), 'text/javascript; charset=utf-8')
    }
    if (p === `${ROUTE_PREFIX}` || p === `${ROUTE_PREFIX}/`) {
      return send(200, readFileSync(join(PKG_ROOT, 'web', 'index.html')), 'text/html; charset=utf-8')
    }
    const stat = STATIC.find(([u]) => p === ROUTE_PREFIX + u)
    if (stat && existsSync(stat[1])) {
      return send(200, readFileSync(stat[1]), stat[2])
    }
    if (p.startsWith(`${ROUTE_PREFIX}/api/`)) {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const bodyText = Buffer.concat(chunks).toString('utf-8')
      const query = Object.fromEntries(url.searchParams)
      const pathAfterPrefix = p.slice(ROUTE_PREFIX.length + 1)
      const r = await engine.handleCore({ pathAfterPrefix, method: (req.method ?? 'GET').toUpperCase(), query, bodyText, ip: '127.0.0.1' })
      if (r.raw !== undefined) return send(r.status ?? 200, r.raw, r.contentType ?? 'text/plain')
      return send(r.status ?? 200, JSON.stringify(r.json))
    }
    send(404, JSON.stringify({ code: 404, msg: 'not found', data: null }))
  })

  server.listen(18090, '127.0.0.1', () => {
    console.log('M10 CRM 测试页：http://127.0.0.1:18090/m10-crm/  （Ctrl+C 停止；数据目录临时）')
  })

  const shutdown = () => { try { engine.close() } catch {} ; process.exit(0) }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
