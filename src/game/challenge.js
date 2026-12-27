import { version, rules, difficulty } from './balance.js'
export const clamp = (x) => Math.max(0, Math.min(1, x))
export const curves = {
  LINEAR: (t) => t,
  EASE_IN: (t) => t * t,
  EASE_OUT: (t) => 1 - (1 - t) ** 2,
  SMOOTHSTEP: (t) => t * t * (3 - 2 * t),
}
export function pressure(start, end, curve, t) {
  return start + (end - start) * curves[curve](clamp(t))
}
export function target(task, phase, elapsed) {
  const { kind, start, finish, lane, duration, curve, turn } = task
  if (phase === 'lift') return [kind === 'SWITCH' ? 1 : lane, 0]
  if (phase !== 'track') return [lane, start]
  if (kind === 'SWITCH') {
    if (elapsed >= turn)
      return [
        1,
        pressure(
          0,
          finish,
          task.exitCurve,
          (elapsed - turn) / (duration - turn),
        ),
      ]
    return [0, pressure(start, 0, curve, elapsed / turn)]
  }
  return [lane, pressure(start, finish, curve, elapsed / duration)]
}
function seeded(day) {
  let seed = 2166136261
  for (const c of version + day)
    seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}
export const peak = { LINEAR: 1, EASE_IN: 2, EASE_OUT: 2, SMOOTHSTEP: 1.5 }
export function dailyLevels(day) {
  const random = seeded(day)
  function pick(items, weight = () => 1) {
    const weights = items.map(weight)
    let draw = random() * weights.reduce((a, b) => a + b, 0)
    return items.find((_, i) => (draw -= weights[i]) < 0) ?? items.at(-1)
  }
  let level = 0,
    hitsLeft = rules.hitBlock[0],
    specialCount = 0,
    specialBag = [],
    balance = 0,
    lastCurve
  const weights = rules.weightsByType
  const previous = [null, null]
  function nextSpecial() {
    // Teach one sustained drill, then introduce the full corner transition.
    if (specialCount++ === 0) return 'HOLD'
    if (specialCount === 2) return 'SWITCH'
    if (!specialBag.length) {
      // Draw without replacement, so every skill returns regularly.
      specialBag = ['HOLD', 'TRAIL', 'BUILD', 'SWITCH']
    }
    const kind = pick(specialBag)
    specialBag.splice(specialBag.indexOf(kind), 1)
    return kind
  }
  function chooseLane() {
    // Alternation with seeded variation. A forced technical drill may add
    // one extra input; the next HIT immediately brings that back into balance.
    if (balance > 0) return 0
    if (balance < 0) return 1
    return pick([0, 1])
  }
  function pressureFor(lane, min) {
    const step = level < rules.technicalLevel ? rules.earlyStep : rules.step
    const max = level < rules.technicalLevel ? rules.earlyMax : 100
    const options = []
    for (let p = min; p <= max; p += step)
      if (
        previous[lane] === null ||
        Math.abs(previous[lane] - p) >= rules.targetGap
      )
        options.push(p)
    const result = pick(options, (p) => (p === 100 ? weights.maxPressure : 1))
    previous[lane] = result
    return result / 100
  }
  function shape() {
    if (level < rules.firstSwitch) return 'LINEAR'
    const choices = Object.keys(curves).filter((c) => c !== lastCurve)
    return (lastCurve = pick(choices, (c) =>
      c === 'LINEAR' && level < rules.advancedLevel ? rules.linearWeight : 1,
    ))
  }
  function seconds(distance, curve) {
    const min = Math.max(
      rules.minDuration,
      (distance * peak[curve]) / rules.peakSpeed,
    )
    return Math.ceil((min + random() * (rules.maxDuration - min)) * 100) / 100
  }
  return function next() {
    level++
    let kind, lane
    if (hitsLeft > 0) {
      kind = 'HIT'
      hitsLeft--
      lane = chooseLane()
    } else {
      kind = nextSpecial()
      const [min, max] = rules.hitBlock
      hitsLeft = min + Math.floor(random() * (max - min + 1))
      lane = kind === 'TRAIL' || kind === 'SWITCH' ? 0
        : kind === 'BUILD' ? 1 : chooseLane()
    }
    if (kind !== 'SWITCH') balance += lane ? 1 : -1
    const corner = kind === 'SWITCH',
      trail = kind === 'TRAIL' || corner,
      build = kind === 'BUILD' || corner
    const start =
      kind === 'BUILD'
        ? 0
        : pressureFor(
            lane,
            trail
              ? rules.brakeMin
              : level < rules.technicalLevel
                ? rules.earlyMin
                : level < rules.advancedLevel
                  ? rules.midMin
                  : rules.advancedMin,
          )
    const finish = build ? pressureFor(1, rules.throttleMin) : trail ? 0 : start
    const shapeCurve = trail || build ? shape() : 'LINEAR'
    // Ease-out removes the sharp acceleration at the end of a brake trail.
    const curve = trail && shapeCurve === 'EASE_IN' ? 'EASE_OUT' : shapeCurve
    const exitCurve = corner ? shape() : curve
    const turn = corner ? seconds(start, curve) : 0
    const duration = corner
      ? turn + seconds(finish, exitCurve)
      : kind === 'HIT'
        ? rules.lock
        : seconds(Math.abs(finish - start), curve)
    return {
      level,
      kind,
      lane,
      start,
      finish,
      curve,
      exitCurve,
      turn,
      duration,
      ...difficulty(level),
      liftTime: rules.release,
    }
  }
}
