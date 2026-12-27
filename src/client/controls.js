import { geometry, hitsPedal } from './stage.js'
import { clamp } from '../game/challenge.js'

export function bindControls(canvas, blocked) {
  const touch = new Map()
  const returns = [null, null]
  canvas.onpointerdown = (e) => {
    if (!navigator.maxTouchPoints || e.pointerType !== 'touch' || blocked())
      return
    const { w, base, padHeight } = geometry(canvas)
    const lane = Number(e.offsetX > w / 2)
    if (!hitsPedal(canvas, lane, e.offsetX, e.offsetY)) return
    const y = e.offsetY - base
    if ([...touch.values()].some((p) => p.lane === lane)) return
    returns[lane] = null
    canvas.setPointerCapture(e.pointerId)
    const unit = padHeight / 178
    touch.set(e.pointerId, {
      lane,
      value: 0,
      start: e.offsetY,
      distance: Math.min(116 * unit, Math.max(64 * unit, y)),
    })
  }
  canvas.onpointermove = (e) => {
    const p = touch.get(e.pointerId)
    if (p && e.pointerType === 'touch')
      p.value = clamp((p.start - e.offsetY) / p.distance)
  }
  canvas.onpointerup =
    canvas.onpointercancel =
    canvas.onlostpointercapture =
      (e) => {
        const p = touch.get(e.pointerId)
        if (!p) return
        returns[p.lane] = { at: performance.now(), from: p.value }
        touch.delete(e.pointerId)
      }
  // Only ease the displayed pressure. Scoring sees zero immediately.
  function displayPressure(value, lane) {
    const r = returns[lane]
    if (!r) return value
    const remaining = clamp(1 - (performance.now() - r.at) / 140)
    if (!remaining) returns[lane] = null
    return Math.max(value, r.from * remaining * remaining)
  }
  return { touch, displayPressure, clearControls: () => touch.clear() }
}
