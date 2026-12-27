import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { dailyClock, localRecords, submissions } from '../src/records.js'
import { dailyLevels } from '../src/challenge.js'
import { award } from '../src/scoring.js'
import { version } from '../src/balance.js'
import { valid, utcDay, recordKey } from '../src/report.js'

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
  }
}
test('daily ranking keeps one best score per player', async () => {
  const { dailyStore } = await import('../daily-store.js')
  const board = dailyStore(null)
  const day = utcDay()
  const save = (id, score, username) =>
    board.save({
      id,
      username,
      receipt: randomUUID(),
      report: { day, score, inputs: ['Pedales'] },
    })
  await save('1', 40, 'Low')
  await save('2', 90, 'High')
  await save('1', 70, 'Low')
  await save('1', 20, 'Low')
  for (let i = 3; i <= 12; i++) await save(String(i), 10 + i, 'P' + i)
  const ranking = await board.top(day, '1')
  assert.equal(ranking.top.length, 10)
  assert.equal(ranking.top[0].name, 'High')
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
test('server retains only best and recovers pending records exactly once', async () => {
  const { dailyStore } = await import('../daily-store.js')
  const s = dailyStore()
  const entry = {
    id: 'a',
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
  const { publish, recover } = await import('../discord-results.js')
  const channel = '999999999999999999',
    instance = 'test-instance',
    id = '555555555555555555'
  const path = '/channels/' + channel + '/messages'
  const writes = []
  let card,
    member = true
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const route = new URL(url).pathname.replace('/api/v10', '')
    let data
    if (route === '/oauth2/@me')
      data = {
        application: { id: process.env.CLIENT_ID },
        user: { id, username: 'Driver' },
      }
    else if (route.endsWith('/activity-instances/' + instance))
      data = {
        instance_id: instance,
        application_id: process.env.CLIENT_ID,
        users: member ? [id] : [],
        location: { kind: 'gc', channel_id: channel, guild_id: 'guild' },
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
      writes.push(options.method)
      data = card = {
        ...JSON.parse(options.body),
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
  assert.match(card.embeds[0].description, /<@555555555555555555>/)
  assert.match(card.embeds[0].description, /PTS/)
  assert.match(card.embeds[0].description, /Pedals/)
  assert.match(card.embeds[0].description, /Top 10 · day/)
  assert.equal(card.embeds[0].fields, undefined)
  assert.doesNotMatch(card.embeds[0].description, /accuracy|Brake|Throttle|Crash/)
  assert.equal((await save(90)).queued, false)
  const high = await save(95)
  await publish({ receipt: high.receipt, action: 'leave' }, send)
  assert.deepEqual(writes, ['POST', 'PATCH'])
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
  await publish({ receipt: outstanding.receipt, action: 'leave' }, send)
  assert.equal(writes.length, 3)
  assert.equal((await save(100)).queued, false)
})
