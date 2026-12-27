import { rules } from './balance.js'
import { clamp } from './challenge.js'
export function accuracy(kind, metrics) {
  let loss = 0
  for (const [name, weight] of Object.entries(rules.weights[kind]))
    loss += weight * (metrics[name] ?? 0)
  return Math.round(1000 * clamp(1 - loss / 100)) / 10
}
export const multiplier = (combo) =>
  Math.min(rules.maxMultiplier, 1 + Math.floor(combo / rules.comboStep))
export function award(score, combo) {
  const [grade, , base] = rules.grades.find(([, min]) => score >= min)
  return {
    grade,
    points: base * multiplier(combo),
    combo: base ? combo + 1 : 0,
    miss: !base,
  }
}
export function normalize(raw) {
  if (!Number.isFinite(raw) || raw <= rules.deadzone) return 0
  return clamp((raw - rules.deadzone) / (1 - rules.deadzone))
}
export function measurement(task) {
  const { margin, kind, time } = task
  const window = Math.round(rules.stabilityWindow / rules.tick)
  const recent = [],
    acquisition = []
  let signed = 0,
    squared = 0,
    reaction,
    initial = 0,
    peak = 0,
    error = 0,
    variation = 0,
    samples = 0,
    transition = 0,
    crossing = 0,
    overlap = 0
  return {
    get reactionMs() {
      return reaction === undefined ? null : Math.round(reaction * 1000)
    },
    get overshoot() {
      return peak
    },
    aim(t, values, diff) {
      const input = values[task.lane]
      if (kind !== 'BUILD') {
        if (input > rules.neutral && reaction === undefined) reaction = t
        peak = Math.max(peak, input - task.start)
      }
      // Score the final acquisition window, excluding the approach from neutral.
      acquisition.push(Math.min(rules.maxError, diff / margin))
      if (acquisition.length > Math.ceil(rules.lock / rules.tick))
        acquisition.shift()
      initial = acquisition.reduce((sum, v) => sum + v, 0) / acquisition.length
    },
    track(t, values, lane, goal, diff) {
      // BUILD starts with a mandatory wait. Its first cue is the rising line.
      if (kind === 'BUILD' && reaction === undefined && values[lane] > rules.neutral)
        reaction = t
      const residual = (values[lane] - goal) / margin
      signed += residual
      squared += residual * residual
      const previous = recent[samples % window]
      if (previous !== undefined) variation += Math.abs(previous - residual)
      recent[samples % window] = residual
      samples++
      error += Math.min(rules.maxError, diff / margin)
      if (kind === 'SWITCH') {
        const extra = Math.max(0, Math.min(...values) - rules.overlap)
        overlap += extra * rules.tick
        if (Math.abs(t - task.turn) <= rules.transition) {
          transition += diff / margin
          crossing++
        }
      }
      if ((lane === 1 && task.finish > 0) || kind === 'HOLD')
        peak = Math.max(peak, values[lane] - task.finish)
    },
    score() {
      return accuracy(kind, {
        initial,
        overshoot: peak / margin,
        reaction: clamp(((reaction ?? time) - rules.reactionGrace) / time),
        tracking: error / Math.max(1, samples),
        stability:
          kind === 'HOLD'
            ? Math.sqrt(
                Math.max(0, squared / samples - (signed / samples) ** 2),
              )
            : variation / Math.max(1, samples - window),
        transition: transition / Math.max(1, crossing),
        overlap: overlap / (rules.transition * margin),
      })
    },
  }
}
