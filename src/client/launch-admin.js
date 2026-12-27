const $ = (id) => document.getElementById(id)
export async function loadLaunchAdmin({ adminAccess, discordConnection }) {
  const mount = $('launch-admin')
  if (!mount) return
  const labels = {
    endpoint_required:
      'Set the Interactions Endpoint URL in the Discord Developer Portal first.',
    command_missing:
      'No unique launch command was found. Enable Activities and the URL mapping first.',
    activity_disabled:
      'Activities are not enabled. Map / to projectd-pedal-rush.vercel.app and turn Activities on.',
    contexts_required:
      'Launch is not enabled for both server install and user install.',
    install_required:
      'Enable Guild Install and User Install, both with applications.commands.',
    guild_bot_required:
      'Guild Install still needs the bot scope and channel permissions to post scores. Reinstall the app in each server after applying it.',
    unknown_handler: 'The launch command uses an unexpected setting.',
    active: 'Custom launch is enabled.',
    unverified: 'The update could not be verified. Reopen this menu to check.',
    connecting:
      'Connecting to your Discord account. Close and reopen this menu in a moment.',
    outside:
      'Launch Pedal Rush inside Discord with the application owner account.',
    disconnected:
      'Discord sign-in did not complete. Leave the activity and reopen it.',
    not_owner: 'Only the Discord application owner can change launch settings.',
    owner_unavailable:
      'Discord did not report the application owner. Verification is unavailable.',
    invalid_session:
      'Your Discord session could not be verified. Leave the activity and reopen it.',
    not_configured: 'Discord bot configuration is unavailable on the server.',
    unavailable:
      'Could not check the Discord configuration. Reopen this menu to retry.',
    checking: 'Checking your Discord account…',
  }
  const actions = {
    ready: {
      operation: 'activate',
      idle: 'Activate custom launch',
      confirm:
        'Confirm this one-time change for every server running Pedal Rush.',
    },
    contexts_required: {
      operation: 'repair',
      idle: 'Enable Launch in servers and your account',
      confirm: 'Confirm Launch for guild, DM, and private channels.',
    },
    install_required: {
      operation: 'install',
      idle: 'Apply Guild and User install settings',
      confirm:
        'Confirm Guild Install with bot permissions and User Install with applications.commands.',
    },
    guild_bot_required: {
      operation: 'install',
      idle: 'Apply Guild and User install settings',
      confirm:
        'Confirm Guild Install with bot permissions and User Install with applications.commands.',
    },
  }
  function render(state) {
    if (!mount.isConnected) return
    mount.replaceChildren()
    const heading = document.createElement('small')
    heading.className = 'hot'
    heading.textContent = 'Discord launch settings'
    mount.append(heading)
    const label = document.createElement('p')
    label.textContent =
      state === 'ready'
        ? 'Manage how Pedal Rush opens in Discord. This setting applies to every server.'
        : labels[state] || 'Unable to check the launch configuration.'
    mount.append(label)
    const action = actions[state]
    if (!action) return
    const button = document.createElement('button')
    button.className = 'full'
    button.textContent = action.idle
    let confirmed = false
    button.onclick = async () => {
      if (!confirmed) {
        confirmed = true
        label.textContent = action.confirm
        button.textContent = 'Confirm'
        return
      }
      button.disabled = true
      button.textContent = 'Saving…'
      try {
        const result = await adminRequest(action.operation)
        render(result.state)
      } catch {
        label.textContent =
          'Could not confirm the update. Close and reopen this menu to check.'
        confirmed = false
        button.disabled = false
        button.textContent = action.idle
      }
    }
    mount.append(button)
  }
  async function adminRequest(operation) {
    const res = await fetch('/launch-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access: adminAccess, operation }),
    })
    const data = await res.json().catch(() => ({}))
    if (data.state) return data
    return {
      state:
        { 401: 'invalid_session', 403: 'not_owner', 503: 'not_configured' }[
          res.status
        ] || 'unavailable',
    }
  }
  if (!adminAccess) {
    render(discordConnection)
    return
  }
  render('checking')
  try {
    const result = await adminRequest('status')
    render(result.state)
  } catch {
    render('unavailable')
  }
}
