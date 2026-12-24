// 进程内定时任务：30 秒轮询；任务以「日期 + 任务名」做幂等键，进程重启当天不会重复跑。
// 语义与 Python 版 server/scheduler.py 对齐；Node 侧用 setInterval + unref，宿主卸载时 stop()。

import { dbNow } from './db.mjs'
import { queryOne } from './db.mjs'

export function createScheduler(db) {
  const jobs = new Map()
  const lastRun = new Map()
  let timer = null

  function register(name, paramKey, fn, defaultTime) {
    jobs.set(name, { param: paramKey, fn, default: defaultTime })
  }

  function jobTime(name) {
    const job = jobs.get(name)
    const row = queryOne(db, 'SELECT value FROM sys_param WHERE key = ?', [job.param])
    return row?.value || job.default
  }

  function tick(force = false) {
    const ran = []
    const nowStr = dbNow()
    const todayStr = nowStr.slice(0, 10)
    const hhmm = nowStr.slice(11, 16)
    for (const [name, job] of jobs) {
      if (typeof job.fn !== 'function') continue
      const want = jobTime(name)
      if (!force && hhmm < want) continue
      if (!force && lastRun.get(name) === todayStr) continue
      lastRun.set(name, todayStr)
      try {
        job.fn()
        ran.push(name)
      } catch (e) {
        // 批任务失败不影响主服务，留审计供人工重跑
        try {
          db.prepare('INSERT INTO audit_log(obj_type,obj_id,action,after_value,acted_at) VALUES (?,?,?,?,?)')
            .run('scheduler', name, '批任务失败', String(e?.message ?? e), nowStr)
        } catch { /* 审计失败不再抛 */ }
      }
    }
    return ran
  }

  function start() {
    if (timer) return
    register('recycle_scan', 'recycle_scan_cron', null, '02:00')
    register('overdue_scan', 'overdue_scan_cron', null, '09:00')
    timer = setInterval(() => { try { tick() } catch { /* 轮询异常不中断 */ } }, 30_000)
    timer.unref?.()
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null }
  }

  function status() {
    return {
      running: !!timer,
      jobs: [...jobs.entries()].map(([name, job]) => ({
        name, at: jobTime(name), implemented: typeof job.fn === 'function', lastRun: lastRun.get(name) ?? null,
      })),
    }
  }

  return { register, jobTime, tick, status, start, stop }
}
