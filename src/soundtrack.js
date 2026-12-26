// Share the existing Web Audio context so gameplay cues stay independent of music gain.
export function soundtrack() {
  let buffer, loading, source, volume, started, offset = 0
  let enabled = false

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
    if (!playing) {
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
    loading = fetch('/sunrise-split.mp3')
      .then(response => {
        if (!response.ok) throw Error('Music unavailable')
        return response.arrayBuffer()
      })
      .then(data => ctx.decodeAudioData(data))
      .then(decoded => {
        buffer = decoded
        start(ctx)
      })
      .catch(() => {
        // Keep the game and its cues working offline. Retry on the next resume.
        loading = null
      })
  }
}
