import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { soundtrack } from '../src/client/soundtrack.js'

function audioContext() {
  const starts = []
  return {
    starts,
    currentTime: 0,
    decodeAudioData: async () => ({ duration: 60 }),
    createBufferSource: () => ({
      connect: node => node,
      start: (_, offset) => starts.push(offset),
      stop() {},
    }),
    createGain: () => ({
      connect() {},
      gain: {
        linearRampToValueAtTime() {},
        cancelScheduledValues() {},
        setTargetAtTime() {},
      },
    }),
  }
}

test('a late music download respects pause and reuses the buffer on resume', async t => {
  let finish
  const download = new Promise(resolve => { finish = resolve })
  const fetch = t.mock.method(globalThis, 'fetch', () => download)
  const ctx = audioContext()
  const sync = soundtrack()
  assert.equal(fetch.mock.callCount(), 1)
  sync(ctx, true)
  sync(ctx, false)
  finish(new Response('track'))
  await flush()
  assert.deepEqual(ctx.starts, [])
  sync(ctx, true)
  sync(ctx, true)
  ctx.currentTime = 3
  sync(ctx, false)
  sync(ctx, true)
  sync(ctx, false, true)
  sync(ctx, true)
  assert.deepEqual(ctx.starts, [0, 3, 0])
  assert.equal(fetch.mock.callCount(), 1)
})

test('music recovers from a failed download without restarting the run', async t => {
  let attempt = 0
  t.mock.method(globalThis, 'fetch', async () =>
    ++attempt === 1 ? new Response(null, { status: 503 }) : new Response('track'))
  const ctx = audioContext()
  const sync = soundtrack()
  sync(ctx, true)
  await flush()
  assert.deepEqual(ctx.starts, [])
  await new Promise(resolve => setTimeout(resolve, 550))
  assert.deepEqual(ctx.starts, [0])
  assert.equal(attempt, 2)
})
