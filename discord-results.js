// Server only. Results post only in a guild channel enabled with /pedalrush.
import {botCanUseChannel, channelEnabled, ensureBotSetup, playButton} from './discord-bot.js'
import {createHash} from 'node:crypto'
const {CLIENT_ID, DISCORD_BOT_TOKEN} = process.env
const icons = {Pedales: '🏎️', Mando: '🎮', 'Táctil': '📱'}
const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max
export function valid(r) {
  if (!r || r.mode !== 'Control' || !integer(r.count, 1e6) || r.count < 3 ||
    !integer(r.score, (r.count - 3) * 500) || r.score % 25 || !integer(r.combo, r.count - 3) ||
    !integer(r.accuracy, 100) || ![r.brake, r.gas].every(v => v === null || integer(v, 100))) return false
  return Array.isArray(r.inputs) && r.inputs.length > 0 && r.inputs.length <= 3 && r.inputs.every(i => Object.hasOwn(icons, i)) &&
    Array.isArray(r.marks) && r.marks.length === Math.min(r.count, 44) && r.marks.every(i => integer(i, 2)) && r.marks.at(-1) === 2
}
async function request(path, method = 'GET', body, bearer) {
  const res = await fetch('https://discord.com/api/v10' + path, {
    method, headers: {
      Authorization: bearer ? 'Bearer ' + bearer : 'Bot ' + DISCORD_BOT_TOKEN,
      'Content-Type': 'application/json'
    }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(6000)
  })
  if (!res.ok) throw Object.assign(Error('Discord request failed'), {status: res.status})
  return res.json()
}
const queues = new Map(), cards = new Map()
async function withCard(key, work) {
  const task = (queues.get(key) || Promise.resolve()).catch(() => {}).then(work)
  queues.set(key, task)
  try { return await task } finally { if (queues.get(key) === task) queues.delete(key) }
}
export async function publish({report: r, instance, access, cardId}, send) {
  if (!DISCORD_BOT_TOKEN || !CLIENT_ID) return send(503)
  if (!valid(r) || typeof instance !== 'string' || !/^[-_a-zA-Z0-9]{1,160}$/.test(instance) ||
    typeof access !== 'string' || !access || access.length > 512) return send(400)
  try {
    await ensureBotSetup().catch(() => {})
    const auth = await request('/oauth2/@me', 'GET', undefined, access)
    const user = auth.user
    if (auth.application?.id !== CLIENT_ID || !user?.id) return send(401)
    const active = await request('/applications/' + CLIENT_ID + '/activity-instances/' + instance)
    const channel = active.location?.channel_id
    if (active.application_id !== CLIENT_ID || active.instance_id !== instance ||
      active.location?.kind !== 'gc' || !active.location.guild_id || !active.users?.includes(user.id) ||
      !/^\d{15,22}$/.test(channel)) return send(403)
    try { await botCanUseChannel(channel) }
    catch { return send(403, {error: 'bot_missing'}) }
    let enabled = false
    try { enabled = await channelEnabled(channel) }
    catch { return send(403, {error: 'bot_missing'}) }
    if (!enabled) return send(403, {error: 'channel_required'})
    const path = '/channels/' + channel + '/messages'
    const now = Date.now(), date = ts => new Date(ts).toISOString().slice(0, 10)
    const day = r.day
    if (day !== date(now) && day !== date(now - 86400000)) return send(400)
    const title = 'Pedal Rush · ' + r.mode + ' · ' + day
    const key = channel + title
    return await withCard(key, async () => {
      const cache = cards.get(key)
      const isCard = m => m?.author?.id === CLIENT_ID && m.embeds?.[0]?.title === title
      const ref = cache?.id || cardId
      let prior
      if (typeof ref === 'string' && /^\d{15,22}$/.test(ref)) {
        const message = await request(path + '/' + ref).catch(e => { if (e.status !== 404) throw e })
        if (isCard(message)) prior = message
      }
      if (!prior) {
        let before = ''
        const start = Date.parse(day + 'T00:00:00Z')
        for (let page = 0; page < 6; page++) {
          const recent = await request(path + '?limit=100' + before)
          prior = recent.find(isCard)
          if (prior || recent.length < 100 || Date.parse(recent.at(-1).timestamp) < start) break
          before = '&before=' + recent.at(-1).id
        }
      }
      const ranking = new Map(prior && prior.id === cache?.id ? cache.ranking : [])
      const rows = prior?.embeds?.[0]?.fields?.[0]?.value || ''
      for (const match of rows.matchAll(/<@(\d+)> · (\d+) pts ([^\n]+)/g)) ranking.set(match[1], {score: Number(match[2]), icon: match[3]})
      const previous = ranking.get(user.id)?.score
      if (previous === undefined || r.score > previous)
        ranking.set(user.id, {score: r.score, icon: r.inputs.map(i => icons[i]).join('')})
      const top = [...ranking].sort((a, b) => b[1].score - a[1].score).slice(0, 5)
        .map(([id, {score, icon}], i) => (i === 0 ? '👑' : (i + 1) + '.') + ' <@' + id + '> · ' + score + ' pts ' + icon).join('\n')
      const cells = r.marks.map(v => ['🟥', '🟦', '⬛'][v])
      const fmt = v => v === null ? '—' : v + '%'
      const lines = []
      while (cells.length) lines.push(cells.splice(0, 11).join(''))
      const embed = {
        title, color: 0xc2ff39, author: {name: user.global_name || user.username},
        description: '🏁 **' + (user.global_name || user.username) + ' finished a run**\n**' + r.score + ' pts** · ' + r.accuracy + '% accuracy · Combo ×' + r.combo +
          '\nLevel ' + r.count + ' · ' + r.inputs.map(i => ({Pedales: 'Pedals', Mando: 'Controller', 'Táctil': 'Touch'}[i])).join(' + ') +
          '\nBrake ' + fmt(r.brake) + ' · Throttle ' + fmt(r.gas) + '\n\n' + lines.join('\n') + '\n🟥 Brake · 🟦 Throttle · ⬛ Crash',
        fields: [{name: 'Channel top 5 · UTC', value: top || 'No scores yet'}],
        footer: {text: r.count > 44 ? 'Last 44 targets · Project.D' : 'Project.D · Pedal Rush'}
      }
      if (user.avatar) embed.author.icon_url = 'https://cdn.discordapp.com/avatars/' + user.id + '/' + user.avatar + '.png?size=128'
      const payload = {embeds: [embed], components: [playButton], allowed_mentions: {parse: []}}
      const written = prior ? await request(path + '/' + prior.id, 'PATCH', payload)
        : await request(path, 'POST', {
          ...payload, enforce_nonce: true,
          nonce: createHash('sha256').update(channel + title).digest('hex').slice(0, 24)
        })
      if (cards.size >= 256) cards.delete(cards.keys().next().value)
      cards.set(key, {id: written.id, ranking})
      return send(200, {updated: Boolean(prior), best: Math.max(previous || 0, r.score), cardId: written.id, posted: true})
    })
  } catch (err) {
    const status = [401, 403, 404, 429].includes(err.status) ? err.status : 502
    return send(status, status === 403 ? {error: 'bot_missing'} : {})
  }
}
