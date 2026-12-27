// Night pass drawn as chunky pixels. Cached until the viewport changes.
const SKY = '#070b14'

// Draw once at native pixel resolution. The road scales it with depth.
export function roadsidePine(shaded = false) {
  const sprite = document.createElement('canvas')
  sprite.width = 15
  sprite.height = 32
  const c = sprite.getContext('2d')
  c.fillStyle = '#211829'
  c.fillRect(6, 21, 3, 11)
  c.fillStyle = shaded ? '#44323a' : '#855343'
  c.fillRect(6, 25, 1, 7)
  for (let tier = 4; tier >= 0; tier--) {
    const radius = 3 + tier
    for (let r = 0; r <= radius; r++) {
      const y = tier * 3 + r * 2
      c.fillStyle = '#061922'
      c.fillRect(7 - r, y, 2 * r + 1, 2)
      if (r === radius) continue
      c.fillStyle = shaded ? '#103236' : tier < 2 ? '#186058' : '#12423f'
      c.fillRect(7 - r, y, r + 1 + Math.floor(r / 2), 2)
      c.fillStyle = shaded ? '#1b4949' : tier < 2 ? '#39816d' : '#226055'
      c.fillRect(7 - r, y, 1 + (r % 2), 2)
    }
  }
  return sprite
}

const AE86 = [
  '..............KKKKKKKKKKKK..............',
  '............KKWWWWWWWWWWWWKK............',
  '..........KKWWWWWWWWWWWWWWWWKK..........',
  '.........KWWKKKKKKKKKKKKKKKKWWK.........',
  '........KWWKBBBBBBBBBBBBBBBBKWWK........',
  '........KWWKBBbbbbbbbbbbbbBBKWWK........',
  '.......KWWWKKKKKKKKKKKKKKKKKKWWWK.......',
  '......KWWWWWWWWWWWWWWWWWWWWWWWWWWK......',
  '.....KWWWWWWWWWWWWWWWWWWWWWWWWWWWWK.....',
  '....KKWWWWWWWWWWWWWWWWWWWWWWWWWWWWKK....',
  '...KWWKRRRRKWWWWWWWWWWWWWWWWKRRRRKWWK...',
  '...KWWKRRrRKWWWWWWWWWWWWWWWWKRrRRKWWK...',
  '...KWWKRRRRKWWWWKPPPPKWWWWWWKRRRRKWWK...',
  '...KWWWWWWWWWWWWKPppPKWWWWWWWWWWWWWWK...',
  '...KKWWWWWWWWWWWWKPPKWWWWWWWWWWWWWWKK...',
  '....KWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWK....',
  '....KKKKKWWWWWWWWWWWWWWWWWWWWWWKKKKK....',
  '......KTTK....................KTTK......',
  '......KTTK....................KTTK......',
  '.......KK......................KK.......',
]
const INK = {
  K: '#0b0d12',
  W: '#f3f0e4',
  B: '#1a3358',
  b: '#2f5688',
  R: '#d62828',
  r: '#ff6a4a',
  P: '#f0e2a0',
  p: '#1d3a28',
  T: '#1a1d24',
}

function px(c, x, y, s, col) {
  c.fillStyle = col
  c.fillRect(x, y, s, s)
}

