import './style.css'
import { soundtrack } from './soundtrack.js'
import { rules, version } from './balance.js'
import { exercise, deviation } from './exercise.js'
import { award, multiplier as boost, normalize } from './scoring.js'
import { dailyClock, localRecords, submissions } from './records.js'
import { clamp, dailyLevels, target } from './challenge.js'
import { render } from './stage.js'
import { bindControls } from './controls.js'
import { loadLaunchAdmin } from './launch-admin.js'
import { DiscordSDK } from '@discord/embedded-app-sdk'
document.documentElement.classList.toggle(
  'discord-embedded',
  new URLSearchParams(location.search).has('frame_id') ||
    location.hostname.endsWith('.discordsays.com'),
)
const music = soundtrack()
let postAccess,
  adminAccess,
  sdk,
  session,
  discordConnection = 'connecting',
  prefix = 'demo-',
  profile = 'Local practice'
async function post(path, data) {
  const payload = JSON.stringify(data)
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: path === '/score' && payload.length < 60000,
    signal: AbortSignal.timeout(18000),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok)
    throw Object.assign(Error('Discord'), {
      status: r.status,
      error: body.error,
    })
  return body
}
async function connect() {
  const { id, autoResults, utc } = await (await fetch('/config')).json()
  clock.sync(utc)
  if (!id || !new URLSearchParams(location.search).has('frame_id')) {
    discordConnection = 'outside'

    return
  }
  sdk = new DiscordSDK(id)
  await sdk.ready()
  const { code } = await sdk.commands.authorize({
    client_id: id,
    response_type: 'code',
    state: '',
    prompt: 'none',
    scope: ['identify'],
  })
  const data = await post('/login', { code })
  const auth = await sdk.commands.authenticate({
    access_token: data.access_token,
  })
  if (!auth) throw Error()
  adminAccess = data.access_token
  discordConnection = 'connected'
  if (autoResults && sdk.guildId && sdk.instanceId) {
    postAccess = data.access_token
  }
  session = data.key
  profile = auth.user.username
  prefix = auth.user.id + '-'
  records.record(prefix, data.day || today(), data.dailyBest || 0)
}
const $ = (id) => document.getElementById(id),
  c = $('road'),
  dlg = $('modal'),
  now = () => performance.now() / 1000
function load(k, d) {
  try {
    return JSON.parse(localStorage.getItem('pd2' + k)) ?? d
  } catch {
    return d
  }
}
function save(k, v) {
  try {
    localStorage.setItem('pd2' + k, JSON.stringify(v))
  } catch {}
}
let map = load('map', null),
  cal = null,
  sound = true,
  audio,
  mode = 'idle',
  connected = false,
  source = '',
  held = 0,
  armed = false
let day,
  nextLevel,
  engine,
  trace,
  lives,
  history,
  points,
  combo,
  maxCombo,
  total,
  count,
  judges,
  stats,
  task,
  phase,
  elapsed,
  lastFrame,
  feedback,
  roadTravel = 0
const values = [0, 0],
  usedInputs = new Set(),
  standardPads = new Set()
const tactile = navigator.maxTouchPoints > 0
const { touch, displayPressure, clearControls } = bindControls(
  c,
  () => dlg.open,
)

const clock = dailyClock(),
  today = clock.today
const records = localRecords(load, save)
const infiniteBest = () => records.best(prefix, day)
const multiplier = () => boost(combo)
const queue = submissions(
  (body) => post('/score', body),
  (date, best) => {
    records.record(prefix, date, best)
    if (date === day) {
      update()
      if ($('sync'))
        $('sync').textContent = 'Daily best · ' + infiniteBest() + ' pts'
    }
  },
)
setInterval(queue.retry, 30000)
addEventListener('online', queue.retry)
const controlScores = () =>
  stats.map(([sum, n]) => (n ? Math.round(sum / n) : null))
const formatScore = (n) => (n === null ? '—' : n + '%')
const icons = {
  Pedales: '🏎️ Pedals',
  Mando: '🎮 Controller',
  Táctil: '📱 Touch',
}

