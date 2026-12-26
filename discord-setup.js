// Public Discord app metadata and the install settings Pedal Rush needs.
export const launchInstall = {integration_types: [0, 1], contexts: [0, 1, 2]}
export const guildPermissions = 1024n | 2048n | 16384n | 65536n | 274877906944n

const snowflake = value => typeof value === 'string' && /^\d{15,22}$/.test(value)

function scopes(config, type) {
  return config?.[String(type)]?.oauth2_install_params?.scopes || []
}

function permissions(config, type) {
  try { return BigInt(config?.[String(type)]?.oauth2_install_params?.permissions || 0) }
  catch { return 0n }
}

function includesAll(have, need) {
  return Array.isArray(have) && need.every(value => have.includes(value))
}

export function inspectApp(app) {
  const config = app?.integration_types_config || {}
  const guildScopes = scopes(config, 0)
  const userScopes = scopes(config, 1)
  const flags = BigInt(app?.flags_new || app?.flags || 0)
  return {
    activity: Boolean((Array.isArray(app?.embedded_surfaces) && app.embedded_surfaces.length) || (flags & (1n << 17n))),
    guildInstall: Object.hasOwn(config, '0'),
    userInstall: Object.hasOwn(config, '1'),
    guildCommands: guildScopes.includes('applications.commands'),
    userCommands: userScopes.includes('applications.commands'),
    guildBot: guildScopes.includes('bot'),
    guildPermissions: (permissions(config, 0) & guildPermissions) === guildPermissions
  }
}

export function setupState(info) {
  if (!info?.activity) return 'activity_disabled'
  if (!info.guildInstall || !info.userInstall || !info.guildCommands || !info.userCommands) return 'install_required'
  if (!info.guildBot || !info.guildPermissions) return 'guild_bot_required'
  return null
}

export function commandReady(command) {
  return includesAll(command?.integration_types, launchInstall.integration_types) &&
    includesAll(command?.contexts, launchInstall.contexts)
}

export function installPatch(app) {
  const current = permissions(app?.integration_types_config, 0)
  return {
    integration_types_config: {
      0: {oauth2_install_params: {scopes: ['applications.commands', 'bot'], permissions: String(current | guildPermissions)}},
      1: {oauth2_install_params: {scopes: ['applications.commands'], permissions: '0'}}
    }
  }
}

export async function publicApp(clientId) {
  if (!snowflake(clientId)) throw Error('Missing application id')
  const response = await fetch('https://discord.com/api/v10/applications/' + clientId + '/rpc', {
    signal: AbortSignal.timeout(5000)
  })
  if (!response.ok) throw Error('Discord app unavailable')
  return response.json()
}
