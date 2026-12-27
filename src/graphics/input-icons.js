// Shared 24px pixel art for the browser and the Discord results card.
export const devices = {
  Pedales: {
    name: 'Pedals', emoji: '👟', color: '#ff806d',
    path: 'M2 5h10v14H2z M4 8v2h6V8z M4 13v2h6v-2z M15 2h7v19h-7z M17 5v2h3V5z M17 10v2h3v-2z M17 15v2h3v-2z',
  },
  Mando: {
    name: 'Controller', emoji: '🎮', color: '#80ccff',
    path: 'M4 5h16v2h2v5h1v7h-5v-2h-2v-2H8v2H6v2H1v-7h1V7h2z M6 8v2H4v2h2v2h2v-2h2v-2H8V8z M17 8v2h2V8z M14 11v2h2v-2z',
  },
  Táctil: {
    name: 'Touch', emoji: '📱', color: '#6be6bc',
    path: 'M5 1h14v22H5z M7 4v14h10V4z M10 20v1h4v-1z M11 15v-5H9V8h2V6h2v2h2v2h-2v5z',
  },
}

export function deviceLabel(name, iconOnly = false) {
  const icon = Object.values(devices).find(d => d.name === name)
  if (!icon) return iconOnly ? '' : 'Input'
  return `<span class="device-label" title="${icon.name}" role="img" aria-label="${icon.name}"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="${icon.color}" fill-rule="evenodd" d="${icon.path}"/></svg>${iconOnly ? '' : icon.name}</span>`
}
