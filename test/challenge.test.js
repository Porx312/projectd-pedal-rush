import test from 'node:test'
import assert from 'node:assert/strict'
import { dailyLevels, pressure, peak, target } from '../src/game/challenge.js'
import { difficulty, rules } from '../src/game/balance.js'
import { exercise } from '../src/game/exercise.js'
import { award, normalize } from '../src/game/scoring.js'

const sequence = (day, n) => Array.from({ length: n }, dailyLevels(day))
test('daily retries reproduce levels independently of the played tasks', () => {
  const day = '2026-12-26',
    next = dailyLevels(day)
  const original = sequence(day, 100)
  assert.notDeepEqual(original, sequence('2026-12-27', 100))
  for (const task of original) {
    const generated = next()
    assert.deepEqual(generated, task)
    exercise(generated).advance(4, [1, 1])
  }
})
test('difficulty is monotonic with a bounded floor', () => {
  for (const [n, margin, time] of [
    [1, 0.15, 2.5],
    [5, 0.12, 2],
    [10, 0.09, 1.7],
    [20, 0.07, 1.4],
    [30, 0.05, 1.2],
    [50, 0.03, 1],
    [5000, 0.03, 1],
  ])
    assert.deepEqual(difficulty(n), { margin, time })
  for (let i = 1; i < 100; i++)
    for (const key of ['margin', 'time'])
      assert.ok(difficulty(i)[key] >= difficulty(i + 1)[key])
})
test('10,000 levels respect spacing, pedal balance, distribution and attainable speeds', () => {
  const counts = {}
  for (let d = 1; d <= 20; d++) {
    const levels = sequence('2026-12-' + String(d).padStart(2, '0'), 500)
    const last = [null, null]
    let turn = 0,
      balance = 0,
      hits = 0,
      specials = 0,
      curve
    assert.ok(levels.slice(0, 4).every(t => t.kind === 'HIT'))
    assert.equal(levels[4].kind, 'HOLD')
    for (const kind of ['TRAIL', 'BUILD', 'SWITCH'])
      assert.ok(levels.slice(5, 50).some(t => t.kind === kind))
    for (const [i, t] of levels.entries()) {
      const { kind, start, finish, lane, duration } = t
      counts[kind] = (counts[kind] || 0) + 1
      if (i < 4) assert.equal(kind, 'HIT')
      if (i < 9) assert.equal(t.curve, 'LINEAR')
      if (kind === 'HIT') hits++
      else {
        assert.ok(hits >= rules.hitBlock[0] && hits <= rules.hitBlock[1])
        hits = 0
        specials++
      }
      if (kind === 'SWITCH') {
        if (!turn) assert.ok(t.level >= 10 && t.level <= 12)
        turn = t.level
      } else balance += lane ? 1 : -1
      assert.ok(Math.abs(balance) <= 2)
      if (['TRAIL', 'SWITCH'].includes(kind))
        assert.ok(lane === 0 && start >= 0.5)
      if (kind === 'TRAIL') assert.equal(finish, 0)
      if (kind === 'BUILD') assert.ok(lane === 1 && start === 0)
      if (['BUILD', 'SWITCH'].includes(kind)) assert.ok(finish >= 0.4)
      for (const [l, p] of kind === 'SWITCH'
        ? [
            [0, start],
            [1, finish],
          ]
        : [[lane, start || finish]]) {
        assert.ok(p >= 0.05 && p <= 1 && Math.round(p * 100) % 5 === 0)
        if (last[l] !== null) assert.ok(Math.abs(last[l] - p) >= 0.14999)
        last[l] = p
      }
      if (kind === 'HIT') continue
      for (const [distance, seconds, shape] of kind === 'SWITCH'
        ? [
            [start, t.turn, t.curve],
            [finish, duration - t.turn, t.exitCurve],
          ]
        : [[Math.abs(start - finish), duration, t.curve]]) {
        assert.ok(seconds >= 1.5 - 1e-8 && seconds <= 4 + 1e-8)
        assert.ok((distance * peak[shape]) / seconds <= rules.peakSpeed + 1e-8)
        if (distance && i >= 9) {
          assert.notEqual(curve, shape)
          curve = shape
        }
      }
    }
  }
  assert.ok(counts.HIT >= 7900 && counts.HIT <= 8700)
  for (const kind of ['HOLD', 'TRAIL', 'BUILD', 'SWITCH'])
    assert.ok(counts[kind] > 300)
  assert.equal(rules.hitFeedback, 0.18)
  assert.ok(rules.hitFeedback < rules.specialFeedback && rules.specialFeedback < rules.feedback)
})
test('curves work both ways, clamped outside the interval', () => {
  for (const [name, value] of Object.entries({
    LINEAR: 0.25,
    EASE_IN: 0.0625,
    EASE_OUT: 0.4375,
    SMOOTHSTEP: 0.15625,
  })) {
    assert.equal(pressure(0, 1, name, 0.25), value)
    assert.equal(pressure(1, 0, name, 0.25), 1 - value)
    assert.equal(pressure(0.5, 0, name, 2), 0)
    assert.equal(pressure(0.5, 0, name, -1), 0.5)
  }
})
test('TRAIL targets ease into zero instead of accelerating at the end', () => {
  const task = { kind: 'TRAIL', lane: 0, start: 100, finish: 0, curve: 'EASE_OUT', duration: 2 }
  const at = time => target(task, 'track', time)[1]
  const earlyDrop = at(0.5) - at(1)
  const lateDrop = at(1.5) - at(2)
  assert.ok(lateDrop < earlyDrop)
})
const basic = {
  lane: 0,
  start: 0.6,
  finish: 0.6,
  time: 1,
  margin: 0.1,
  liftTime: 1,
  kind: 'HOLD',
  duration: 2,
  curve: 'LINEAR',
}
test('thresholds, streaks and reset', () => {
  for (const [value, points] of [
    [100, 100],
    [98, 100],
    [97.9, 75],
    [95, 75],
    [90, 50],
    [80, 25],
    [79.9, 0],
  ])
    assert.equal(award(value, 0).points, points)
  let combo = 0
  for (let i = 0; i < 30; i++) {
    const result = award(99, combo)
    assert.equal(result.points, 100 * Math.min(5, 1 + Math.floor(i / 5)))
    combo = result.combo
  }
  assert.equal(award(79, combo).combo, 0)
  assert.deepEqual(
    [-0.1, 0, 0.01, 1, 1.2, NaN].map(normalize),
    [0, 0, 0, 1, 1, 0],
  )
})
function simulate(task, fps, signal) {
  const e = exercise(task)
  for (let i = 1; i <= fps * 14 && e.score === null; i++)
    e.advance(1 / fps, signal(i / fps, e))
  assert.notEqual(e.score, null)
  return e.score
}
test('HIT rewards quick precise acquisition and penalizes overshoot and preloading', () => {
  const task = { ...basic, kind: 'HIT' }
  function hit(start, peak) {
    return simulate(task, 120, (t, e) => [
      e.phase === 'lift' || t < start ? 0 : t < start + 0.06 ? peak : 0.6,
      0,
    ])
  }
  assert.equal(hit(0.1, 0.6), 100)
  assert.ok(hit(0.1, 0.6) > hit(0.65, 0.6))
  assert.ok(hit(0.1, 0.73) < hit(0.1, 0.6))
  const e = exercise({ ...task, start: 1 }, [1, 0])
  e.advance(2, [1, 0])
  assert.equal(e.score, 0)
  assert.equal(
    simulate(task, 60, () => [1, 0]),
    0,
  )
})
test('time weighted HOLD, fluctuating pressure, release and correction', () => {
  const hold = (fn) =>
    simulate(basic, 120, (t, e) => [e.phase === 'lift' ? 0 : fn(t), 0])
  assert.equal(
    hold(() => 0.6),
    100,
  )
  assert.ok(
    hold((t) => (t > 1 ? 0.6 + 0.025 * Math.sin(t * 35) : 0.6)) <
      hold(() => 0.62),
  )
  const corrected = hold((t) => (t > 1.5 && t < 1.7 ? 0.75 : 0.6))
  assert.ok(corrected > 80 && corrected < 100)
  assert.equal(
    hold((t) => (t > 1.5 && t < 1.82 ? 0.75 : 0.6)),
    0,
  )
  assert.equal(
    simulate(basic, 60, () => [0.6, 0]),
    0,
  )
})
test('same continuous trace scores equally at different frame rates', () => {
  const task = { ...basic, kind: 'BUILD', start: 0, lane: 1 }
  const scores = [30, 60, 120, 144].map((fps) =>
    simulate(task, fps, (t, e) => [
      0,
      e.phase === 'lift' ? 0 : Math.min(0.6, Math.max(0, (t - 1) * 0.28)),
    ]),
  )
  assert.ok(scores[0] > 80 && scores[0] < 100)
  assert.ok(Math.max(...scores) - Math.min(...scores) <= 0.1)
})
test('SWITCH has one result, crosses neutral continuously and penalizes overlap', () => {
  const task = {
    ...basic,
    kind: 'SWITCH',
    duration: 4,
    turn: 2,
    exitCurve: 'LINEAR',
  }
  assert.deepEqual(target(task, 'track', 2), [1, 0])
  function run(extra) {
    return simulate(task, 120, (t, e) => {
      if (e.phase === 'lift') return [0, 0]
      if (e.phase === 'aim') return [0.6, 0]
      const [l, v] = target(task, 'track', e.elapsed + rules.tick)
      const p = [0, 0]
      p[l] = v
      if (Math.abs(e.elapsed - 2) < 0.09) return [extra + v, extra]
      return p
    })
  }
  assert.ok(run(0) > 97)
  assert.ok(run(0.09) < run(0))
  const failed = exercise(task)
  failed.advance(5, [0, 0])
  assert.equal(failed.score, 0)
  failed.advance(5, [1, 1])
  assert.equal(failed.score, 0)
})