export function paintScenery(c, w, h) {
  c.imageSmoothingEnabled = false
  c.fillStyle = SKY
  c.fillRect(0, 0, w, h)
  const cell = Math.max(3, Math.round(Math.min(w, h) / 180))
  let seed = 19
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  for (let i = 0; i < 48; i++) {
    const x = Math.floor(rand() * w)
    const y = Math.floor(rand() * h * 0.42)
    px(
      c,
      x,
      y,
      rand() > 0.7 ? cell : Math.max(2, cell - 1),
      rand() > 0.5 ? '#d7deea' : '#8ea0b8',
    )
  }
  // Work on a coarse grid so trees and distant hairpins share the same pixels.
  const unit = Math.max(2, Math.round(Math.min(w, h) / 270))
  const width = Math.ceil(w / unit), height = Math.ceil(h / unit)
  c.save()
  c.scale(unit, unit)
  const rect = (x, y, a, b, ink) => {
    c.fillStyle = ink
    c.fillRect(Math.round(x), Math.round(y), a, b)
  }
  const radius = Math.max(5, Math.round(Math.min(width * 0.047, height * 0.032)))
  for (let i = -radius; i <= radius; i++) {
    const span = Math.round(Math.sqrt(radius ** 2 - i ** 2))
    rect(width * (w < 560 ? 0.883 : 0.76) - span, height * (h < 480 ? 0.29 : w < 560 ? 0.157 : 0.222) + i, span * 2 + 1, 1, '#ffeab5')
  }

  function pine(x, y, size, dark, light) {
    rect(x - size, y - 6 * size, size * 2, size * 6, dark)
    for (let row = 0; row < 17; row++) {
      const r = [0,0,1,1,2,1,2,2,3,2,3,3,4,2,3,4,5][row]
      const top = y + (row - 19) * size
      rect(x - r * size, top, (2 * r + 1) * size, size, dark)
      if (row < 14 && row !== 4 && row !== 8 && row !== 12)
        rect(x - r * size, top, (1 + Math.floor(r / 2)) * size, size, light)
    }
  }

  // Each profile gives the elevation at equally spaced points across the pass.
  const ridges = [
    [[34, 26, 33, 17, 25, 39, 26, 33, 30, 20, 32], '#354673', '#586998'],
    [[30, 37, 43, 35, 44, 49, 41, 39, 46, 34, 27], '#203556', '#304970'],
    [[42, 48, 53, 56, 61, 58, 59, 52, 48, 43, 38], '#102636', '#1d4050'],
  ]
  ridges.forEach(([profile, shade, light], layer) => {
    for (let x = 0; x < width; x++) {
      const u = x / width * (profile.length - 1)
      const i = Math.floor(u)
      const slope = profile[i + 1] - profile[i]
      const y = Math.round((profile[i] + slope * (u - i) +
        Math.sin(u * 7) + Math.sin(u * 16) * 0.5) * height / 100 + rand())
      rect(x, y, 1, height - y, shade)
      if (slope < 0) rect(x, y, 1, Math.round(2 + (1 - u + i) * height * 0.07 + rand() * 3), light)
      if (layer && rand() < 0.38) rect(x, y - Math.floor(rand() * 4), 1, 5, shade)
    }
    if (layer !== 1) return
    // A ribbon of road with amber reflectors on the opposite hillside.
    for (const side of [-1, 1]) {
      for (let j = 0; j < 220; j++) {
        const t = j / 220
        const x = width * (0.5 + side * (0.37 + 0.105 * Math.cos(t * 11)))
        const y = height * (0.402 + t * 0.125 + (side < 0 ? 0.02 : 0))
        rect(x, y, 2, 2, '#647590')
        if (j % 9 === 0) rect(x, y - 1, 1, 1, '#ffcb79')
      }
    }
  })
  for (const [level, size, dark, light] of [
    [0.65, 1, '#102636', '#225056'],
    [0.78, 2, '#0b1c29', '#163b42'],
    [0.96, 3, '#07121d', '#102e35'],
  ]) {
    for (let x = 0; x < width; x += size * (6 + Math.floor(rand() * 5))) {
      const y = Math.round(height * (level - 0.10 * Math.abs(2 * x / width - 1) + rand() * 0.05))
      rect(x - size * 6, y - size * 3, size * 12, height, dark)
      pine(x, y, size, dark, light)
    }
  }
  for (const side of [-1, 1]) {
    const size = w < 560 ? 2 : Math.max(2, Math.round(height / 100))
    for (let i = 0; i < 4; i++) {
      const inset = w < 560 ? size * (3 + i * 6) : i * size * 8
      const x = side < 0 ? inset : width - inset
      pine(x, Math.round(height * ((w < 560 ? 0.535 : 0.73) + i * 0.063)), size, '#071520', '#194249')
    }
  }
  c.restore()
  c.fillStyle = '#05070c'
  c.fillRect(0, Math.round(h * 0.9), w, h)
}

export function coupe(c, y, width) {
  const cols = AE86[0].length
  const rows = AE86.length
  const s = Math.max(2, Math.floor(width / cols))
  const x0 = Math.round(-((cols * s) / 2))
  const y0 = Math.round(y - (rows * s) / 2)
  c.save()
  c.imageSmoothingEnabled = false
  c.fillStyle = '#0008'
  c.fillRect(x0 + s * 4, y0 + rows * s, (cols - 8) * s, s * 2)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const ink = INK[AE86[row][col]]
      if (ink) {
        c.fillStyle = ink
        c.fillRect(x0 + col * s, y0 + row * s, s, s)
      }
    }
  }
  c.restore()
}
