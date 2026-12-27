import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { dailyClock, localRecords, submissions } from '../src/client/records.js'
import { dailyLevels } from '../src/game/challenge.js'
import { award } from '../src/game/scoring.js'
import { version } from '../src/game/balance.js'
import { valid, utcDay, recordKey } from '../src/game/report.js'

// Tests must never touch a developer's real Redis database.
delete process.env.UPSTASH_REDIS_REST_URL
delete process.env.KV_REST_API_URL
const day = utcDay()
function report(accuracy = 100) {
  const next = dailyLevels(day),
    marks = [],
    n = [0, 0],
    sum = [0, 0]
  for (const value of [accuracy, 0, 0, 0]) {
    const { lane } = next()
    n[lane]++
    sum[lane] += value
    marks.push(value ? lane : 2)
  }
  const [brake, gas] = sum.map((v, l) => (n[l] ? Math.round(v / n[l]) : null))
  return {
    mode: 'Control',
    version,
    day,
    marks,
    brake,
    gas,
    score: award(accuracy, 0).points,
    accuracy: Number((accuracy / 4).toFixed(1)),
    count: 4,
    combo: 1,
    trace: [accuracy * 10, 0, 0, 0],
    inputs: ['Pedales'],
    reactionMs: 285,
  }
}
test('daily ranking keeps one best score per player', async () => {
  const { dailyStore } = await import('../server/daily-store.js')
  const board = dailyStore(null)
  const day = utcDay()
  const save = (id, score, username, avatar) =>
    board.save({
      id,
      username,
      avatar,
      receipt: randomUUID(),
      report: { day, score, inputs: ['Pedales'], count: 10, accuracy: 85.5 },
    })
  await save('1', 40, 'Low')
  await save('2', 90, 'High', 'a'.repeat(32))
  await save('1', 70, 'Low')
  await save('1', 20, 'Low')
  for (let i = 3; i <= 12; i++) await save(String(i), 10 + i, 'P' + i)
  const ranking = await board.top(day, '1')
  assert.equal(ranking.top.length, 10)
  assert.equal(ranking.top[0].name, 'High')
  assert.equal(ranking.top[0].avatar, 'a'.repeat(32))
  assert.equal(ranking.top[0].level, 10)
  assert.equal(ranking.top[0].accuracy, 85.5)
  assert.equal(ranking.top[1].avatar, null)
  assert.equal(ranking.top[0].score, 90)
  assert.equal(ranking.top[0].input, 'Pedals')
  assert.equal(ranking.top[1].score, 70)
  assert.equal(ranking.you, null)
  const outside = await board.top(day, '3')
  assert.equal(outside.you.id, '3')
  assert.equal(outside.you.rank, 12)
})
test('UTC date offset and local records survive retries and midnight', () => {
  let time = 0
  const clock = dailyClock(() => time)
  clock.sync(Date.parse('2026-12-26T23:59:59Z'))
  const seed = clock.today()
  const data = new Map(),
    storage = () =>
      localRecords(
        (k, d) => data.get(k) ?? d,
        (k, v) => data.set(k, v),
      )
  storage().record('a', seed, 100)
  time += 2000
  assert.equal(clock.today(), '2026-12-27')
  assert.equal(storage().record('a', seed, 25), 100)
  assert.equal(storage().best('b', seed), 0)
  assert.equal(storage().best('a', clock.today()), 0)
})
test('server replays the daily marks and rejects malformed or unfinished runs', () => {
  const r = report()
  assert.ok(valid(r))
  for (const change of [
    { score: 500 },
    { combo: 2 },
    { accuracy: 80 },
    { trace: [1000, 0, 0, 1000] },
    { marks: [2, 2, 2, 2] },
    { version: 'old' },
    { day: '2021-11-11' },
    { inputs: ['Teclado'] },
    { inputs: ['Raton'] },
    { reactionMs: -1 },
    { reactionMs: 'fast' },
  ]) {
    assert.equal(valid({ ...r, ...change }), false)
  }
})
test('save immediately, retry network failure and send receipt only at exit', async () => {
  const calls = [],
    tick = () => new Promise((resolve) => setImmediate(resolve))
  const q = submissions(
    async (body) => {
      calls.push(body)
      if (calls.length === 1) throw Error('offline')
      return { queued: true, best: 100 }
    },
    () => {},
  )
  q.save({ report: report(), access: 'private' })
  await tick()
  assert.equal(calls.length, 1)
  q.retry()
  await tick()
  q.flush()
  await tick()
  assert.equal(calls[0].receipt, calls[1].receipt)
  assert.deepEqual(calls[2], {
    action: 'leave',
    receipt: calls[0].receipt,
    day,
  })
})
test('guild deliveries are independent of each other and the global daily best', async () => {
  const { dailyStore } = await import('../server/daily-store.js')
  const board = dailyStore()
  const run = (score, guild, channel) => ({
    id: 'player', guild, channel, receipt: randomUUID(), report: { day, score },
  })
  const first = run(1500, 'A', 'one')
  const second = run(1200, 'B', 'two')
  const improved = run(1300, 'B', 'three')
  assert.deepEqual(await board.save(first), { best: 1500, queued: true })
  assert.deepEqual(await board.save(second), { best: 1500, queued: true })
  assert.equal((await board.save(second)).queued, true)
  assert.equal((await board.save(run(1200, 'B', 'three'))).queued, false)
  assert.deepEqual(await board.save(improved), { best: 1500, queued: true })
  assert.deepEqual(await board.save(run(1800)), { best: 1800, queued: false })
  const sent = []
  await board.recover(async record => {
    sent.push(record.channel)
    return true
  }, Date.now() + 100000)
  assert.deepEqual(sent.sort(), ['one', 'three'])
  assert.equal((await board.save(improved)).queued, false)
  assert.deepEqual((await board.top(day)).top.map(row => row.score), [1800])
})
test('server retains only best and recovers pending records exactly once', async () => {
  const { dailyStore } = await import('../server/daily-store.js')
  const s = dailyStore()
  const entry = {
    id: 'a',
    guild: 'guild',
    channel: 'channel',
    report: report(90),
    receipt: randomUUID(),
  }
  await s.save(entry)
  const high = { ...entry, report: report(), receipt: randomUUID() }
  await s.save(high)
  await s.save(entry)
  assert.equal((await s.get(recordKey('a', day))).report.score, 100)
  let deliveries = 0
  const deliver = async (r) => {
    assert.equal(r.receipt, high.receipt)
    deliveries++
    return true
  }
  await s.check(entry.receipt, deliver)
  await s.recover(async () => false, Date.now() + 100000)
  await s.recover(deliver, Date.now() + 200000)
  await s.check(high.receipt, deliver)
  assert.equal(deliveries, 1)
})
test('Discord posts only records to verified instance channel, patches on improvement, keeps blue button', async (t) => {
  process.env.CLIENT_ID = '123456789012345678'
  process.env.DISCORD_BOT_TOKEN = 'fake'
  const { publish, recover } = await import('../server/discord/results.js')
  const { createCanvas, loadImage } = await import('@napi-rs/canvas')
  const avatar = createCanvas(128, 128)
  const ctx = avatar.getContext('2d')
  ctx.fillStyle = '#339966'
  ctx.fillRect(0, 0, 128, 128)
  let channel = '999999999999999999', guild = '111111111111111111'
  const instance = 'test-instance',
    id = '555555555555555555'
  const writes = []
  let allowImages = true
  let card,
    member = true
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === `https://cdn.discordapp.com/avatars/${id}/${'a'.repeat(32)}.png?size=128`)
      return new Response(await avatar.encode('png'))
    const route = new URL(url).pathname.replace('/api/v10', '')
    const path = '/channels/' + channel + '/messages'
    let data
    if (route === '/oauth2/@me')
      data = {
        application: { id: process.env.CLIENT_ID },
        user: { id, username: 'Driver', avatar: 'a'.repeat(32) },
      }
    else if (route.endsWith('/activity-instances/' + instance))
      data = {
        instance_id: instance,
        application_id: process.env.CLIENT_ID,
        users: member ? [id] : [],
        location: { kind: 'gc', channel_id: channel, guild_id: guild },
      }
    else if (route === '/channels/' + channel) data = { id: channel }
    else if (route === path && options.method === 'GET')
      data = [{ author: { id: process.env.CLIENT_ID } }]
    else if (route === path + '/' + card?.id && options.method === 'GET')
      data = card
    else if (
      (route === path && options.method === 'POST') ||
      (route === path + '/' + card?.id && options.method === 'PATCH')
    ) {
      const multipart = options.body instanceof FormData
      if (multipart && !allowImages) return Response.json({}, { status: 403 })
      if (multipart) {
        const file = options.body.get('files[0]')
        assert.equal(file.type, 'image/png')
        const image = await loadImage(Buffer.from(await file.arrayBuffer()))
        const sample = createCanvas(1, 1).getContext('2d')
        sample.drawImage(image, -97, -150)
        assert.deepEqual([...sample.getImageData(0, 0, 1, 1).data], [51, 153, 102, 255])
        assert.equal(options.headers['Content-Type'], undefined)
      }
      writes.push(options.method)
      data = card = {
        ...JSON.parse(multipart ? options.body.get('payload_json') : options.body),
        id: '444444444444444444',
        author: { id: process.env.CLIENT_ID },
      }
    } else throw Error(route)
    return Response.json(data)
  })
  const send = (status, body) => {
    assert.equal(status, 200)
    return body
  }
  async function save(value) {
    const receipt = randomUUID()
    const response = await publish(
      {
        receipt,
        access: 'fake',
        instance,
        channel: 'other',
        report: report(value),
      },
      send,
    )
    return { receipt, ...response }
  }
  const first = await save(90)
  assert.equal(writes.length, 0)
  const leave = () => publish({ receipt: first.receipt, action: 'leave' }, send)
  await leave()
  await leave()
  assert.deepEqual(writes, ['POST'])
  assert.equal(card.components[0].components[0].style, 1)
  assert.equal(card.embeds.length, 2)
  assert.match(card.embeds[0].author.name, /Driver/)
  assert.equal(card.embeds[0].image.url, 'attachment://' + card.attachments[0].filename)
  assert.match(card.attachments[0].description, /Reaction 285 ms/)
  assert.match(card.embeds[1].title, /Top 10/)
  assert.match(card.embeds[1].description, /<@555555555555555555> · 50 pts 👟/)
  assert.match(card.embeds[1].footer.text, /👟 Pedals/)
  assert.deepEqual(card.allowed_mentions.parse, [])
  assert.equal((await save(90)).queued, false)
  const high = await save(95)
  // An old daily message can still be edited, including after a cold start.
  card.embeds = [{
    title: 'Pedal Rush · Control v2 · ' + day,
    description: '👑 <@222222222222222222> · 200 pts 🏎️',
  }]
  allowImages = false
  await publish({ receipt: high.receipt, action: 'leave' }, send)
  assert.deepEqual(writes, ['POST', 'PATCH'])
  assert.match(card.embeds[0].description, /75 PTS/)
  assert.match(card.embeds[0].description, /👟 Pedals/)
  assert.match(card.embeds[1].description, /200 pts 👟\n🥈 .*75 pts/)
  assert.deepEqual(card.attachments, [])
  allowImages = true
  const outstanding = await save(100)
  assert.ok(outstanding.queued)
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 100000)
  await recover()
  assert.equal(writes.length, 2)
  member = false
  Date.now.mock.mockImplementation(() => now + 200000)
  await recover()
  assert.deepEqual(writes, ['POST', 'PATCH', 'PATCH'])
  assert.equal(card.attachments.length, 1)
  assert.match(card.embeds[1].description, /200 pts 👟\n🥈 .*100 pts/)
  await publish({ receipt: outstanding.receipt, action: 'leave' }, send)
  assert.equal(writes.length, 3)
  assert.equal((await save(100)).queued, false)
  member = true
  guild = '333333333333333333'
  channel = '888888888888888888'
  card = null
  const other = await save(90)
  assert.equal(other.best, 100)
  assert.equal(other.queued, true)
  await publish({ receipt: other.receipt, action: 'leave' }, send)
  assert.deepEqual(writes, ['POST', 'PATCH', 'PATCH', 'POST'])
  assert.match(card.embeds[1].description, /50 pts/)
  assert.equal((await save(90)).queued, false)
})
