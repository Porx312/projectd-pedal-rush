import './style.css'
import { soundtrack } from './soundtrack.js'
import { runStats, timings } from '../game/telemetry.js'
import { devices, deviceLabel } from '../graphics/input-icons.js'
import { rules, version } from '../game/balance.js'
import { exercise, deviation } from '../game/exercise.js'
import { award, multiplier as boost, normalize } from '../game/scoring.js'
import { dailyClock, localRecords, submissions } from './records.js'
import { clamp, dailyLevels, target } from '../game/challenge.js'
import { render } from './stage.js'
import { paintScenery, coupe } from '../graphics/scenery.js'
import { bindControls } from './controls.js'
import { DiscordSDK } from '@discord/embedded-app-sdk'
document.documentElement.classList.toggle(
  'discord-embedded',
  new URLSearchParams(location.search).has('frame_id') ||
    location.hostname.endsWith('.discordsays.com'),
)
const music = soundtrack()
let postAccess,
  playerAccess,
  sdk,
  session,
  prefix = 'demo-',
  profile = 'Guest'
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
  if (!id || !new URLSearchParams(location.search).has('frame_id')) return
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
  playerAccess = data.access_token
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
  telemetry,
  missCause,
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
  telemetry = runStats()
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
  missCause = telemetry.record(task, engine, miss, values)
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
function audioBlocked() {
  return mode === 'run' && sound && audio?.state !== 'running'
}
function soundLabel() {
  const blocked = audioBlocked()
  $('sound').setAttribute('aria-label', blocked ? 'Enable audio' : sound ? 'Mute' : 'Unmute')
  $('sound').textContent = compactMenu()
    ? blocked ? '♪!' : '♪'
    : '♪ ' + (blocked ? 'ENABLE' : sound ? 'ON' : 'OFF')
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
function enableAudio() {
  if (!sound) return
  try {
    if (!audio || audio.state === 'closed') {
      audio = new AudioContext()
      audio.onstatechange = soundLabel
    }
    if (audio.state !== 'running') audio.resume().catch(soundLabel)
  } catch {
    soundLabel()
  }
}
// A pedal or controller can start a run without a browser activation gesture.
function unlockAudio(event) {
  if (event.target === $('sound') || !sound || audio?.state === 'running') return
  enableAudio()
  if (mode === 'run') music(audio, true)
}
addEventListener('pointerup', unlockAudio)
addEventListener('keydown', unlockAudio)
function resume() {
  mode = 'run'
  enableAudio()
  music(audio, sound)
  soundLabel()
  lastFrame = now()
  startLabel('pause')
}
function pause() {
  if (mode !== 'run') return
  mode = 'pause'
  music(audio, false)
  soundLabel()
  clearControls()
  startLabel('resume')
}
function go() {
  if (mode === 'run') pause()
  else if (mode === 'pause') resume()
  else begin()
}
$('start').onclick = go
function openProjectLink(event) {
  if (!sdk) return
  event.preventDefault()
  const link = event.currentTarget
  const url = new URL(link.getAttribute('href'), 'https://projectd-pedal-rush.vercel.app')
  sdk.commands.openExternalLink({ url: url.href }).catch(() => {
    link.onclick = null
    link.href = url.href
  })
}
$('github').onclick = openProjectLink
$('community').onclick = openProjectLink
addEventListener('resize', () => {
  startLabel(mode === 'run' ? 'pause' : mode === 'pause' ? 'resume' : 'play')
  soundLabel()
})
$('wide').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.()
$('sound').onclick = () => {
  sound = audioBlocked() || !sound
  enableAudio()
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
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  )
const playerId = () => {
  const id = prefix.endsWith('-') ? prefix.slice(0, -1) : ''
  return /^\d{15,22}$/.test(id) ? id : ''
}
let rankingFrom = 'help',
  lastRecord = false
function showHelp() {
  pause()
  show(`<small class="hot">PEDAL RUSH</small>
    <section class="guide" aria-labelledby="guide-title">
      <h2 id="guide-title">HOW TO PLAY</h2>
      <p>Start with both pedals released. Reach the white line in time. Stay in the band and release when prompted.</p>
      <div class="guide-pedals"><b>BRAKE · LT</b><b>THROTTLE · RT</b></div>
      <p>Touch the pedal and swipe up to press, down to ease off. Lift to release.</p>
      <p>Calibrate sim pedals before playing.</p>
      <h3>CHALLENGES</h3>
      <dl>
        <dt>HIT</dt><dd>Hit the line quickly.</dd>
        <dt>HOLD</dt><dd>Keep the pressure steady.</dd>
        <dt>TRAIL</dt><dd>Ease off the brake as the line drops.</dd>
        <dt>BUILD</dt><dd>Add throttle as the line rises.</dd>
        <dt>SWITCH</dt><dd>Brake, ease off completely, then add throttle.</dd>
      </dl>
      <h3>REACTION TIME</h3>
      <p>The timer stops when you first press the correct pedal. For BUILD it starts when the line rises. For SWITCH it measures braking.</p>
      <h3>SCORE &amp; LIVES</h3>
      <p>Accuracy earns points. Every ${rules.comboStep} hits in a row raise your multiplier up to ×${rules.maxMultiplier}. A miss resets your combo and costs one of your ${rules.lives} lives.</p>
    </section>
    <nav class="guide-legal" aria-label="Legal">
      <a href="/privacy#en" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
      <a href="/terms#en" target="_blank" rel="noopener noreferrer">Terms of Use</a>
    </nav>
    <div class="row guide-actions"><button id="rank">Top 10</button><button class="primary" id="close">Got it</button></div>`)
  for (const link of dlg.querySelectorAll('.guide-legal a')) link.onclick = openProjectLink
  $('rank').onclick = () => openRanking('help')
  $('close').onclick = () => dlg.close()
}
$('help').onclick = showHelp
function rankRow(row, you) {
  const rank = Number(row.rank)
  const name = escapeHtml(row.name)
  const initial = escapeHtml(Array.from(row.name.trim())[0] || '?')
  const avatar = /^\d{15,22}$/.test(row.id) && /^(a_)?[a-f0-9]{32}$/.test(row.avatar)
    ? `<img src="/driver-avatar/${row.id}/${row.avatar}.png" alt="">` : ''
  const icons = row.input.split(' + ').map(name => deviceLabel(name, true)).join('')
  const stats = [
    row.level != null && 'Level ' + Number(row.level),
    row.accuracy != null && Number(row.accuracy) + '% accuracy',
  ].filter(Boolean).join(' · ')
  return `<li data-rank="${rank}" class="${you ? 'you' : ''}">
    ${rank === 1 ? '<canvas class="summit" width="960" height="216" aria-hidden="true"></canvas>' : ''}
    <b class="position">${String(rank).padStart(2, '0')}</b>
    <span class="portrait" aria-hidden="true">${initial}${avatar}</span>
    <div class="driver">
      <div class="driver-name"><bdi title="${name}">${name}</bdi>${icons}${you ? '<em>YOU</em>' : ''}</div>
      <span>${stats}</span>
    </div>
    <strong>${Number(row.score).toLocaleString('en-US')} <span>PTS</span></strong>
  </li>`
}
function paintRanking(data) {
  const note = $('rankNote'),
    board = $('board')
  if (!note || !board) return
  const dayLabel = (data.day || day || '').slice(8) + '/' + (data.day || day || '').slice(5, 7)
  if (data.day) $('rankDate').textContent = dayLabel + ' · UTC'
  if (!data.shared) {
    board.innerHTML = ''
    note.textContent =
      'Daily best · ' +
      infiniteBest() +
      ' pts. The shared leaderboard is offline.'
    return
  }
  const me = playerId()
  board.innerHTML =
    data.top.map((row) => rankRow(row, row.id === me)).join('') +
    (data.you ? rankRow(data.you, true) : '')
  for (const img of board.querySelectorAll('img'))
    img.onerror = () => img.remove()
  const scene = board.querySelector('.summit')
  if (scene) {
    const ctx = scene.getContext('2d')
    paintScenery(ctx, scene.width, scene.height)
    ctx.translate(828, 0)
    coupe(ctx, 162, 166)
  }
  note.textContent = data.top.length ? '' : 'No scores yet. Be the first to score today!'
}
async function loadRanking() {
  const id = playerId()
  const read = () => post('/ranking', id ? { id } : {})
  let data = await read()
  const mine =
    data.top?.find((row) => row.id === id) ||
    (data.you?.id === id ? data.you : null)
  if (id && data.shared && infiniteBest() > (mine?.score || 0)) {
    await new Promise((resolve) => setTimeout(resolve, 800))
    data = await read()
  }
  return data
}
async function openRanking(from) {
  rankingFrom = from
  show(
    `<div class="rank-heading"><h2>TOP 10</h2><span id="rankDate">DAILY · UTC</span></div>
    <p id="rankNote" role="status">Loading…</p>
    <ol class="board" id="board"></ol>
    <div class="rank-footer"><div>${Object.values(devices).map(d => deviceLabel(d.name)).join('')}</div>
    <button id="rankBack">Back</button></div>`,
  )
  $('rankBack').onclick = () =>
    rankingFrom === 'results' ? paintResults() : showHelp()
  try {
    paintRanking(await loadRanking())
  } catch (error) {
    if (!$('rankNote')) return
    const temporary = ['storage_timeout', 'storage_connection', 'storage_limit'].includes(error.error)
    $('rankNote').textContent = 'Daily best · ' + infiniteBest() + ' pts. ' +
      (temporary ? 'The leaderboard is busy. Try again shortly.' : 'The leaderboard is offline.')
    const retry = document.createElement('button')
    retry.className = 'full'
    retry.textContent = 'Retry'
    retry.onclick = () => openRanking(from)
    $('rankNote').after(retry)
  }
}
function rememberRun() {
  if (!usedInputs.size && !connected && tactile) usedInputs.add('Táctil')
  if (!usedInputs.size && connected)
    usedInputs.add(
      standardPads.has(source.split(',')[0].split('|')[0])
        ? 'Mando'
        : 'Pedales',
    )
  if (!usedInputs.size || (!session && !playerAccess)) return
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
    reactionMs: timings(telemetry.pedals.flat()).reaction,
    inputs: [...usedInputs],
    marks: [...history],
    trace,
  }
  queue.save({
    key: session,
    access: playerAccess,
    instance: postAccess && points > infiniteBest() ? sdk.instanceId : null,
    report,
  })
}
function results(record) {
  rememberRun()
  lastRecord = record
  records.record(prefix, day, points)
  update()
  paintResults()
}
function paintResults() {
  const record = lastRecord
  const input = [...usedInputs].map(i => deviceLabel(devices[i].name)).join(' + ') || 'No input'
  const accuracy = $('acc').textContent,
    marks = history
  const caption =
    rules.lives + ' crashes' + (count > 44 ? ' · last 44 targets' : '')
  const [brake, gas] = controlScores()
  const ms = n => n === null ? '—' : n + ' ms'
  const overall = timings(telemetry.pedals.flat())
  const [left, right] = telemetry.pedals.map(timings)
  const { cause, count: misses, tip } = telemetry.summary()
  show(`<small class="hot">${record ? 'New record' : 'Results'} · Level ${count}</small>
 <h2>${points} PTS</h2>
 <div class="run-overview">
   <div><small>Accuracy</small>${accuracy}</div>
   <div><small>Best combo</small>×${maxCombo}</div>
   <div><small>Avg reaction</small>${ms(overall.reaction)}</div>
 </div>
 <table class="run-times">
   <thead><tr><th>Pedal control</th><th>Brake</th><th>Throttle</th></tr></thead>
   <tbody>
     <tr><th>Accuracy</th><td>${formatScore(brake)}</td><td>${formatScore(gas)}</td></tr>
     <tr><th>Avg reaction</th><td>${ms(left.reaction)}</td><td>${ms(right.reaction)}</td></tr>
     <tr><th>Best clean start</th><td>${ms(left.best)}</td><td>${ms(right.best)}</td></tr>
     <tr><th>Avg time to band</th><td>${ms(left.band)}</td><td>${ms(right.band)}</td></tr>
   </tbody>
 </table>
 <p class="run-note">Timed starts · ${overall.samples} of ${count}. Reaction ends at first press. Time to band includes the press and excludes BUILD.</p>
 <div class="run-tip"><b>${cause} ×${misses}</b>${tip}</div>
 <p class="run-note">${judges.PERFECT} Perfect · ${judges.GREAT} Great · ${judges.GOOD} Good · ${judges.OK} OK</p>
 <div class="hot" id="inputResult">Input · ${input}</div>
 <p>${caption} · Last miss · ${missCause}</p><div style="display:grid;grid-template-columns:repeat(11,1fr);gap:4px">${marks.map((r) => '<div style="height:16px;border-radius:3px;background:' + ['#ff4135', '#42aeff', '#414754'][r] + '"></div>').join('')}</div>
 <p>🟥 Brake · 🟦 Throttle · ◼ Crash</p>
 <p id="sync" style="font-size:13px;margin:12px 0 0"></p>
 <div class="row"><button class="full primary" id="again">Play again</button><button class="full" id="end">Back</button></div>
 <button class="full" id="rank">Top 10</button>`)

  $('sync').textContent = 'Daily best · ' + infiniteBest() + ' pts'
  $('again').onclick = begin
  $('end').onclick = () => dlg.close()
  $('rank').onclick = () => openRanking('results')
}
function show(html) {
  clearControls()
  dlg.innerHTML = html
  if (!dlg.open) dlg.showModal()
  dlg.scrollTop = 0
}
dlg.onclose = () => {
  cal = null
  if (mode === 'idle') reset()
}
$('setup').onclick = () => {
  pause()
  show(
    '<small class="hot">Calibration</small><h2>PEDALS</h2><p>Connect your sim pedals before opening the game. Press a wheel button and move the pedals. Release both and keep the wheel still.</p><div id="live"></div><button id="cal" class="primary full">CALIBRATE</button><button class="full" id="clear">Clear calibration</button><button class="full" id="close">Close</button>',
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
      ? 'Device detected. Release both pedals to begin.'
      : 'No device detected. Check the connection and press a wheel button.'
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
        : frac < 0.09 ? 'Ready' : 'Release the pedal'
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
    reactionMs: engine.reactionMs,
    missCause,
    otherPedal: values[1 - lane] > task.margin,
    tooHigh: values[lane] > value,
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
    profile = 'Offline'
  })
  .finally(() => {
    linked = true
    bootNote(connected ? 'Pedals ready' : 'Opening Pedal Rush…', 92)
    finishBoot()
  })
