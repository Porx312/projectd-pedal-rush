import { rules } from './balance.js'
import { clamp } from './challenge.js'
import { paintScenery } from './scenery.js'

const backdrop = document.createElement('canvas')
const pct = (v) => Math.round(v * 100) + '%'
const pixelReady = () => document.fonts?.check('12px "Press Start 2P"')

export function geometry(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const compact = w <= 900 || h <= 720
  const header = document.querySelector('header').getBoundingClientRect()
  const mobile = w < 560
  const embedded = document.documentElement.classList.contains('discord-embedded')
  const top = 0
  const horizon = 0
  const inset = parseFloat(getComputedStyle(document.body).paddingBottom) || 0
  const room = Math.max(96, h - top - inset - 8)
  const padHeight = Math.min(
    navigator.maxTouchPoints ? (compact ? 96 : 132) : compact ? 72 : 96,
    Math.max(58, room * 0.18),
    Math.max(58, room - 220),
  )
  const base = h - padHeight - 6 - inset
  const half = mobile
    ? w / 2
    : Math.min(w * (embedded || compact ? 0.46 : 0.42), w / 2 - 24, 680)
  const far = half * (mobile ? 0.36 : 0.28)
  return {
    w,
    h,
    top,
    horizon,
    headerBottom: header.bottom,
    base,
    half,
    far,
    mobile,
    padHeight,
    range: Math.max(1, base - top),
  }
}

const pedalPaths = [null, null]
export function hitsPedal(canvas, lane, x, y) {
  const path = pedalPaths[lane]
  if (!path) return false
  const ctx = canvas.getContext('2d')
  ctx.save()
  ctx.resetTransform()
  const hit = ctx.isPointInPath(path, x, y)
  ctx.restore()
  return hit
}

function compactWell(width) {
  return width < 560 ? 150 : 210
}
function face(size) {
  return pixelReady()
    ? Math.max(8, Math.round(size)) + 'px "Press Start 2P"'
    : 'bold ' + Math.max(11, Math.round(size * 1.35)) + 'px monospace'
}

