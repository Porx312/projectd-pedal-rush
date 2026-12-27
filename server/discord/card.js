import { createCanvas, GlobalFonts, loadImage, Path2D } from '@napi-rs/canvas'
import { readFileSync } from 'node:fs'
import { paintScenery, coupe } from '../../src/graphics/scenery.js'
import { devices } from '../../src/graphics/input-icons.js'

const font = readFileSync(new URL('../../public/fonts/PressStart2P-Regular.ttf', import.meta.url))
GlobalFonts.register(font, 'Rush')

export async function renderCard(report, avatarUrl, username = '') {
  const c = createCanvas(960, 512)
  const ctx = c.getContext('2d')
  const gold = '#ffe566', ink = '#0a1020', white = '#f6f7ff'
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  function label(text, x, y, size, color = white, align = 'left') {
    ctx.textAlign = align
    ctx.fillStyle = color
    ctx.font = size + 'px Rush'
    ctx.fillText(text, x, y)
  }
  paintScenery(ctx, 960, 512)
  const shade = ctx.createLinearGradient(380, 0, 900, 0)
  shade.addColorStop(0, ink)
  shade.addColorStop(1, '#0a102000')
  rect(0, 0, 960, 512, shade)
  rect(0, 0, 960, 56, gold)
  label('PEDAL RUSH', 28, 40, 26, ink)
  label('DAILY BEST   ' + report.day, 934, 37, 18, ink, 'right')
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 4; j++)
      if ((i + j) % 2) rect(325 + i * 14, j * 14, 14, 14, ink)

  let avatar
  if (avatarUrl) {
    try {
      const res = await fetch(avatarUrl, { signal: AbortSignal.timeout(1600), redirect: 'error' })
      if (res.ok) avatar = await loadImage(Buffer.from(await res.arrayBuffer()))
    } catch { /* The car also serves as a default driver badge. */ }
  }
  rect(28, 82, 138, 138, gold)
  rect(33, 87, 128, 128, '#243653')
  if (avatar) {
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(avatar, 33, 87, 128, 128)
  } else {
    ctx.save()
    ctx.translate(97, 0)
    coupe(ctx, 150, 124)
    ctx.restore()
  }
  const pts = report.score.toLocaleString('en-US') + ' PTS'
  // Discord's author line retains the full name, including unsupported glyphs.
  const name = /^[\x20-\x7eÀ-ÿ]+$/.test(username) ? username : 'PEDAL RUSH'
  label(name, 198, 103, Math.min(22, Math.floor(500 / name.length)), white)
  label(pts, 198, 168, Math.min(48, Math.floor(700 / pts.length)), gold)
  let x = 198
  for (const key of new Set(report.inputs)) {
    const icon = devices[key]
    ctx.save()
    ctx.translate(x, 187)
    ctx.scale(1.4, 1.4)
    ctx.fillStyle = icon.color
    ctx.fill(new Path2D(icon.path), 'evenodd')
    ctx.restore()
    label(icon.name.toUpperCase(), x + 44, 214, 18)
    x += 78 + 18 * icon.name.length
  }
  const pct = n => n == null ? '—' : n + '%'
  const stats = [
    ['ACCURACY', pct(report.accuracy), white],
    ['COMBO', '×' + report.combo, gold],
    ['REACTION', report.reactionMs ? report.reactionMs + ' ms' : '—', '#99ebff'],
    ['BRAKE', pct(report.brake), '#ff806d'],
    ['THROTTLE', pct(report.gas), '#80ccff'],
  ]
  stats.forEach(([name, value, color], i) => {
    const left = 28 + i * 182
    rect(left, 250, 176, 106, '#141f35')
    rect(left, 250, 176, 5, color)
    label(name, left + 88, 290, 16, '#c6d1e5', 'center')
    label(value, left + 88, 334, Math.min(28, Math.floor(156 / value.length)), color, 'center')
  })
  rect(0, 376, 960, 136, ink)
  label('LEVEL ' + report.count, 28, 414, 20)
  label('BRAKE', 451, 414, 16, '#ff806d')
  label('THROTTLE', 566, 414, 16, '#80ccff')
  label('MISS', 730, 414, 16, '#a2afc6')
  const columns = Math.min(22, Math.max(report.marks.length, 11))
  const step = Math.floor(908 / columns)
  report.marks.forEach((mark, i) => {
    rect(28 + i % columns * step, 436 + Math.floor(i / columns) * 32,
      step - 5, 26, ['#ff5949', '#42aeff', '#66748d'][mark])
  })
  return c.encode('png')
}
