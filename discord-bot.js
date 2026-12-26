// Shared Discord bot helpers for channel setup, commands and Play buttons.
const {CLIENT_ID, DISCORD_BOT_TOKEN} = process.env
export const interactionsUrl = 'https://projectd-pedal-rush.vercel.app/interactions'
export const playButton = {type: 1, components: [{type: 2, style: 1, label: 'Play now!', custom_id: 'pedal:play'}]}
export const channelMark = 'Pedal Rush · channel'
const command = {
  name: 'pedalrush',
  type: 1,
  description: 'Post the Pedal Rush card in this channel',
  integration_types: [0],
  contexts: [0]
}

export async function bot(path, method = 'GET', body) {
  const response = await fetch('https://discord.com/api/v10' + path, {
    method,
    headers: {Authorization: 'Bot ' + DISCORD_BOT_TOKEN, 'Content-Type': 'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(6000)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(Error('Discord request failed'), {status: response.status, code: data.code})
  return data
}

export function pedalMessage(message) {
  const fromApp = message?.author?.id === CLIENT_ID || message?.application_id === CLIENT_ID
  return fromApp && (
    message.embeds?.[0]?.footer?.text === channelMark ||
    String(message.embeds?.[0]?.title || '').startsWith('Pedal Rush')
  )
}

export async function channelMessages(channel, before = '') {
  return bot('/channels/' + channel + '/messages?limit=100' + before)
}

export async function channelEnabled(channel) {
  let before = ''
  for (let page = 0; page < 3; page++) {
    const recent = await channelMessages(channel, before)
    if (!Array.isArray(recent) || !recent.length) return false
    if (recent.some(pedalMessage)) return true
    if (recent.length < 100) return false
    before = '&before=' + recent.at(-1).id
  }
  return false
}

export async function botCanUseChannel(channel) {
  const info = await bot('/channels/' + channel)
  return Boolean(info?.id === channel)
}

export function channelCard() {
  return {
    embeds: [{
      title: 'Pedal Rush',
      description: 'This channel is ready. Finish a run to post results here, then use **Play now!**',
      color: 0xc2ff39,
      footer: {text: channelMark}
    }],
    components: [playButton],
    allowed_mentions: {parse: []}
  }
}

export async function enableChannel(channel) {
  const recent = await channelMessages(channel)
  const existing = Array.isArray(recent) ? recent.find(pedalMessage) : null
  if (existing) {
    if (!existing.components?.some(row => row.components?.some(button => button.custom_id === 'pedal:play')))
      await bot('/channels/' + channel + '/messages/' + existing.id, 'PATCH', {components: [playButton], allowed_mentions: {parse: []}})
    return existing
  }
  return bot('/channels/' + channel + '/messages', 'POST', channelCard())
}

let readyAt = 0
export async function ensureBotSetup() {
  if (!DISCORD_BOT_TOKEN || !CLIENT_ID || Date.now() - readyAt < 60000) return Boolean(DISCORD_BOT_TOKEN && CLIENT_ID)
  const app = await bot('/applications/@me')
  if (app.id !== CLIENT_ID) throw Error('Incorrect app')
  if (app.interactions_endpoint_url !== interactionsUrl)
    await bot('/applications/@me', 'PATCH', {interactions_endpoint_url: interactionsUrl})
  const commands = await bot('/applications/' + CLIENT_ID + '/commands')
  const current = Array.isArray(commands) ? commands.find(item => item.type === 1 && item.name === command.name) : null
  if (!current || current.description !== command.description ||
    !current.integration_types?.includes(0) || !current.contexts?.includes(0))
    await bot('/applications/' + CLIENT_ID + '/commands', 'POST', command)
  readyAt = Date.now()
  return true
}
