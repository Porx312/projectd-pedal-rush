import test from 'node:test'
import assert from 'node:assert/strict'
import { exercise } from '../src/game/exercise.js'
import { runStats, timings } from '../src/game/telemetry.js'
import { rules } from '../src/game/balance.js'

const hit = {
  kind: 'HIT', lane: 0, start: 0.5, finish: 0.5, margin: 0.1,
  time: 1, duration: 1, liftTime: 1, curve: 'LINEAR',
}

test('reaction measures first correct press, separately from first band entry', () => {
  const engine = exercise(hit)
  engine.advance(0.1, [0, 0.2])
  engine.advance(0.1, [0, 0])
  assert.equal(engine.reactionMs, null)
  engine.advance(rules.tick, [0.2, 0])
  assert.equal(engine.reactionMs, 208)
  assert.equal(engine.bandMs, null)
  engine.advance(0.1, [0.5, 0])
  assert.equal(engine.bandMs, 275)
  engine.advance(0.2, [0.5, 0])
  engine.advance(0.1, [0, 0])
  assert.equal(engine.reactionMs, 208)
  assert.equal(engine.bandMs, 275)
  assert.equal(engine.released, true)
})

test('BUILD excludes the wait and SWITCH times only the initial brake', () => {
  const build = exercise({ ...hit, kind: 'BUILD', lane: 1, start: 0 })
  build.advance(1.1, [0, 0])
  assert.equal(build.reactionMs, null)
  build.advance(rules.tick, [0, 0.05])
  assert.equal(build.reactionMs, 108)
  assert.equal(build.bandMs, null)
  const task = { ...hit, kind: 'SWITCH', turn: 0.5, exitCurve: 'LINEAR' }
  const engine = exercise(task)
  engine.advance(0.2, [0, 0])
  engine.advance(rules.tick, [0.5, 0])
  const stats = runStats()
  stats.record(task, engine, false, [0, 0])
  assert.equal(timings(stats.pedals[0]).reaction, 208)
  assert.equal(timings(stats.pedals[1]).reaction, null)
})

test('missing presses do not count as zero and misses cannot set the clean best', () => {
  const stats = runStats()
  const idle = exercise(hit)
  idle.advance(1, [0, 0])
  assert.equal(stats.record(hit, idle, true, [0, 0]), 'NO RESPONSE')
  const late = exercise(hit)
  late.advance(rules.tick, [0.5, 0])
  late.advance(1.5, [0.5, 0])
  assert.equal(stats.record(hit, late, true, [0.5, 0]), 'LATE RELEASE')
  stats.record(hit, late, true, [0.5, 0])
  stats.record(hit, { reactionMs: 200, bandMs: 350 }, false, [0, 0])
  assert.deepEqual(timings(stats.pedals[0]), {
    samples: 3, best: 200, reaction: 72, band: 122,
  })
  assert.equal(stats.summary().cause, 'LATE RELEASE')
})
