import { rules } from '../game/balance.js'
import { clamp } from '../game/challenge.js'
import { paintScenery, roadsidePine } from '../graphics/scenery.js'

const backdrop = document.createElement('canvas')
const pine = roadsidePine()
const shadedPine = roadsidePine(true)
// Height and distance from the rail. Gaps between groups reveal the pass.
const roadside = [
  [0.94, 0], [1.12, 0.21], [0.75, 0.04], [0.92, 0.18],
  [1.05, 0], [0.73, 0.12], null, [0.86, 0.19],
  [1.08, 0.02], [0.82, 0.16], [0.9, 0], null,
]
const pct = (v) => Math.round(v * 100) + '%'
const pixelReady = () => document.fonts?.check('12px "Press Start 2P"')

export function geometry(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const compact = w <= 900 || h <= 720
  const header = document.querySelector('header').getBoundingClientRect()
  const mobile = w < 560
  const embedded = document.documentElement.classList.contains('discord-embedded')
  const horizon = 0
  const inset = parseFloat(getComputedStyle(document.body).paddingBottom) || 0
  const room = Math.max(96, h - inset - 8)
  const padHeight = Math.min(
    navigator.maxTouchPoints ? (compact ? 144 : 160) : compact ? 100 : 138,
    Math.max(64, room * 0.26),
    Math.max(58, room - 170),
  )
  const base = h - padHeight - 8 - inset
  const half = mobile
    ? w / 2
    : Math.min(w * (embedded || compact ? 0.43 : 0.36), w / 2 - 24, 680)
  let far = half * (mobile ? 0.33 : 0.24)
  // Only labels and the timer need to clear the compact instruments.
  let hudBottom = horizon
  if (compact) {
    const panel = document.querySelector('.daily').getBoundingClientRect()
    const cueScale = Math.max(0.72, Math.min(1.15, base / 340))
    hudBottom = Math.max(panel.bottom + 7, header.bottom + 14 + 54 * cueScale)
    // Fit the road edge inside the panel's lower corner on short displays.
    const depth = Math.min(0.95, panel.bottom / Math.max(1, base))
    const limit = (panel.left - w / 2 - 4 - half * depth) / (1 - depth)
    far = Math.min(far, Math.max(half * 0.1, limit))
  }
  return {
    w,
    h,
    hudBottom,
    horizon,
    headerBottom: header.bottom,
    base,
    half,
    far,
    mobile,
    padHeight,
    range: Math.max(1, base - horizon),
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
    roadTravel = 0,
  } = state
  const layout = geometry(canvas)
  const {
    w,
    h,
    hudBottom,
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

  const scale = Math.max(0.72, Math.min(1.15, half / 220, (base - hudBottom) / 340))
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

  const reaction = state.reactionMs == null ? '' : state.reactionMs + ' ms'
  let banner = '', detail = ''
  const crash = phase === 'feedback' && feedback === 'CRASH'
  let bannerColor = '#ffe566'
  if (mode === 'pause') banner = 'PAUSED'
  else if (running && phase === 'ready')
    banner = 'GET READY  ' + Math.ceil(rules.ready - elapsed)
  else if (running && phase === 'feedback') {
    banner = crash ? state.missCause : feedback
    detail = crash ? '-1 LIFE · ' + lives + ' LEFT' : reaction
    bannerColor = crash ? '#ff7466' : '#9dff7a'
  } else if (running && phase === 'lift') {
    banner = 'RELEASE BOTH'
    detail = reaction
  } else if (active && task.kind === 'BUILD' && phase === 'aim') {
    banner = 'WAIT · BUILD ' + pct(task.finish)
    bannerColor = '#86dcff'
  } else if (active && reaction) {
    banner = 'REACTION'
    detail = reaction
    bannerColor = '#9deaff'
  }
  if (running && phase === 'feedback' && feedback === 'CRASH') {
    ctx.fillStyle = '#ff2a2a44'
    ctx.fillRect(-w / 2, 0, w, h)
  }

  const yAt = (p) => horizon + range * p
  const clearY = Math.max(hudBottom, headerBottom + 12 + 54 * scale)
  // A central reaction banner would hide high targets on short screens.
  const inlineTime = banner === 'REACTION' && yAt(1 - value) < clearY + 4
  if (inlineTime) banner = ''
  const depth = (y) => clamp((y - horizon) / Math.max(1, base - horizon))
  const edgeAt = (y) => {
    const p = depth(y)
    return far + (half - far) * p
  }
  const edge = (p) => edgeAt(yAt(p))
  // The asphalt continues behind the pedals, where pressure reaches zero.
  const roadEnd = Math.min(w / 2, half * 1.18)
  ctx.beginPath()
  ctx.moveTo(-far - 3, horizon)
  ctx.lineTo(far + 3, horizon)
  ctx.lineTo(roadEnd, h)
  ctx.lineTo(-roadEnd, h)
  ctx.closePath()
  ctx.fillStyle = '#3a3f48'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(-far, horizon)
  ctx.lineTo(far, horizon)
  ctx.lineTo(half, base)
  ctx.lineTo(-half, base)
  ctx.closePath()
  ctx.fillStyle = '#3a3f48'
  ctx.fill()
  // Perspective-scrolling centre dashes; never change where pressure is judged.
  for (let j = 0; j < 17; j++) {
    const z = (j / 17 + roadTravel) % 1
    const p = z * z
    const next = Math.min(1, (z + 0.025) ** 2)
    const y = horizon + (h - horizon) * p
    const mark = 1.5 + p * 5
    ctx.globalAlpha = Math.min(1, p * 2.8)
    ctx.fillStyle = '#d5d0c4'
    ctx.fillRect(-mark / 2, y, mark, Math.max(2, (next - p) * (h - horizon)))
    ctx.globalAlpha = 1
  }
  drawGuardrails(ctx, layout, roadTravel)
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

    const wellTop = base + 4
    const wellH = padHeight - 8
    const wellW = Math.min(laneW(1) - (mobile ? 12 : 18), compactWell(w))
    const wellLeft = laneX(1) - wellW / 2
    const cx = laneX(1)
    const bright = l ? '#86dcff' : '#ff8272'
    drawPedal(ctx, cx, wellTop, wellW, wellH, pressure, l, col, bright, goal)
    text((l ? 'THROTTLE ' : 'BRAKE ') + pct(pressure), cx, wellTop + wellH - 10, 7, bright)

    // Generous touch target around the pedal, not the pressure track itself.
    const region = new Path2D()
    region.roundRect(w / 2 + wellLeft, wellTop, wellW, wellH, 10)
    pedalPaths[l] = region
  }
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
    const correcting = phase === 'track' && state.out > 0
    const wrongPedal = active && !inside && state.otherPedal
    const warning = correcting || wrongPedal
    const band = inside ? '#9dff7a' : warning ? '#ffbf57' : '#ffe566'
    ctx.beginPath()
    for (const [x, y] of strip(clamp(p - tolerance), clamp(p + tolerance)))
      ctx.lineTo(x, y)
    ctx.closePath()
    ctx.fillStyle = band + '55'
    ctx.fill()
    if (phase === 'aim' && p > 0.18 && yAt(p) > clearY + 48 * scale) {
      const fall = p * clamp(elapsed / task.time)
      const noteH = Math.min(range * 0.14, 44 * scale)
      const noteW = Math.max(48, Math.min(laneW(fall) - 8, 128 * scale))
      plate(
        laneX(fall),
        Math.max(clearY + noteH / 2, yAt(fall) - noteH / 2),
        noteW,
        noteH,
        '#142033',
        band,
      )
      text(
        action,
        laneX(fall),
        Math.max(clearY + noteH / 2, yAt(fall) - noteH / 2),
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
    let prompt = action
    if (wrongPedal) prompt = l ? 'OFF BRAKE' : 'OFF GAS'
    else if (correcting) prompt = state.tooHigh ? 'EASE OFF' : 'PRESS'
    const boxW = Math.min(
      Math.max(86, laneW(p) - 14),
      Math.max(96 * scale, prompt.length * 12 * scale),
    )
    const boxH = (inlineTime ? 54 : 38) * scale
    const below = hudBottom ? yAt(p) + boxH + 10 <= base : p < 0.7
    const boxY = Math.max(clearY + boxH / 2 + 4,
      yAt(p) + (below ? 1 : -1) * (boxH / 2 + 6))
    const boxX = side * edgeAt(boxY) / 2
    plate(boxX, boxY, boxW, boxH, '#10182a', band)
    const labelY = boxY - (inlineTime ? 8 * scale : 0)
    text(prompt, boxX, labelY - 6 * scale, 9, band)
    if (inlineTime) text(reaction, boxX, boxY + 17 * scale, 8, '#9deaff')
    if (correcting) {
      ctx.fillStyle = '#080f1c'
      ctx.fillRect(boxX - boxW / 2 - 2, boxY + boxH / 2, boxW + 4, 8)
      ctx.fillStyle = '#ffbf57'
      ctx.fillRect(boxX - boxW / 2, boxY + boxH / 2 + 2,
        boxW * clamp(1 - state.out / rules.correction), 4)
    }
    text(pct(value), boxX, labelY + 9 * scale, 8, '#fff')
  }
  if (banner) {
    const x = 0
    const boxW = Math.min(w * 0.48, (detail ? 200 : 190) * scale)
    const boxH = (detail ? 54 : 34) * scale
    const y = headerBottom + boxH / 2 + 8
    plate(x, y, boxW, boxH, crash ? '#401927' : '#10182a', bannerColor)
    text(banner, x, y - (detail ? 10 * scale : 0),
      Math.min(10, (boxW - 8) / (banner.length * scale)), bannerColor)
    if (detail) text(detail, x, y + 10 * scale, crash ? 9 : 12, '#fff')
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
    const x = mobile ? Math.min(half - 12, w / 2 - 15) : Math.min(half + 10, w / 2 - 20)
    ctx.fillStyle = '#000'
    const timerTop = hudBottom + 8
    const timerHeight = Math.max(1, base - timerTop)
    ctx.fillRect(x, timerTop, 14, timerHeight)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 3
    ctx.strokeRect(x, timerTop, 14, timerHeight)
    const fillH = timerHeight * remain
    ctx.fillStyle = remain < 0.25 ? '#ff5a4a' : '#7CFF6B'
    ctx.fillRect(x + 3, base - fillH + 3, 8, Math.max(0, fillH - 6))
  }
}

function drawGuardrails(ctx, { horizon, base, far, half, h: layoutBottom }, travel) {
  const range = Math.max(1, base - horizon)
  // Offsets and rail height grow with distance from the vanishing point.
  const x = p => far + 5 + (half - far + 16) * p
  const y = (p, lift) => horizon + range * p - (2 + 8 * p) * lift
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    const end = (layoutBottom - horizon + 48) / range
    const treeHeight = Math.min(range * 0.38, half * 0.8, 260)
    const verge = p => x(p) + 10 + p * (12 + treeHeight * 0.36)
    ctx.fillStyle = '#10282b'
    ctx.beginPath()
    ctx.moveTo(far, horizon)
    ctx.lineTo(verge(0), horizon)
    ctx.lineTo(verge(end), y(end, 0))
    ctx.lineTo(far + (half - far) * end, y(end, 0))
    ctx.fill()
    // Keep each tree's size and shade stable as it passes the camera.
    const density = 15
    const phase = travel * density + (side < 0 ? 4.4 : 0)
    const first = roadside.length - Math.floor(phase) % roadside.length
    for (let j = 0; j < density * Math.sqrt(end); j++) {
      const p = ((j + phase % 1) / density) ** 2
      if (p > end) break
      const tree = roadside[(first + j) % roadside.length]
      if (!tree) continue
      const [scale, setback] = tree
      const sprite = setback > 0.1 ? shadedPine : pine
      const h = Math.round((12 + treeHeight * p) * scale)
      const w = Math.round(h * pine.width / pine.height)
      const left = x(p) + 3 + p * (6 + treeHeight * setback)
      ctx.globalAlpha = Math.min(1, p * 5)
      ctx.drawImage(sprite, Math.round(left), Math.round(y(p, 0)) - h, w, h)
    }
    ctx.globalAlpha = 1
    const beam = (a, b, ink) => {
      ctx.fillStyle = ink
      ctx.beginPath()
      ctx.moveTo(x(0), y(0, a))
      ctx.lineTo(x(end), y(end, a))
      ctx.lineTo(x(end), y(end, b))
      ctx.lineTo(x(0), y(0, b))
      ctx.closePath()
      ctx.fill()
    }
    const offset = (travel * 12) % 1
    for (let j = 0; j < Math.ceil(12 * Math.sqrt(end)); j++) {
      const p = ((j + offset) / 12) ** 2
      if (p > end) break
      const size = 2 + 8 * p
      ctx.fillStyle = '#151d2b'
      ctx.fillRect(x(p) - size / 2, y(p, 4), size, size * 4)
      ctx.fillStyle = '#8396af'
      ctx.fillRect(x(p) - size / 2, y(p, 4), size * 0.6, size * 3.8)
    }
    beam(4, 1.4, '#09111f')
    beam(3.8, 1.8, '#657695')
    beam(3.8, 3.4, '#e1ecff')
    beam(3, 2.6, '#394b68')
    beam(2.4, 2, '#a3b6d2')
    for (let j = 0; j < Math.ceil(12 * Math.sqrt(end)); j++) {
      const p = ((j + offset) / 12) ** 2
      if (p > end) break
      const size = 2 + 8 * p
      ctx.fillStyle = '#322333'
      ctx.fillRect(x(p) - size * 0.65, y(p, 4.5), size * 1.3, size * 1.5)
      ctx.fillStyle = '#ff932e'
      ctx.fillRect(x(p) - size / 2, y(p, 4.35), size, size)
      ctx.fillStyle = '#ffe694'
      ctx.fillRect(x(p) - size / 2, y(p, 4.35), size, size * 0.4)
    }
    ctx.restore()
  }
}

