// Server only. Results post only in a guild channel enabled with /pedalrush.
import { botCanUseChannel, channelEnabled, playButton } from './bot.js'
import { createHash } from 'node:crypto'
import { store } from '../daily-store.js'
import { valid } from '../../src/game/report.js'
import { devices } from '../../src/graphics/input-icons.js'
export { valid }
const { CLIENT_ID, DISCORD_BOT_TOKEN } = process.env
async function request(path, method = 'GET', body, bearer) {
  const multipart = body instanceof FormData
  const res = await fetch('https://discord.com/api/v10' + path, {
    method,
    headers: {
      Authorization: bearer ? 'Bearer ' + bearer : 'Bot ' + DISCORD_BOT_TOKEN,
      ...(!multipart && { 'Content-Type': 'application/json' }),
    },
    body: multipart ? body : body ? JSON.stringify(body) : undefined,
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
    let channel = null, guild = null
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
        /^\d{15,22}$/.test(active.location.guild_id) &&
        participating(active, user.id) &&
        /^\d{15,22}$/.test(active.location.channel_id)
      ) {
        channel = active.location.channel_id
        guild = active.location.guild_id
      }
    }
    const {
      day,
      mode,
      count,
      score,
      combo,
      accuracy,
      reactionMs,
      brake,
      gas,
      inputs,
      marks,
    } = report
    if (!score) return send(200, { best: 0, queued: false })
    const result = await store.save({
      id: user.id,
      username: user.global_name || user.username,
      avatar: user.avatar,
      guild,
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
        reactionMs,
        brake,
        gas,
        inputs,
        marks,
      },
    })
    return send(200, result)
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
  const path = '/channels/' + channel + '/messages'
  const day = r.day,
    title = '🏆 Top 10 · ' + day,
    driverTitle = 'Pedal Rush · Driver · ' + day + ' · ' + id,
    legacyTitle = 'Pedal Rush · Control v2 · ' + day
  const key = channel + title
  return await withCard(key, async () => {
    const cache = cards.get(key)
    const isBoard = (m) =>
      Boolean(CLIENT_ID) &&
      (m?.author?.id === CLIENT_ID || m?.application_id === CLIENT_ID) &&
      (m.embeds?.[1]?.title === title || m.embeds?.[0]?.title === title)
    const ref = cache?.id
    let prior
    if (typeof ref === 'string' && /^\d{15,22}$/.test(ref)) {
      const message = await request(path + '/' + ref).catch((e) => {
        if (e.status !== 404) throw e
      })
      if (isBoard(message)) prior = message
    }
    if (!prior) {
      let before = ''
      const start = Date.parse(day + 'T00:00:00Z')
      for (let page = 0; page < 6; page++) {
        const recent = await request(path + '?limit=100' + before)
        prior = recent.find(isBoard)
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
    const rows = [
      prior?.embeds?.[1]?.description || '',
      prior?.embeds?.[0]?.description || '',
      prior?.embeds?.[0]?.fields?.[0]?.value || '',
    ].join('\n')
    for (const match of rows.matchAll(/<@(\d+)> · (\d+) pts ?([^\n]*)/g))
      ranking.set(match[1], {
        score: Number(match[2]),
        icon: match[3].trim().replace(/🏎️?|🏁/gu, devices.Pedales.emoji),
      })
    const previous = ranking.get(id)?.score
    const inputs = [...new Set(r.inputs)].map(i => devices[i])
    if (previous === undefined || r.score > previous)
      ranking.set(id, { score: r.score, icon: inputs.map(i => i.emoji).join('') })
    const top = [...ranking]
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 10)
      .map(
        ([id, { score, icon }], i) =>
          (['🥇', '🥈', '🥉'][i] || '`' + String(i + 1).padStart(2, '0') + '`') +
          ' <@' +
          id +
          '> · ' +
          score +
          ' pts' +
          (icon ? ' ' + icon : ''),
      )
      .join('\n')
    const avatarUrl = /^(a_)?[a-f0-9]{32}$/.test(avatar)
      ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=128`
      : null
    const driver = {
      title: driverTitle,
      author: { name: (username || 'Driver') + ' · Personal best today on this server' },
      color: 0xffe566,
    }
    const board = {
      title,
      color: 0x42aeff,
      description: top,
      footer: { text: 'Channel · UTC   |   ' + Object.values(devices).map(i => i.emoji + ' ' + i.name).join('   ') },
    }
    const input = inputs.map(i => i.emoji + ' ' + i.name).join(' + ')
    const pct = n => n == null ? '—' : n + '%'
    const description = [
      `<@${id}> · **${r.score.toLocaleString('en-US')} PTS** · ${input}`,
      `Level ${r.count} · Accuracy ${pct(r.accuracy)} · Combo ×${r.combo}`,
      `Brake ${pct(r.brake)} · Throttle ${pct(r.gas)}` +
        (r.reactionMs ? ` · Reaction ${r.reactionMs} ms` : ''),
    ].join('\n')
    const payload = {
      components: [playButton],
      allowed_mentions: { parse: [] },
      attachments: [],
    }
    const sendDriver = body => request(path, 'POST', body)
    let written
    // Keep text results available on hosts without the native renderer.
    const image = await import('./card.js')
      .then(({ renderCard }) => renderCard(r, avatarUrl, username))
      .catch(() => null)
    if (image) {
      const filename = 'pedal-rush.png'
      const form = new FormData()
      form.append('payload_json', JSON.stringify({
        ...payload,
        embeds: [{ ...driver, image: { url: 'attachment://' + filename } }, board],
        attachments: [{ id: 0, filename, description: description.replace(`<@${id}>`, username || 'Driver') }],
      }))
      form.append('files[0]', new Blob([image], { type: 'image/png' }), filename)
      written = await sendDriver(form).catch(error => {
        if (![400, 403, 413].includes(error.status)) throw error
      })
    }
    if (!written) {
      if (avatarUrl) driver.thumbnail = { url: avatarUrl }
      written = await sendDriver({ ...payload, embeds: [{ ...driver, description }] })
    }
    const boardPayload = {
      components: [playButton],
      allowed_mentions: { parse: [] },
      embeds: [board],
    }
    const sendBoard = body => prior
      ? request(path + '/' + prior.id, 'PATCH', body)
      : request(path, 'POST', body)
    const boardMessage = await sendBoard(boardPayload)
    if (cards.size >= 256) cards.delete(cards.keys().next().value)
    cards.set(key, { id: boardMessage.id, ranking })
    return true
  })
}