export function render(canvas, state) {
  const {
    mode,
    task,
    phase,
    elapsed,
    feedback,
    lane,
    value,
    inside,
    values,
    lives = 3,
  } = state
  const layout = geometry(canvas)
  const {
    w,
    h,
    top,
    horizon,
    headerBottom,
    base,
    half,
    far,
    mobile,
    padHeight,
    range,
  } = layout
  if (!w || !h) return
  const d = Math.min(devicePixelRatio, 2),
    ctx = canvas.getContext('2d')
  if (
    canvas.width !== Math.round(w * d) ||
    canvas.height !== Math.round(h * d) ||
    !backdrop.width ||
    backdrop.width !== canvas.width ||
    backdrop.height !== canvas.height
  ) {
    backdrop.width = canvas.width = Math.round(w * d)
    backdrop.height = canvas.height = Math.round(h * d)
    const bg = backdrop.getContext('2d')
    bg.setTransform(1, 0, 0, 1, 0, 0)
    bg.scale(d, d)
    paintScenery(bg, w, h)
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(backdrop, 0, 0)
  ctx.setTransform(d, 0, 0, d, (d * w) / 2, 0)

  const scale = Math.max(0.72, Math.min(1.15, half / 220, range / 340))
  const text = (label, x, y, size, color = '#fff') => {
    ctx.font = face(size * scale)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(label, x, y)
  }
  const plate = (x, y, width, height, fill, stroke) => {
    ctx.fillStyle = '#000'
    ctx.fillRect(x - width / 2 + 3, y - height / 2 + 3, width, height)
    ctx.fillStyle = fill
    ctx.fillRect(x - width / 2, y - height / 2, width, height)
    ctx.strokeStyle = stroke
    ctx.lineWidth = 3
    ctx.strokeRect(
      x - width / 2 + 1.5,
      y - height / 2 + 1.5,
      width - 3,
      height - 3,
    )
  }

  const running = mode === 'run'
  const active = running && (phase === 'aim' || phase === 'track')
  const duration = {
    aim: task.time,
    track: task.duration,
    lift: task.liftTime,
    ready: rules.ready,
  }[phase]
  const action =
    phase === 'lift'
      ? 'RELEASE'
      : phase === 'aim'
        ? task.kind === 'BUILD'
          ? 'WAIT'
          : task.kind
        : task.kind === 'SWITCH'
          ? lane
            ? 'BUILD'
            : 'TRAIL'
          : task.kind

  let banner = ''
  let bannerColor = '#ffe566'
  if (mode === 'pause') banner = 'PAUSED'
  else if (running && phase === 'ready')
    banner = 'GET READY  ' + Math.ceil(rules.ready - elapsed)
  else if (running && phase === 'feedback') {
    banner = feedback === 'CRASH' ? 'CRASH  -1 LIFE' : feedback
    bannerColor = feedback === 'CRASH' ? '#ff5a4a' : '#9dff7a'
  }
  if (running && phase === 'feedback' && feedback === 'CRASH') {
    ctx.fillStyle = '#ff2a2a44'
    ctx.fillRect(-w / 2, 0, w, h)
  }

  const yAt = (p) => top + range * p
  const depth = (y) => clamp((y - horizon) / Math.max(1, base - horizon))
  const edgeAt = (y) => {
    const p = depth(y)
    return far + (half - far) * Math.pow(p, 0.92)
  }
  const edge = (p) => edgeAt(yAt(p))
  ctx.beginPath()
  ctx.moveTo(-far, horizon)
  ctx.lineTo(far, horizon)
  ctx.lineTo(half, base)
  ctx.lineTo(-half, base)
  ctx.closePath()
  ctx.fillStyle = '#3a3f48'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(-Math.max(3, far * 0.04), horizon)
  ctx.lineTo(Math.max(3, far * 0.04), horizon)
  ctx.lineTo(10, base)
  ctx.lineTo(-10, base)
  ctx.closePath()
  ctx.fillStyle = '#2c3138'
  ctx.fill()
  for (let j = 1; j < 10; j++) {
    const y = horizon + (base - horizon) * (j / 10)
    const p = depth(y)
    if (p < 0.12) continue
    const mark = 2 + p * 6
    ctx.globalAlpha = Math.min(1, (p - 0.12) / 0.28)
    ctx.fillStyle = '#d5d0c4'
    ctx.fillRect(-mark / 2, y - 6, mark, 10 + p * 6)
    ctx.globalAlpha = 1
  }
  const colors = ['#ff4135', '#42aeff']
  for (let l = 0; l < 2; l++) {
    const side = l ? 1 : -1
    const col = colors[l]
    const goal = (active || (running && phase === 'lift')) && lane === l
    const point = (p, t) => {
      const y = yAt(p)
      return [side * edgeAt(y) * t, y]
    }
    const strip = (a, b) => [point(a, 0), point(a, 1), point(b, 1), point(b, 0)]
    const fillPoly = (points, fill) => {
      ctx.beginPath()
      for (const [x, y] of points) ctx.lineTo(x, y)
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
    }
    const laneX = (p) => (point(p, 0)[0] + point(p, 1)[0]) / 2
    const laneW = (p) => Math.abs(point(p, 1)[0] - point(p, 0)[0])

    const pressure = values[l]
    if (pressure > 0) {
      fillPoly(strip(1 - pressure, 1), col + 'e6')
      ctx.save()
      ctx.strokeStyle = col
      ctx.lineWidth = 6
      ctx.shadowColor = col
      ctx.shadowBlur = 18
      ctx.beginPath()
      ctx.moveTo(...point(0, 1))
      ctx.lineTo(...point(1, 1))
      ctx.stroke()
      ctx.restore()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(...point(1 - pressure, 0))
      ctx.lineTo(...point(1 - pressure, 1))
      ctx.stroke()
    }
    for (let j = 1; j < 9; j++) {
      const p = j / 9
      const lit = pressure >= 1 - p
      ctx.globalAlpha = 0.35 + p * 0.65
      ctx.fillStyle = lit ? col : '#d5d0c4'
      const dash = Math.max(3, laneW(p) * 0.055)
      ctx.fillRect(laneX(p) - dash / 2, yAt(p) - 7, dash, 8 + p * 8)
      ctx.globalAlpha = 1
    }

    if (!goal && pressure > 0.005) {
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(...point(1 - pressure, 0))
      ctx.lineTo(...point(1 - pressure, 1))
      ctx.stroke()
    }
    ctx.strokeStyle = pressure > 0 ? col : '#e4dfd2'
    ctx.lineWidth = pressure > 0 ? 3 : 2
    ctx.beginPath()
    ctx.moveTo(side * far, horizon)
    ctx.lineTo(side * half, base)
    ctx.stroke()

    const wellTop = base + 2
    const wellH = padHeight - 4
    const wellW = Math.min(laneW(1) - (mobile ? 8 : 16), compactWell(w))
    const wellLeft = laneX(1) - wellW / 2
    const cx = laneX(1)
    ctx.fillStyle = '#000'
    ctx.fillRect(wellLeft + 3, wellTop + 3, wellW, wellH)
    ctx.fillStyle = '#141b28'
    ctx.fillRect(wellLeft, wellTop, wellW, wellH)
    ctx.strokeStyle = col
    ctx.lineWidth = 3
    ctx.strokeRect(wellLeft + 1.5, wellTop + 1.5, wellW - 3, wellH - 3)

    const amount = values[l]
    const travel = Math.min(wellH * 0.28, 34)
    const pedalY = wellTop + wellH * 0.56 - travel * amount
    drawPedal(ctx, cx, pedalY, amount, l, Math.min(wellW * 0.62, 132), scale)
    text((l ? 'THROTTLE ' : 'BRAKE ') + pct(amount), cx, wellTop - 11, 7, col)

    const region = new Path2D()
    const width = Math.min(wellW * 0.62, 132) / 92
    const pw = (l ? 42 : 74) * width,
      ph = (l ? 78 : 58) * width * (1 - amount * 0.18)
    region.rect(w / 2 + cx - pw / 2, pedalY + amount * 8 - ph / 2, pw, ph)
    pedalPaths[l] = region
  }
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(-far, horizon)
  ctx.lineTo(far, horizon)
  ctx.lineTo(half, base)
  ctx.lineTo(-half, base)
  ctx.closePath()
  ctx.clip()
  const mistEnd = Math.max(headerBottom + 28, range * 0.22)
  const mist = ctx.createLinearGradient(0, 0, 0, mistEnd)
  mist.addColorStop(0, '#070b14f2')
  mist.addColorStop(0.4, '#070b14aa')
  mist.addColorStop(0.75, '#070b1444')
  mist.addColorStop(1, '#070b1400')
  ctx.fillStyle = mist
  ctx.fillRect(-half, horizon, half * 2, mistEnd - horizon)
  ctx.restore()
  for (let l = 0; l < 2; l++) {
    const side = l ? 1 : -1
    const goal = (active || (running && phase === 'lift')) && lane === l
    if (!goal) continue
    const point = (p, t) => {
      const y = yAt(p)
      return [side * edgeAt(y) * t, y]
    }
    const strip = (a, b) => [point(a, 0), point(a, 1), point(b, 1), point(b, 0)]
    const laneX = (p) => (point(p, 0)[0] + point(p, 1)[0]) / 2
    const laneW = (p) => Math.abs(point(p, 1)[0] - point(p, 0)[0])
    const p = 1 - value
    const tolerance =
      phase === 'lift' || (phase === 'aim' && task.kind === 'BUILD')
        ? rules.neutral
        : task.margin
    const band = inside ? '#9dff7a' : state.out ? '#ffbf57' : '#ffe566'
    ctx.beginPath()
    for (const [x, y] of strip(clamp(p - tolerance), clamp(p + tolerance)))
      ctx.lineTo(x, y)
    ctx.closePath()
    ctx.fillStyle = band + '55'
    ctx.fill()
    if (phase === 'aim' && p > 0.18) {
      const fall = p * clamp(elapsed / task.time)
      const noteH = Math.min(range * 0.14, 44 * scale)
      const noteW = Math.min(laneW(fall) - 12, 128 * scale)
      plate(
        laneX(fall),
        Math.max(headerBottom + noteH / 2, yAt(fall) - noteH / 2),
        noteW,
        noteH,
        '#142033',
        band,
      )
      text(
        action,
        laneX(fall),
        Math.max(headerBottom + noteH / 2, yAt(fall) - noteH / 2),
        9,
        band,
      )
    }
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(...point(p, 0))
    ctx.lineTo(...point(p, 1))
    ctx.stroke()
    const boxW = Math.min(
      Math.max(72, laneW(p) - 14),
      Math.max(96 * scale, action.length * 12 * scale),
    )
    const boxH = 38 * scale
    const boxY = Math.max(
      headerBottom + boxH / 2 + 4,
      yAt(p) + (p < 0.7 ? boxH * 0.7 : -boxH * 0.7),
    )
    plate(laneX(p), boxY, boxW, boxH, '#10182a', band)
    text(action, laneX(p), boxY - 6 * scale, 9, band)
    text(pct(value), laneX(p), boxY + 9 * scale, 8, '#fff')
  }
  if (banner) {
    const crash = phase === 'feedback' && feedback === 'CRASH'
    plate(
      0,
      headerBottom + 36 * scale,
      Math.min(Math.max(half * 1.2, 260), w * 0.84),
      crash ? 64 * scale : 36 * scale,
      '#10182a',
      bannerColor,
    )
    text(
      banner,
      0,
      headerBottom + (crash ? 24 : 36) * scale,
      crash ? 14 : 11,
      bannerColor,
    )
    if (crash)
      text(
        state.lastAccuracy.toFixed(1) + '% · ' + lives + ' LEFT',
        0,
        headerBottom + 48 * scale,
        10,
        '#fff',
      )
  }
  if (running && phase === 'lift') {
    plate(0, headerBottom + 36 * scale, 164 * scale, 32 * scale, '#10182a', '#ffe566')
    text('RELEASE BOTH', 0, headerBottom + 36 * scale, 10, '#ffe566')
  }
  if (active && task.kind === 'BUILD' && phase === 'aim') {
    plate(0, headerBottom + 36 * scale, 178 * scale, 32 * scale, '#10182a', '#42aeff')
    text('BUILD TO ' + pct(task.finish), 0, headerBottom + 36 * scale, 10, '#fff')
  }
  if (active && task.kind === 'SWITCH' && lane === 0) {
    const x = edge(0.6) * 0.5
    plate(
      x,
      yAt(0.6),
      Math.min(edge(0.6) - 5, 130 * scale),
      34 * scale,
      '#10182a',
      '#42aeff',
    )
    text('NEXT BUILD', x, yAt(0.6) - 7 * scale, 8, '#42aeff')
    text(pct(task.finish), x, yAt(0.6) + 7 * scale, 8, '#fff')
  }
  if (running && duration && phase !== 'feedback') {
    const remain = clamp(1 - elapsed / duration)
    const x = mobile ? half - 18 : Math.min(half + 10, w / 2 - 20)
    ctx.fillStyle = '#000'
    const timerTop = Math.max(
      headerBottom + 8,
      document.querySelector('.daily').getBoundingClientRect().bottom + 8,
    )
    const timerHeight = Math.max(1, base - timerTop)
    ctx.fillRect(x, timerTop, 14, timerHeight)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 3
    ctx.strokeRect(x, timerTop, 14, timerHeight)
    const fillH = timerHeight * remain
    ctx.fillStyle = remain < 0.25 ? '#ff5a4a' : '#7CFF6B'
    ctx.fillRect(x + 3, top + range - fillH + 3, 8, Math.max(0, fillH - 6))
  }
}

function drawPedal(ctx, x, y, amount, lane, width, scale) {
  const w = (lane ? 42 : 74) * (width / 92)
  const h = (lane ? 78 : 58) * (width / 92)
  ctx.save()
  ctx.translate(x, y + amount * 8)
  ctx.scale(1, 1 - amount * 0.18)
  ctx.fillStyle = '#2a2e36'
  ctx.fillRect(-10 * scale, -h * 0.72, 20 * scale, h * 0.7)
  ctx.fillStyle = '#07080b'
  ctx.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 10)
  const metal = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2)
  metal.addColorStop(0, '#fff')
  metal.addColorStop(0.4, '#a7adb6')
  metal.addColorStop(1, '#6d727c')
  ctx.fillStyle = metal
  ctx.fillRect(-w / 2, -h / 2, w, h)
  if (amount > 0) {
    ctx.fillStyle = lane ? '#42aeff' : '#ff4135'
    ctx.fillRect(-w / 2, h / 2 - h * amount, w, h * amount)
  }
  const cols = lane ? 2 : 4
  const rows = lane ? 5 : 3
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const px = (col - (cols - 1) / 2) * (w / (cols + 0.4))
      const py = (row - (rows - 1) / 2) * (h / (rows + 0.6))
      ctx.fillStyle = '#15171a'
      ctx.fillRect(px - 4, py - 4, 8, 8)
    }
  ctx.restore()
}