function enter(name) {
  phase = name
  elapsed = 0
}
function spawn() {
  task = nextLevel()
  $('level').textContent = 'LEVEL ' + task.level
  engine = exercise(task, values)
  enter('aim')
}
function reset() {
  day = today()
  roadTravel = 0
  nextLevel = dailyLevels(day)
  trace = []
  $('daily').textContent = 'DAILY ' + day.slice(8) + '/' + day.slice(5, 7)
  usedInputs.clear()
  lives = rules.lives
  history = []
  stats = [
    [0, 0],
    [0, 0],
  ]
  points = combo = maxCombo = count = total = 0
  judges = Object.fromEntries(rules.grades.map(([grade]) => [grade, 0]))
  spawn()
  update()
}
function judge(score) {
  const result = award(score, combo)
  const { grade, miss } = result
  trace.push(Math.round(score * 10))
  count++
  judges[grade]++
  total += score
  points += result.points
  combo = result.combo
  maxCombo = Math.max(combo, maxCombo)
  history.push(miss ? 2 : task.lane)
  if (history.length > 44) history.shift()
  for (let l = 0; l < 2; l++)
    if (l === task.lane || task.kind === 'SWITCH') {
      stats[l][0] += score
      stats[l][1]++
    }
  if (miss) lives--
  feedback = miss ? 'CRASH' : grade + ' ' + score.toFixed(1) + '%'
  tick(!miss)
  update()
  enter('feedback')
  if (!lives) {
    mode = 'idle'
    music(audio, false, true)
    armed = false
    held = 0
    startLabel('play')
    results(points > infiniteBest())
  }
}
function play(dt) {
  if (phase === 'ready' || phase === 'feedback') {
    elapsed += dt
    if (phase === 'ready' && elapsed >= rules.ready) {
      engine = exercise(task, values)
      enter('aim')
    } else if (phase === 'feedback') {
      const delay = feedback === 'CRASH' ? rules.feedback
        : task.kind === 'HIT' ? rules.hitFeedback : rules.specialFeedback
      if (elapsed >= delay) spawn()
    }
    return
  }
  const before = phase
  engine.advance(dt, values)
  phase = engine.phase
  elapsed = engine.elapsed
  if (engine.score !== null) judge(engine.score)
  else if (before !== phase) tick(true)
}
function pads() {
  standardPads.clear()

  let a = {}
  let devices = []
  try {
    devices = navigator.getGamepads?.() || []
  } catch {}
  for (let p of devices)
    if (p?.connected) {
      let id = p.id + '#' + p.index
      if (p.mapping === 'standard') standardPads.add(id)
      for (let [i, v] of p.axes.entries()) a[id + '|E' + i] = v
      for (let [i, v] of p.buttons.entries()) a[id + '|B' + i] = v.value
    }
  return a
}
function update() {
  $('score').textContent = String(points).padStart(6, '0')
  $('combo').textContent = '×' + combo
  $('acc').textContent = count ? (total / count).toFixed(1) + '%' : '—'
  const record = infiniteBest()
  $('best').textContent = record
  $('who').textContent = profile
  if ($('lives')) {
    const prev = Number($('lives').dataset.n ?? lives)
    $('lives').innerHTML = [0, 1, 2]
      .map((i) => `<i class="${i < lives ? 'on' : 'off'}">♥</i>`)
      .join('')
    $('lives').dataset.n = lives
    if (lives < prev) {
      const panel = $('lives').closest('.score')
      panel.classList.remove('hurt')
      void panel.offsetWidth
      panel.classList.add('hurt')
    }
  }
  if ($('mult')) $('mult').textContent = '×' + multiplier()
}
function tick(high) {
  if (!audio || !sound) return
  let o = audio.createOscillator(),
    g = audio.createGain(),
    s = audio.currentTime
  o.frequency.value = high ? 1350 : 860
  g.gain.setValueAtTime(0.08, s)
  g.gain.exponentialRampToValueAtTime(0.0001, s + 0.065)
  o.connect(g).connect(audio.destination)
  o.start()
  o.stop(s + 0.07)
}
function begin() {
  if (!connected && !tactile) return
  armed = false
  held = 0
  if (dlg.open) dlg.close()
  cal = null
  reset()
  enter('ready')
  resume()
}
function compactMenu() {
  return innerWidth <= 900 || innerHeight <= 720
}
function soundLabel() {
  $('sound').textContent = compactMenu()
    ? '♪'
    : '♪ ' + (sound ? 'ON' : 'OFF')
  $('sound').style.opacity = sound ? '1' : '0.45'
}
function startLabel(kind) {
  const compact = compactMenu()
  $('start').textContent =
    kind === 'pause'
      ? compact
        ? 'PAUSE'
        : 'PAUSE Ⅱ'
      : kind === 'resume'
        ? compact
          ? 'RESUME'
          : 'RESUME ▸'
        : compact
          ? 'PLAY'
          : 'PLAY ▸'
}
function resume() {
  try {
    audio ??= new AudioContext()
    audio.resume()
    music(audio, sound)
  } catch {}
  mode = 'run'
  lastFrame = now()
  startLabel('pause')
}
function pause() {
  if (mode !== 'run') return
  mode = 'pause'
  music(audio, false)
  clearControls()
  startLabel('resume')
}
function go() {
  if (mode === 'run') pause()
  else if (mode === 'pause') resume()
  else begin()
}
$('start').onclick = go
addEventListener('resize', () => {
  startLabel(mode === 'run' ? 'pause' : mode === 'pause' ? 'resume' : 'play')
  soundLabel()
})
$('wide').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.()
$('sound').onclick = () => {
  sound = !sound
  music(audio, sound && mode === 'run')
  soundLabel()
}
window.onblur = () => {
  pause()
  clearControls()
}
document.onvisibilitychange = () => {
  if (document.hidden) window.onblur()
}
$('help').onclick = () => {
  pause()
  show(`<small class="hot">DAILY CHALLENGE · UTC</small><h2>PEDAL RUSH</h2>
 <div id="launch-admin"></div>
 <p>Fill the road up to the white line before the timer empties. Stay in the highlighted band.</p>
 <p>Use calibrated pedals, LT / RT triggers, or swipe up from either pedal. Swipe down to reduce pressure. Lift your finger to return to 0%.</p>
 <p><b>HIT</b> · Reach the pressure quickly without overshooting.<br><b>HOLD</b> · Stay steady for 1.5–4 seconds.<br><b>TRAIL</b> · Follow the brake down to zero.<br><b>BUILD</b> · Start at zero and follow the throttle up.<br><b>SWITCH</b> · Brake, trail to zero, then build throttle without overlap.</p>
 <p>Start with both pedals released. Follow the moving line. You have 0.3 s to correct mistakes. Release both pedals when prompted.</p>
 <p>Perfect 98% +100 · Great 95% +75 · Good 90% +50 · OK 80% +25. Every 5 successes adds one multiplier up to ×5. A miss resets your combo and costs one life. Three misses end the run.</p>
 <p>Retry the same UTC challenge all day. Launch from /pedalrush to share new daily records automatically on exit.</p>
 <p>Daily best · ${infiniteBest()} pts</p><button class="full primary" id="close">Got it</button>`)
  $('close').onclick = () => dlg.close()
  loadLaunchAdmin({ adminAccess, discordConnection })
}
function rememberRun() {
  if (!usedInputs.size && !connected && tactile) usedInputs.add('Táctil')
  if (!usedInputs.size && connected)
    usedInputs.add(
      standardPads.has(source.split(',')[0].split('|')[0])
        ? 'Mando'
        : 'Pedales',
    )
  if (!usedInputs.size || (!session && !adminAccess)) return
  const [brake, gas] = controlScores()
  const report = {
    version,
    mode: 'Control',
    day,
    count,
    score: points,
    combo: maxCombo,
    accuracy: Number((total / count).toFixed(1)),
    brake,
    gas,
    inputs: [...usedInputs],
    marks: [...history],
    trace,
  }
  queue.save({
    key: session,
    access: adminAccess,
    instance: postAccess && points > infiniteBest() ? sdk.instanceId : null,
    report,
  })
}
function results(record) {
  rememberRun()
  const input = [...usedInputs].map((i) => icons[i]).join(' + ') || 'No input'
  const accuracy = $('acc').textContent,
    marks = history
  const caption =
    'Level ' + count + ' · 3 crashes' + (count > 44 ? ' · last 44 targets' : '')
  const [brake, gas] = controlScores()
  const detail =
    'Brake ' +
    formatScore(brake) +
    ' · Throttle ' +
    formatScore(gas) +
    ' · ' +
    judges.PERFECT +
    ' Perfect · ' +
    judges.GREAT +
    ' Great · ' +
    judges.GOOD +
    ' Good · ' +
    judges.OK +
    ' OK'
  show(`<small class="hot">${record ? 'New record' : 'Results'}</small>
 <h2>${points} PTS</h2>
 <p style="margin:10px 0">Accuracy ${accuracy} · Best combo ×${maxCombo}</p>
 <div id="timing" style="font-size:13px;margin:6px 0 10px">${detail}</div>
 <div class="hot" id="inputResult">Input · ${input}</div>

 <p>${caption}</p><div style="display:grid;grid-template-columns:repeat(11,1fr);gap:4px">${marks.map((r) => '<div style="height:16px;border-radius:3px;background:' + ['#ff4135', '#42aeff', '#414754'][r] + '"></div>').join('')}</div>
 <p>🟥 Brake · 🟦 Throttle · ◼ Crash</p>
 <p id="sync" style="font-size:13px;margin:12px 0 0"></p>
 <div class="row"><button class="full primary" id="again">Play again</button><button class="full" id="end">Back</button></div>`)

  records.record(prefix, day, points)
  update()
  $('sync').textContent = 'Daily best · ' + infiniteBest() + ' pts'
  $('again').onclick = begin
  $('end').onclick = () => dlg.close()
}
function show(html) {
  clearControls()
  dlg.innerHTML = html
  if (!dlg.open) dlg.showModal()
}
dlg.onclose = () => {
  cal = null
  if (mode === 'idle') reset()
}
$('setup').onclick = () => {
  pause()
  show(
    '<small class="hot">Settings</small><h2>PEDALS</h2><p>Connect your sim pedals before opening the game. Press a wheel button and move the pedals. Release both and keep the wheel still.</p><div id="live"></div><button id="cal" class="primary full">CALIBRATE</button><button class="full" id="clear">Clear calibration</button><button class="full" id="close">Close</button>',
  )
  $('clear').onclick = () => {
    map = null
    save('map', null)
    dlg.close()
  }
  $('close').onclick = () => dlg.close()
  $('cal').onclick = () => {
    cal = { i: 0, rest: pads(), data: [], max: 0 }
    step()
  }
}
function step() {
  show(
    '<small class="hot">Calibration 0' +
      (cal.i + 1) +
      ' / 02</small><h2>' +
      (cal.i ? 'THROTTLE' : 'BRAKE') +
      '</h2><p>Fully press this pedal, then release it. Keep the wheel still.</p><div id="info">Waiting for input…</div><div class="bar hot"><div id="travel"></div></div><button id="next" disabled class="full primary">' +
      (cal.i ? 'SAVE' : 'NEXT') +
      '</button><button class="full" id="abort">Cancel</button>',
  )
  $('abort').onclick = () => dlg.close()
  $('next').onclick = () => {
    cal.data.push(cal.pick)
    if (cal.i === 0) {
      cal.i++
      cal.max = 0
      cal.pick = null
      step()
    } else {
      map = cal.data
      save('map', map)
      dlg.close()
      if (mode === 'idle') reset()
    }
  }
}
function inputs() {
  let a = pads(),
    ks = Object.keys(a)
  if ($('live') && dlg.open) {
    $('live').textContent = ks.length
      ? [...new Set(ks.map((k) => k.split('|')[0]))].join('\n') +
        '\n' +
        ks
          .filter((k) => k.includes('|E'))
          .map((k) => k.split('|')[1] + ' ' + a[k].toFixed(2))
          .join('  ')
      : 'No signal. On Windows, check joy.cpl and open in Chrome or Edge.'
    $('cal').disabled = !ks.length
  }
  if (cal && dlg.open) {
    for (let k of ks) {
      let r = cal.rest[k],
        d = a[k] - r
      if (Math.abs(d) > cal.max) {
        cal.max = Math.abs(d)
        cal.pick = { k, r, d }
      }
    }
    if (cal.max > 0.18) {
      let { k, r, d } = cal.pick,
        frac = Math.abs((a[k] - r) / d),
        same = cal.i && k === cal.data[0].k && d * cal.data[0].d > 0
      $('travel').style.width = 100 * clamp(frac) + '%'
      $('info').textContent = same
        ? 'Same pedal. Cancel and try again.'
        : k.split('|')[1] +
          ' · ' +
          (frac < 0.09 ? 'Ready' : 'Release the pedal')
      $('next').disabled = same || !(frac < 0.09)
    }
  }
  const id = [...standardPads].find((id) => id + '|B6' in a && id + '|B7' in a)
  const calibrated = map?.every((m) => m.k in a)
  const binding = calibrated
    ? map
    : id
      ? [6, 7].map((i) => ({ k: id + '|B' + i, r: 0, d: 1 }))
      : null
  const next = binding ? binding.map((m) => m.k).join(',') : ''
  if (source && source !== next && mode === 'run') pause()
  source = next
  connected = !!binding
  const name =
    binding && standardPads.has(binding[0].k.split('|')[0])
      ? 'Mando'
      : 'Pedales'
  const status = connected
    ? '● ' + (name === 'Mando' ? 'Controller' : 'Pedals') + ' · connected'
    : tactile
      ? '● Touch controls'
      : ks.length
        ? '● Calibration needed'
        : '● Disconnected'
  if ($('status').textContent !== status) {
    $('status').textContent = status
    $('status').dataset.tone =
      connected || tactile ? 'ok' : ks.length ? 'warn' : 'bad'
    $('device').textContent = connected
      ? calibrated
        ? 'Calibration active'
        : 'LT: brake · RT: throttle'
      : tactile
        ? 'Swipe up from a pedal. Lift to release.'
        : ks.length
          ? 'Calibrate both pedals to start.'
          : 'Connect pedals or press a controller button.'
  }
  $('start').disabled = !!$('boot') || (!connected && !tactile)
  if ($('again')) $('again').disabled = $('start').disabled
  for (let l = 0; l < 2; l++) {
    const m = binding?.[l],
      analog = m ? normalize((a[m.k] - m.r) / m.d) : 0
    let finger = 0
    for (const p of touch.values()) if (p.lane === l) finger = p.value
    values[l] = Math.max(analog, finger)
    if (mode === 'run' && phase !== 'ready' && phase !== 'feedback') {
      if (analog > 0) usedInputs.add(name)
      if (finger >= 0.005) usedInputs.add('Táctil')
    }
  }
}
function draw() {
  const [lane, value] = target(task, phase, elapsed)
  render(c, {
    mode,
    task,
    phase,
    elapsed,
    feedback,
    lane,
    value,
    inside: deviation(task, phase, elapsed, values).inside,
    out: engine.out,
    lastAccuracy: trace.at(-1) / 10,
    values: values.map(displayPressure),
    lives,
    roadTravel,
  })
}
function frame() {
  const instant = now(),
    dt = instant - lastFrame
  lastFrame = instant
  if (mode === 'idle' && !dlg.open && day !== today()) reset()
  inputs()
  if (mode === 'run') {
    if (dt > 0.5) pause()
    else {
      roadTravel += Math.max(0, dt) * (0.32 + Math.min(combo, 20) * 0.004)
      play(Math.max(0, dt))
    }
  }
  if (values[1] < 0.1) armed = true
  if (
    armed &&
    !touch.size &&
    mode === 'idle' &&
    !dlg.open &&
    connected &&
    values[1] > 0.8
  ) {
    held ||= instant
    if (instant - held >= 1) begin()
  } else held = 0
  $('hold').firstElementChild.style.width = held
    ? Math.min(100, (instant - held) * 100) + '%'
    : '0'
  draw()
  requestAnimationFrame(frame)
}
document.fonts?.load('12px "Press Start 2P"')
startLabel('play')
soundLabel()
reset()
draw()
$('start').disabled = true
$('setup').disabled = true
addEventListener('pagehide', queue.flush)
addEventListener('beforeunload', queue.flush)
addEventListener('pageshow', queue.retry)
const boot = $('boot'),
  bootText = $('bootText'),
  bootBar = $('bootBar')