function drawPedal(ctx, cx, top, width, height, amount, lane, color, bright, goal) {
  ctx.save()
  ctx.translate(Math.round(cx), Math.round(top))
  const bar = (x, y, w, h, ink) => {
    ctx.fillStyle = ink
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
  const panel = (w, y, h, cut, ink) => {
    bar(-w / 2 + cut, y, w - cut * 2, h, ink)
    const step = Math.round(cut / 2)
    bar(-w / 2 + step, y + step, w - step * 2, h - step * 2, ink)
    bar(-w / 2, y + cut, w, h - cut * 2, ink)
  }
  panel(width, 0, height, 6, '#050914')
  panel(width - 4, 2, height - 4, 5, goal ? '#ffe566' : amount ? color : '#465778')
  panel(width - 8, 4, height - 8, 4, '#10192c')
  bar(-width / 2 + 9, height - 19, width - 18, 2, '#2b3854')

  const room = height - 27
  const unit = Math.min(room / 16, width / 30)
  const w = (lane ? 10 : 16) * unit
  const h = (lane ? 13 : 11) * unit
  const y = 5 + (room - h) / 2 - unit
  const shade = lane ? '#15559e' : '#a52138'
  const travel = unit * 2
  panel(w, y + travel, h, unit * 2, shade)
  const faceY = y + amount * travel
  panel(w, faceY, h, unit * 2, color)
  bar(-w / 2 + unit * 2, faceY, w - unit * 4, unit, bright)
  bar(-w / 2, faceY + unit * 2, unit, h - unit * 4, bright)
  const rows = lane ? 4 : 3
  for (let i = 0; i < rows; i++) {
    const row = faceY + (h - (rows * 2.5 - 0.5) * unit) / 2 + i * unit * 2.5
    bar(-w / 2 + unit * 2, row + unit, w - unit * 4, unit * 1.1, bright)
    bar(-w / 2 + unit * 2, row, w - unit * 4, unit * 1.4, '#11192b')
  }
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 17) - 5
    for (let i = 0; i < 8; i++) {
      bar(x, 5 + (7 - i) * room / 8, 10, Math.max(2, room / 8 - 2),
        amount * 8 > i ? bright : '#303f5b')
    }
  }
  ctx.restore()
}
