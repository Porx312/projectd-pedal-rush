import { rules } from './balance.js'
import { target } from './challenge.js'
import { measurement } from './scoring.js'

export function deviation(task, phase, t, values) {
  const [lane, goal] = target(task, phase, t)
  const crossing =
    task.kind === 'SWITCH' &&
    phase === 'track' &&
    Math.abs(t - task.turn) <= rules.transition
  const diff = Math.max(
    Math.abs(values[lane] - goal),
    values[1 - lane] - (crossing ? rules.overlap : 0),
  )
  const required = phase === 'aim' ? task.start > 0 : task.kind === 'HOLD'
  if (phase === 'lift' || (phase === 'aim' && task.kind === 'BUILD'))
    return { lane, goal, diff, inside: Math.max(...values) <= rules.neutral }
  return {
    lane,
    goal,
    diff,
    inside: (!required || values[lane] > 0) && diff <= task.margin + 1e-8,
  }
}

// Resample the incoming analog trace at a fixed cadence, including between frames.
export function exercise(task, initial = [0, 0]) {
  const metrics = measurement(task)
  const state = {
    phase: 'aim', elapsed: 0, out: 0, score: null,
    bandMs: null, released: false,
    get reactionMs() { return metrics.reactionMs },
    get overshoot() { return metrics.overshoot },
  }
  let lock = 0,
    carry = 0,
    previous = [...initial],
    armed = Math.max(...initial) <= rules.neutral
  const enter = (phase) => {
    state.phase = phase
    state.elapsed = 0
  }
  function step(values) {
    state.elapsed += rules.tick
    const { phase, elapsed: t } = state
    if (phase === 'lift') {
      if (Math.max(...values) <= rules.neutral) {
        state.released = true
        state.score = metrics.score()
      }
      else if (t + 1e-9 >= task.liftTime) state.score = 0
      return
    }
    const { lane, goal, diff, inside } = deviation(task, phase, t, values)
    if (phase === 'aim') {
      if (Math.max(...values) <= rules.neutral) armed = true
      if (armed) metrics.aim(t, values, diff)
      if (inside && metrics.reactionMs !== null && state.bandMs === null)
        state.bandMs = Math.round(t * 1000)
      lock = inside && armed ? lock + rules.tick : 0
      const acquired = lock + 1e-9 >= rules.lock
      const deadline = t + 1e-9 >= task.time
      if (
        (acquired && (task.kind === 'HIT' || task.kind === 'SWITCH')) ||
        deadline
      ) {
        if (
          !armed ||
          !inside ||
          (!acquired && (task.kind === 'HIT' || task.kind === 'SWITCH'))
        )
          state.score = 0
        else enter(task.kind === 'HIT' ? 'lift' : 'track')
      }
      return
    }
    metrics.track(t, values, lane, goal, diff)
    state.out = inside ? 0 : state.out + rules.tick
    if (state.out + 1e-9 >= rules.correction) state.score = 0
    else if (t + 1e-9 >= task.duration && inside) enter('lift')
  }
  state.advance = (dt, values) => {
    if (dt <= 0 || state.score !== null) return
    for (
      let offset = rules.tick - carry;
      offset <= dt + 1e-10 && state.score === null;
      offset += rules.tick
    ) {
      step(
        previous.map((v, l) => v + (values[l] - v) * Math.min(1, offset / dt)),
      )
    }
    carry += dt
    carry -= Math.floor((carry + 1e-10) / rules.tick) * rules.tick
    previous = [...values]
  }
  return state
}
