// One-time launch setting. No anonymous or guild-administrator access.
const {CLIENT_ID, DISCORD_BOT_TOKEN} = process.env
const endpoint = 'https://projectd-pedal-rush.vercel.app/interactions'
const snowflake = value => typeof value === 'string' && /^\d{15,22}$/.test(value)

async function discord(path, {access, method = 'GET', body} = {}) {
  const response = await fetch('https://discord.com/api/v10' + path, {
    method,
    headers: {
      Authorization: access ? 'Bearer ' + access : 'Bot ' + DISCORD_BOT_TOKEN,
      'Content-Type': 'application/json'
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(6000)
  })
  if (!response.ok) throw Object.assign(Error('Discord API request failed'), {status: response.status})
  return response.json()
}

export async function launchAdmin(body, send) {
  if (!DISCORD_BOT_TOKEN || !snowflake(CLIENT_ID)) return send(503, {state:'not_configured'})
  const {access, operation} = body || {}
  if (typeof access !== 'string' || !access || access.length > 1024 ||
      !['status', 'activate'].includes(operation)) return send(400)
  try {
    const auth = await discord('/oauth2/@me', {access})
    if (auth.application?.id !== CLIENT_ID || !snowflake(auth.user?.id)) return send(401, {state:'invalid_session'})
    const app = await discord('/applications/@me')
    // Team-owned applications are restricted to the team owner.
    const owner = app.team ? app.team.owner_user_id : app.owner?.id
    if (app.id !== CLIENT_ID || !snowflake(owner)) return send(403, {state:'owner_unavailable'})
    if (auth.user.id !== owner) return send(403, {state:'not_owner'})
    if (app.interactions_endpoint_url !== endpoint) return send(200, {state: 'endpoint_required'})
    const path = '/applications/' + CLIENT_ID + '/commands'
    const commands = await discord(path)
    const matches = Array.isArray(commands) ? commands.filter(c =>
      c.type === 4 && c.application_id === CLIENT_ID && snowflake(c.id)) : []
    if (matches.length !== 1) return send(200, {state: 'command_missing'})
    const command = matches[0]
    if (command.handler === 1) return send(200, {state: 'active'})
    if (command.handler !== 2) return send(200, {state: 'unknown_handler'})
    if (operation === 'status') return send(200, {state: 'ready'})
    const updated = await discord(path + '/' + command.id, {method: 'PATCH', body: {handler: 1}})
    if (updated.id !== command.id || updated.application_id !== CLIENT_ID || updated.handler !== 1)
      return send(502, {state: 'unverified'})
    return send(200, {state: 'active'})
  } catch (error) {
    return send(error.status === 401 ? 401 : 502)
  }
}
