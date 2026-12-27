// Share the existing Web Audio context so gameplay cues stay independent of music gain.
export function soundtrack() {
  let buffer, loading, source, volume, started, offset = 0
  let enabled = false
  let download, retry, failures = 0

  function preload() {
    download ??= fetch('/music/Midnight%20Overtaking%20Lane.mp3', {
      signal: AbortSignal.timeout?.(20000),
    }).then(response => {
      if (!response.ok) throw Error('Music unavailable')
      return response.arrayBuffer()
    }).catch(() => {
      download = null
      return null
    })
    return download
  }
  // Fetch during boot without creating an audio context before a user gesture.
  preload()

  function start(ctx) {
    if (!enabled || source || !buffer) return
    source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    volume = ctx.createGain()
    volume.gain.value = 0
    source.connect(volume).connect(ctx.destination)
    started = ctx.currentTime
    volume.gain.linearRampToValueAtTime(0.32, started + 0.02)
    source.start(started, offset)
  }

  return function sync(ctx, playing, reset = false) {
    enabled = playing
    if (!ctx) return
    clearTimeout(retry)
    if (!playing) {
      failures = 0
      if (source) {
        const now = ctx.currentTime
        offset = (offset + now - started) % buffer.duration
        volume.gain.cancelScheduledValues(now)
        volume.gain.setTargetAtTime(0, now, 0.006)
        source.stop(now + 0.04)
        source = null
      }
      if (reset) offset = 0
      return
    }
    if (buffer) return start(ctx)
    if (loading) return
    loading = preload()
      .then(data => {
        if (!data) throw Error('Music unavailable')
        return ctx.decodeAudioData(data)
      })
      .then(decoded => {
        buffer = decoded
        download = null
        start(ctx)
      })
      .catch(() => {
        download = null
        if (enabled && failures < 3) {
          retry = setTimeout(() => sync(ctx, true), 500 * 2 ** failures)
          failures++
        }
      })
      .finally(() => {
        loading = null
      })
  }
}