let padsReady = false,
  linked = false
function bootNote(text, width) {
  if (bootText) bootText.textContent = text
  if (bootBar) bootBar.style.width = width + '%'
}
function finishBoot() {
  if (!padsReady || !linked) return
  boot?.remove()
  $('setup').disabled = false
  reset()
  lastFrame = now()
  frame()
}
function scanPads() {
  inputs()
  const seen = Object.keys(pads()).length
  bootNote(
    connected
      ? 'Pedals ready'
      : seen
        ? 'Pedals detected'
        : 'Reading pedal setup…',
    connected ? 100 : seen ? 72 : 42,
  )
}
const scanUntil = Date.now() + 1800
const scanTimer = setInterval(() => {
  scanPads()
  if (Date.now() >= scanUntil) {
    clearInterval(scanTimer)
    padsReady = true
    bootNote(connected ? 'Pedals ready' : 'Opening Pedal Rush…', 88)
    finishBoot()
  }
}, 120)
scanPads()
Promise.race([connect(), new Promise((_, reject) => setTimeout(reject, 20000))])
  .catch(() => {
    discordConnection = 'disconnected'
    profile = 'Disconnected · local'
  })
  .finally(() => {
    linked = true
    bootNote(connected ? 'Pedals ready' : 'Checking Discord and pedals…', 92)
    finishBoot()
  })
