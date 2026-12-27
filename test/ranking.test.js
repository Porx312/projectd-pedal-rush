import test from 'node:test'
import assert from 'node:assert/strict'

// Use a fake REST endpoint, never a developer's Redis instance.
process.env.UPSTASH_REDIS_REST_URL = ' "https://redis.example.invalid" '
process.env.UPSTASH_REDIS_REST_TOKEN = " 'fake-token' "
const { default: handler } = await import('../discord-api.js')

async function ranking() {
  const res = {
    setHeader() {},
    status(code) { this.code = code; return this },
    json(body) { return { code: this.code, body } },
  }
  return handler({ query: { action: 'ranking' }, method: 'POST', body: {} }, res)
}

test('a new REST database returns an empty shared leaderboard', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push([url, opts.headers.Authorization])
    const [command] = JSON.parse(opts.body)
    return Response.json({ result: { ZCARD: 0, SCAN: ['0', []], ZREVRANGE: [] }[command] })
  })
  const { code, body } = await ranking()
  assert.equal(code, 200)
  assert.equal(body.shared, true)
  assert.deepEqual(body.top, [])
  assert.deepEqual(calls[0], ['https://redis.example.invalid', 'Bearer fake-token'])
})

test('ranking errors identify the failure without exposing provider messages', async t => {
  const log = t.mock.method(console, 'error', () => {})
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    return Response.json({ error: 'invalid fake-token' }, { status: 401 })
  })
  assert.deepEqual(await ranking(), { code: 503, body: { error: 'storage_auth' } })
  fetch.mock.mockImplementation(async () => { throw new DOMException('fake-token', 'TimeoutError') })
  assert.deepEqual(await ranking(), { code: 503, body: { error: 'storage_timeout' } })
  assert.doesNotMatch(JSON.stringify(log.mock.calls), /fake-token/)
})
