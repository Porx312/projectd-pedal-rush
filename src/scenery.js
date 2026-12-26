// Night pass drawn as chunky pixels. Cached until the viewport changes.
const SKY = '#070b14'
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
  const moonX = Math.round(w * 0.82)
  const moonY = Math.round(h * 0.14)
  c.fillStyle = '#f4e7b0'
  for (const [dx, dy, span] of [
    [1, 0, 3],
    [0, 1, 5],
    [0, 2, 5],
    [0, 3, 5],
    [1, 4, 3],
  ])
    c.fillRect(moonX + dx * cell, moonY + dy * cell, span * cell, cell)

  const ridges = [
    [0.46, '#1a2740'],
    [0.52, '#121b2c'],
    [0.58, '#0c121c'],
  ]
  ridges.forEach(([base, col], ridge) => {
    c.fillStyle = col
    for (let x = 0; x < w; x += cell) {
      const n =
        Math.sin(x * 0.017 + ridge) * 0.045 +
        Math.sin(x * 0.041 + ridge * 2) * 0.02
      const top = Math.round((base - n) * h)
      c.fillRect(x, top, cell, h - top)
    }
  })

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
