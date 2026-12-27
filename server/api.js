import { interactions } from './discord/interactions.js'
import { publish, recover } from './discord/results.js'
import { launchAdmin } from './discord/admin.js'
import { adminWeb } from './discord/admin-web.js'
import { inspectApp, publicApp } from './discord/setup.js'
import { ensureBotSetup } from './discord/bot.js'
import { randomUUID } from 'node:crypto'

import { persistent, redis, store, rankingError } from './daily-store.js'
import { recordKey, utcDay } from '../src/game/report.js'
const { CLIENT_ID, CLIENT_SECRET } = process.env
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const send = (status, data = {}) => res.status(status).json(data)
  const action = req.query.action
  if (
    ['admin', 'admin-login', 'admin-callback', 'admin-logout'].includes(action)
  )
    return adminWeb(req, res, action)
  if (action === 'interactions') return interactions(req, send)
  if (action === 'recover') {
    if (
      !process.env.CRON_SECRET ||
      req.headers.authorization !== 'Bearer ' + process.env.CRON_SECRET
    )
      return send(401)
    await recover()
    return send(200)
  }
  if (action === 'ranking') {
    if (req.method !== 'GET' && req.method !== 'POST') return send(405)
    const day = utcDay()
    if (!persistent) return send(200, { day, shared: false, top: [], you: null })
    const raw = req.body?.id || req.query.id
    const id = typeof raw === 'string' && /^\d{15,22}$/.test(raw) ? raw : ''
    try {
      return send(200, await store.top(day, id))
    } catch (error) {
      return send(503, { error: rankingError(error) })
    }
  }
  if (action === 'config') {
    const cleanup = process.env.DISCORD_BOT_TOKEN
      ? recover().catch(() => {})
      : null
    const id = CLIENT_ID && CLIENT_SECRET ? CLIENT_ID : null
    let setup = null
    if (id) {
      try {
        setup = inspectApp(await publicApp(id))
      } catch {
        setup = null
      }
    }
    if (process.env.DISCORD_BOT_TOKEN) await ensureBotSetup().catch(() => {})
    await cleanup
    return send(200, {
      id,
      utc: Date.now(),
      persistent,
      autoResults: Boolean(process.env.DISCORD_BOT_TOKEN),
      setup,
    })
  }
  if (req.method !== 'POST') return send(405)
  if (!req.headers['content-type']?.startsWith('application/json'))
    return send(415)
  if (action === 'launch-admin') return launchAdmin(req.body, send)
  if (action === 'score' && (req.body?.report || req.body?.action === 'leave'))
    return publish(req.body, send)
  const { code, key, score } = req.body || {}
  try {
    if (action === 'login') {
      if (!CLIENT_ID || !CLIENT_SECRET) return send(503)
      if (typeof code !== 'string' || !code || code.length > 1024)
        return send(400)
      const grant = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        body: new URLSearchParams({
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          grant_type: 'authorization_code',
          code,
        }),
        signal: AbortSignal.timeout(7000),
      })
      if (!grant.ok) return send(401)
      const { access_token } = await grant.json()

      const me = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: 'Bearer ' + access_token },
        signal: AbortSignal.timeout(5000),
      })
      if (!me.ok) return send(401)
      const { id } = await me.json()
      const day = utcDay()
      const dailyBest =
        (await store.get(recordKey(id, day)).catch(() => null))?.report.score ||
        0
      if (!persistent)
        return send(200, { access_token, key: null, day, dailyBest })
      const session = randomUUID()
      try {
        const [best, last] = await Promise.all([
          redis('HMGET', 'pedal:score:' + id, 'best', 'last'),
          redis('SET', 'pedal:session:' + session, id, 'EX', 3600),
        ]).then((results) => results[0])
        return send(200, {
          access_token,
          key: session,
          day,
          dailyBest,
          best: Number(best),
          last: Number(last),
        })
      } catch {
        return send(200, { access_token, key: null })
      }
    }
    if (action !== 'score') return send(404)
    if (!persistent) return send(503)
    if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key))
      return send(401)
    if (!Number.isInteger(score) || score < 0 || score > 6170) return send(400)
    const id = await redis('GET', 'pedal:session:' + key)
    if (!id) return send(401)
    const best = await redis(
      'EVAL',
      `
      local best = math.max(tonumber(redis.call('HGET', KEYS[1], 'best') or '0'), tonumber(ARGV[1]))
      redis.call('HSET', KEYS[1], 'best', best, 'last', ARGV[1])
      return best
    `,
      1,
      'pedal:score:' + id,
      score,
    )
    return send(200, { best, last: score })
  } catch {
    return send(503)
  }
}
