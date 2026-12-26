import { recordKey } from './src/report.js'
import { randomUUID } from 'node:crypto'
const endpoint =
  process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
const token =
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
export const persistent = Boolean(endpoint && token)
export async function redis(...command) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(4000),
  })
  if (!response.ok) throw Error('Storage unavailable')
  const data = await response.json()
  if (data.error) throw Error('Storage request failed')
  return data.result
}
const due = 'pedal:due:v2'
const ttl = 3 * 86400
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
 if ARGV[4]=='1' then
 redis.call('SET',KEYS[3],KEYS[1],'EX',ARGV[3])
 redis.call('ZADD',KEYS[2],ARGV[5],ARGV[6])
 end
 return ARGV[2]`,
        3,
        key,
        due,
        'pedal:job:' + receipt,
        report.score,
        JSON.stringify(record),
        ttl,
        channel ? 1 : 0,
        when,
        receipt,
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
  return { get, save, check, recover }
}
export const store = dailyStore(persistent ? redis : null)
