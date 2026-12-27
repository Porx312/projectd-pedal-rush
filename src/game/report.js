import { rules, version } from './balance.js'
import { dailyLevels } from './challenge.js'
import { award } from './scoring.js'
export const recordKey = (id, day) => 'pedal:' + version + ':' + day + ':' + id
export const utcDay = (ms = Date.now()) =>
  new Date(ms).toISOString().slice(0, 10)

// Replay the submitted tenths-of-a-percent grades against the daily sequence.
// This checks arithmetic, not the authenticity of physical pedal measurements.
export function valid(r, now = Date.now()) {
  if (
    !r ||
    r.version !== version ||
    r.mode !== 'Control' ||
    ![utcDay(now), utcDay(now - 86400000)].includes(r.day)
  )
    return false
  if (
    !Array.isArray(r.trace) ||
    r.trace.length !== r.count ||
    r.count < rules.lives ||
    r.count > 100000 ||
    !Array.isArray(r.inputs) ||
    !r.inputs.length ||
    r.inputs.length > 3 ||
    (r.reactionMs != null && (!Number.isInteger(r.reactionMs) ||
      r.reactionMs < 1 || r.reactionMs > 4000)) ||
    !r.inputs.every((i) => ['Pedales', 'Mando', 'Táctil'].includes(i)) ||
    !Array.isArray(r.marks) ||
    r.marks.length !== Math.min(r.count, 44)
  )
    return false
  const next = dailyLevels(r.day),
    sum = [0, 0],
    n = [0, 0]
  let score = 0,
    combo = 0,
    best = 0,
    misses = 0,
    total = 0
  for (const [index, value] of r.trace.entries()) {
    if (
      !Number.isInteger(value) ||
      value < 0 ||
      value > 1000 ||
      misses >= rules.lives
    )
      return false
    const task = next(),
      result = award(value / 10, combo)
    if (result.miss) misses++
    score += result.points
    combo = result.combo
    best = Math.max(best, combo)
    total += value / 10
    const offset = index - r.count + r.marks.length
    if (offset >= 0 && r.marks[offset] !== (result.miss ? 2 : task.lane))
      return false
    for (let l = 0; l < 2; l++)
      if (task.lane === l || task.kind === 'SWITCH') {
        sum[l] += value / 10
        n[l]++
      }
  }
  return (
    misses === rules.lives &&
    score === r.score &&
    best === r.combo &&
    Number((total / r.count).toFixed(1)) === r.accuracy &&
    [r.brake, r.gas].every(
      (v, l) => v === (n[l] ? Math.round(sum[l] / n[l]) : null),
    )
  )
}
