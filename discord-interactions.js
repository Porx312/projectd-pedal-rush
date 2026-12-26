import {createPublicKey, verify} from 'node:crypto'
import {bot, enableChannel, ensureBotSetup} from './discord-bot.js'
const {CLIENT_ID: id, DISCORD_BOT_TOKEN: token} = process.env
export {playButton, ensureBotSetup} from './discord-bot.js'
let key
async function app() {
  const current = await bot('/applications/@me')
  if (current.id !== id || !/^([a-f0-9]{64})$/i.test(current.verify_key)) throw Error('Incorrect app')
  key = createPublicKey({key: Buffer.from('302a300506032b6570032100' + current.verify_key, 'hex'), format: 'der', type: 'spki'})
  return current
}
export async function playReady() {
  try { return await ensureBotSetup() }
  catch { return Boolean(token) }
}
function reply(send, content) {
  return send(200, {type: 4, data: {content, flags: 64}})
}
export async function interactions(req, send) {
  if (req.method !== 'POST') return send(405)
  const sig = req.headers['x-signature-ed25519'], ts = req.headers['x-signature-timestamp']
  if (!/^[a-f0-9]{128}$/i.test(sig) || !/^\d{10}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return send(401)
  try {
    const chunks = []; let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 1048576) return send(413)
      chunks.push(Buffer.from(chunk))
    }
    const raw = Buffer.concat(chunks)
    if (!key) await app()
    if (!verify(null, Buffer.concat([Buffer.from(ts), raw]), key, Buffer.from(sig, 'hex'))) return send(401)
    const event = JSON.parse(raw.toString())
    if (event.type === 1) return send(200, {type: 1})
    if (event.application_id !== id) return send(403)
    const play = event.type === 3 && event.data?.component_type === 2 && event.data?.custom_id === 'pedal:play'
    const launch = event.type === 2 && event.data?.type === 4
    const slash = event.type === 2 && event.data?.type === 1 && event.data?.name === 'pedalrush'
    if (play || launch) return send(200, {type: 12})
    if (!slash) return send(400)
    if (!event.guild_id || !/^\d{15,22}$/.test(event.channel_id || ''))
      return reply(send, 'Use /pedalrush in a server channel.')
    try {
      await ensureBotSetup()
      await enableChannel(event.channel_id)
    } catch (error) {
      return reply(send, error.status === 403
        ? 'I need permission to view this channel, send messages and embed links.'
        : 'Pedal Rush could not be enabled in this channel. Try again.')
    }
    return send(200, {type: 12})
  } catch { return send(503) }
}
