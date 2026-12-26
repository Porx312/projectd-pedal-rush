// Server only. Results post only in a guild channel enabled with /pedalrush.
import { botCanUseChannel, channelEnabled, playButton } from './discord-bot.js'
import { createHash } from 'node:crypto'
import { store } from './daily-store.js'
import { valid } from './src/report.js'
export { valid }
const { CLIENT_ID, DISCORD_BOT_TOKEN } = process.env
const icons = { Pedales: '🏎️', Mando: '🎮', Táctil: '📱' }
async function request(path, method = 'GET', body, bearer) {
  const res = await fetch('https://discord.com/api/v10' + path, {
    method,
    headers: {
      Authorization: bearer ? 'Bearer ' + bearer : 'Bot ' + DISCORD_BOT_TOKEN,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
  })
  if (!res.ok)
    throw Object.assign(Error('Discord request failed'), { status: res.status })
  return res.json()
}
const queues = new Map(),
  cards = new Map()
async function withCard(key, work) {
  const task = (queues.get(key) || Promise.resolve()).catch(() => {}).then(work)
  queues.set(key, task)
  try {
    return await task
  } finally {
    if (queues.get(key) === task) queues.delete(key)
  }
}
async function instanceInfo(instance) {
  return request(
    '/applications/' +
      CLIENT_ID +
      '/activity-instances/' +
      encodeURIComponent(instance),
  )
}
const participating = (active, id) =>
  active.users?.some((u) => (u.id ?? u) === id)
export async function recover() {
  await store.recover(async (record) => {
    const active = await instanceInfo(record.instance).catch((e) => {
      if (e.status !== 404) throw e
    })
    if (
      active &&
      (!Array.isArray(active.users) || participating(active, record.id))
    )
      return false
    return writeCard(record)
  })
}
export async function publish(
  { report, instance, access, receipt, action },
  send,
) {
  if (!CLIENT_ID) return send(503)
  if (typeof receipt !== 'string' || !/^[-a-f0-9]{36}$/.test(receipt))
    return send(400)
  try {
    if (action === 'leave') {
      const posted = await store.check(receipt, writeCard)
      return send(posted === false ? 503 : 200, { posted: !!posted })
    }
    if (
      typeof access !== 'string' ||
      !access ||
      access.length > 512 ||
      !valid(report)
    )
      return send(400)
    const auth = await request('/oauth2/@me', 'GET', undefined, access)
    const user = auth.user
    if (auth.application?.id !== CLIENT_ID || !user?.id) return send(401)
    let channel = null
    if (
      DISCORD_BOT_TOKEN &&
      typeof instance === 'string' &&
      /^[-_a-zA-Z0-9]{8,200}$/.test(instance)
    ) {
      const active = await instanceInfo(instance).catch((e) => {
        if (e.status !== 404) throw e
      })
      if (
        active?.application_id === CLIENT_ID &&
        active.instance_id === instance &&
        active.location?.kind === 'gc' &&
        active.location.guild_id &&
        participating(active, user.id) &&
        /^\d{15,22}$/.test(active.location.channel_id)
      )
        channel = active.location.channel_id
    }
    const {
      day,
      mode,
      count,
      score,
      combo,
      accuracy,
      brake,
      gas,
      inputs,
      marks,
    } = report
    if (!score) return send(200, { best: 0, queued: false })
    const best = await store.save({
      id: user.id,
      username: user.global_name || user.username,
      avatar: user.avatar,
      channel,
      instance: channel ? instance : null,
      receipt,
      report: {
        day,
        mode,
        count,
        score,
        combo,
        accuracy,
        brake,
        gas,
        inputs,
        marks,
      },
    })
    return send(200, {
      best: best.report.score,
      queued: !!channel && best.receipt === receipt && !best.posted,
    })
  } catch (err) {
    return send([401, 403, 429].includes(err.status) ? err.status : 503)
  }
}
async function writeCard({ id, username, avatar, channel, report: r }) {
  if (
    !channel ||
    !DISCORD_BOT_TOKEN ||
    !(await botCanUseChannel(channel)) ||
    !(await channelEnabled(channel))
  )
    return false
  const user = { id, username, avatar }
  const path = '/channels/' + channel + '/messages'
  const day = r.day,
    title = 'Pedal Rush · Control v2 · ' + day
  const key = channel + title
  return await withCard(key, async () => {
    const cache = cards.get(key)
    const isCard = (m) =>
      Boolean(CLIENT_ID) &&
      (m?.author?.id === CLIENT_ID || m?.application_id === CLIENT_ID) &&
      m.embeds?.[0]?.title === title
    const ref = cache?.id
    let prior
    if (typeof ref === 'string' && /^\d{15,22}$/.test(ref)) {
      const message = await request(path + '/' + ref).catch((e) => {
        if (e.status !== 404) throw e
      })
      if (isCard(message)) prior = message
    }
    if (!prior) {
      let before = ''
      const start = Date.parse(day + 'T00:00:00Z')
      for (let page = 0; page < 6; page++) {
        const recent = await request(path + '?limit=100' + before)
        prior = recent.find(isCard)
        if (
          prior ||
          recent.length < 100 ||
          Date.parse(recent.at(-1).timestamp) < start
        )
          break
        before = '&before=' + recent.at(-1).id
      }
    }
    const ranking = new Map(
      prior && prior.id === cache?.id ? cache.ranking : [],
    )
    const rows = prior?.embeds?.[0]?.fields?.[0]?.value || ''
    for (const match of rows.matchAll(/<@(\d+)> · (\d+) pts ([^\n]+)/g))
      ranking.set(match[1], { score: Number(match[2]), icon: match[3] })
    const previous = ranking.get(user.id)?.score
    if (previous !== undefined && previous >= r.score) return true

    ranking.set(user.id, {
      score: r.score,
      icon: r.inputs.map((i) => icons[i]).join(''),
    })
    const top = [...ranking]
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 5)
      .map(
        ([id, { score, icon }], i) =>
          (i === 0 ? '👑' : i + 1 + '.') +
          ' <@' +
          id +
          '> · ' +
          score +
          ' pts ' +
          icon,
      )
      .join('\n')
    const cells = r.marks.map((v) => ['🟥', '🟦', '⬛'][v])
    const fmt = (v) => (v === null ? '—' : v + '%')
    const lines = []
    while (cells.length) lines.push(cells.splice(0, 11).join(''))
    const embed = {
      title,
      color: 0xffc42c,
      author: { name: user.global_name || user.username },
      description:
        '🏁 **PEDAL RUSH**\n<@' +
        user.id +
        '> set a new personal best!\n**' +
        r.score.toLocaleString('en-US') +
        ' PTS** · ' +
        r.accuracy.toFixed(1) +
        '% accuracy · Best combo ×' +
        r.combo +
        '\nLevel ' +
        r.count +
        ' · ' +
        r.inputs
          .map(
            (i) =>
              ({ Pedales: 'Pedals', Mando: 'Controller', Táctil: 'Touch' })[i],
          )
          .join(' + ') +
        '\nBrake ' +
        fmt(r.brake) +
        ' · Throttle ' +
        fmt(r.gas) +
        '\n\n' +
        lines.join('\n') +
        '\n🟥 Brake · 🟦 Throttle · ⬛ Crash',
      fields: [{ name: 'Channel top 5 · UTC', value: top || 'No scores yet' }],
      footer: {
        text:
          r.count > 44
            ? 'Last 44 targets · Project.D'
            : 'Project.D · Pedal Rush',
      },
    }
    if (user.avatar)
      embed.author.icon_url =
        'https://cdn.discordapp.com/avatars/' +
        user.id +
        '/' +
        user.avatar +
        '.png?size=128'
    const payload = {
      embeds: [embed],
      components: [playButton],
      allowed_mentions: { parse: [] },
    }
    const written = prior
      ? await request(path + '/' + prior.id, 'PATCH', payload)
      : await request(path, 'POST', {
          ...payload,
          enforce_nonce: true,
          nonce: createHash('sha256')
            .update(channel + title)
            .digest('hex')
            .slice(0, 24),
        })
    if (cards.size >= 256) cards.delete(cards.keys().next().value)
    cards.set(key, { id: written.id, ranking })
    return true
  })
}
