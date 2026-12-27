import { recordKey } from '../src/game/report.js'
import { version } from '../src/game/balance.js'
import { randomUUID } from 'node:crypto'
function setting(value) {
  return (value || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim()
}
// Never combine credentials from different database integrations.
const pairs = [
  [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
  [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
]
const [endpoint, token] = pairs.map(pair => pair.map(setting)).find(pair => pair.every(Boolean)) || []
export const persistent = Boolean(endpoint && token)
class StorageError extends Error {
  constructor(code, operation) {
    super(code)
    this.operation = operation
  }
}
export function rankingError(error) {
  if (!(error instanceof StorageError)) return 'ranking_failed'
  console.error('Leaderboard storage failure', error.operation, error.message)
  return error.message
}
export async function redis(...command) {
  const failure = code => new StorageError(code, command[0])
  if (!persistent) throw failure('storage_missing')
  if (!URL.canParse(endpoint) || !endpoint.startsWith('https://'))
    throw failure('storage_url')
  if (/\s/.test(token)) throw failure('storage_auth')
  let response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command.map(String)),
      signal: AbortSignal.timeout(4000),
    })
  } catch (error) {
    throw failure(error.name === 'TimeoutError' ? 'storage_timeout' : 'storage_connection')
  }
  if ([401, 403].includes(response.status)) throw failure('storage_auth')
  if (response.status === 404) throw failure('storage_url')
  if (response.status === 429) throw failure('storage_limit')
  const data = await response.json().catch(() => null)
  if (/NOPERM|NOAUTH|WRONGPASS/i.test(data?.error)) throw failure('storage_auth')
  if (!response.ok || data?.error) throw failure('storage_command')
  if (!Object.hasOwn(data ?? {}, 'result')) throw failure('storage_response')
  return data.result
}
const due = 'pedal:due:v2'
const ttl = 3 * 86400
const rankKey = (day) => 'pedal:rank:' + version + ':' + day
const inputName = { Pedales: 'Pedals', Mando: 'Controller', Táctil: 'Touch' }
function present(entry, rank) {
  return {
    rank,
    id: entry.id,
    name: entry.username || 'Player',
    avatar: entry.avatar || null,
    level: entry.report.count ?? null,
    accuracy: entry.report.accuracy ?? null,
    score: entry.report.score,
    input:
      (entry.report.inputs || [])
        .map((item) => inputName[item] || item)
        .join(' + ') || 'Input',
  }
}
function ordered(entries) {
  return entries.sort(
    (a, b) => b.report.score - a.report.score || a.id.localeCompare(b.id),
  )
}
// One best per player and UTC day. Schedule the new record atomically with the write.
export function dailyStore(db) {
  const memory = new Map(),
    jobs = new Map(),
    locks = new Set()
  async function get(key) {
    if (db) return JSON.parse((await db('GET', key)) || 'null')
    return memory.get(key)
  }
  async function save(record) {
    const { id, report, channel, receipt } = record,
      key = recordKey(id, report.day)
    const when = Date.now() + 90000
    if (db) {
      const value = await db(
        'EVAL',
        `
 local old=redis.call('GET',KEYS[1])
 if old and cjson.decode(old).report.score>=tonumber(ARGV[1]) then return old end
 if old then redis.call('ZREM',KEYS[2],cjson.decode(old).receipt) end
 redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3])
 redis.call('ZADD',KEYS[4],ARGV[1],ARGV[7])
 redis.call('EXPIRE',KEYS[4],ARGV[3])
 if ARGV[4]=='1' then
 redis.call('SET',KEYS[3],KEYS[1],'EX',ARGV[3])
 redis.call('ZADD',KEYS[2],ARGV[5],ARGV[6])
 end
 return ARGV[2]`,
        4,
        key,
        due,
        'pedal:job:' + receipt,
        rankKey(report.day),
        report.score,
        JSON.stringify(record),
        ttl,
        channel ? 1 : 0,
        when,
        receipt,
        id,
      )
      return JSON.parse(value)
    }
    for (const [id, entry] of memory)
      if (entry.expires < Date.now()) {
        jobs.delete(entry.receipt)
        memory.delete(id)
      }
    const old = memory.get(key)
    if (old && old.report.score >= report.score) return old
    if (old) jobs.delete(old.receipt)
    memory.set(key, { ...record, expires: Date.now() + ttl * 1000 })
    if (channel) jobs.set(receipt, { key, when })
    return record
  }
  async function finish(receipt) {
    if (db) await db('ZREM', due, receipt)
    else jobs.delete(receipt)
  }
  async function check(receipt, deliver) {
    const key = db
      ? await db('GET', 'pedal:job:' + receipt)
      : jobs.get(receipt)?.key
    const current = key && (await get(key))
    if (!current || current.receipt !== receipt) return finish(receipt)
    const lock = 'pedal:card-lock:' + current.channel + ':' + current.report.day
    const token = randomUUID()
    if (db ? !(await db('SET', lock, token, 'NX', 'EX', 90)) : locks.has(lock))
      return false
    locks.add(lock)
    try {
      const latest = await get(key)
      if (latest?.receipt !== receipt || latest.posted) return finish(receipt)
      if (!(await deliver(latest))) return false
      if (db)
        await db(
          'EVAL',
          `
 local current=redis.call('GET',KEYS[1])
 if current and cjson.decode(current).receipt==ARGV[1] then redis.call('SET',KEYS[1],ARGV[2],'KEEPTTL') end`,
          1,
          key,
          receipt,
          JSON.stringify({ ...latest, posted: true }),
        )
      else latest.posted = true
      await finish(receipt)
      return true
    } finally {
      locks.delete(lock)
      if (db)
        await db(
          'EVAL',
          "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end",
          1,
          lock,
          token,
        )
    }
  }
  async function recover(deliver, now = Date.now()) {
    const ids = db
      ? await db('ZRANGEBYSCORE', due, 0, now, 'LIMIT', 0, 8)
      : [...jobs].filter(([, v]) => v.when <= now).map(([id]) => id)
    await Promise.allSettled(
      ids.map(async (id) => {
        if (db) await db('ZADD', due, 'XX', now + 90000, id)
        else jobs.get(id).when = now + 90000
        await check(id, deliver)
      }),
    )
  }
  async function backfill(day) {
    const key = rankKey(day)
    const prefix = 'pedal:' + version + ':' + day + ':'
    let cursor = '0'
    do {
      const page = await db('SCAN', cursor, 'MATCH', prefix + '*', 'COUNT', 100)
      cursor = String(page?.[0] ?? '0')
      for (const item of page?.[1] || []) {
        const entry = await get(item)
        if (entry?.id && entry.report?.day === day && entry.report.score)
          await db('ZADD', key, entry.report.score, entry.id)
      }
    } while (cursor !== '0')
    if (await db('ZCARD', key)) await db('EXPIRE', key, ttl)
  }
  async function top(day, viewer) {
    const rows = []
    if (db) {
      const key = rankKey(day)
      if (!(await db('ZCARD', key))) await backfill(day)
      const ids = (await db('ZREVRANGE', key, 0, 20)) || []
      for (const id of ids) {
        const entry = await get(recordKey(id, day))
        if (entry?.report?.day === day) rows.push(entry)
        else await db('ZREM', key, id)
      }
      ordered(rows)
    } else {
      const now = Date.now()
      for (const entry of memory.values())
        if (entry.report?.day === day && entry.expires >= now) rows.push(entry)
      ordered(rows)
    }
    const top = rows.slice(0, 10)
    let you = null
    if (viewer && !top.some((entry) => entry.id === viewer)) {
      const entry = db
        ? await get(recordKey(viewer, day))
        : rows.find((item) => item.id === viewer)
      if (entry?.report?.day === day) {
        const rank = db
          ? Number(await db('ZREVRANK', rankKey(day), viewer)) + 1
          : rows.findIndex((item) => item.id === viewer) + 1
        if (rank > 10) you = present(entry, rank)
      }
    }
    return {
      day,
      shared: true,
      top: top.map((entry, i) => present(entry, i + 1)),
      you,
    }
  }
  return { get, save, check, recover, top }
}
export const store = dailyStore(persistent ? redis : null)
