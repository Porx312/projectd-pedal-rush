// Local driving feedback. The leaderboard continues to use the original scores.
export function runStats() {
  const pedals = [[], []]
  const misses = new Map()
  function record(task, engine, miss, values) {
    const { reactionMs, bandMs, phase, released, overshoot } = engine
    // SWITCH has one cue, on the brake. BUILD starts inside the zero band.
    pedals[task.lane].push({ reactionMs, bandMs, miss })
    if (!miss) return ''
    let cause
    if (released)
      cause = overshoot > task.margin ? 'OVERSHOOT' : 'LOW ACCURACY'
    else if (phase === 'lift') cause = 'LATE RELEASE'
    else if (phase === 'track') cause = 'OUT OF BAND'
    else if (task.kind === 'BUILD') cause = 'EARLY PRESS'
    else if (values[1 - task.lane] > task.margin) cause = 'WRONG PEDAL'
    else if (reactionMs === null) cause = 'NO RESPONSE'
    else if (overshoot > task.margin) cause = 'OVERSHOOT'
    else cause = 'TIME UP'
    misses.set(cause, (misses.get(cause) || 0) + 1)
    return cause
  }
  function summary() {
    const [cause, count] = [...misses].sort((a, b) => b[1] - a[1])[0] || []
    const tips = {
      'LATE RELEASE': 'Lift both pedals as soon as RELEASE BOTH appears.',
      'OUT OF BAND': 'Follow the moving line with smaller pressure changes.',
      'EARLY PRESS': 'Wait for the line to rise before adding throttle.',
      'WRONG PEDAL': 'Use only the highlighted pedal. Release the other one fully.',
      'NO RESPONSE': 'Start with both pedals released. Press the highlighted pedal.',
      'OVERSHOOT': 'Ease into the last part of the press to avoid going past the line.',
      'TIME UP': 'Reach the band sooner and settle on the white line.',
      'LOW ACCURACY': 'Aim for the white line, not just the edge of the band.',
    }
    return { cause, count, tip: tips[cause] }
  }
  return { record, summary, pedals }
}

export function timings(attempts) {
  const times = attempts.map(a => a.reactionMs).filter(t => t !== null)
  const bands = attempts.map(a => a.bandMs).filter(t => t !== null)
  const average = list => list.length
    ? Math.round(list.reduce((sum, t) => sum + t, 0) / list.length)
    : null
  const clean = attempts.filter(a => !a.miss && a.reactionMs !== null)
  return {
    samples: times.length,
    reaction: average(times),
    band: average(bands),
    best: clean.length ? Math.min(...clean.map(a => a.reactionMs)) : null,
  }
}
