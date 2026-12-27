import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Discord caches each client asset independently.
const file = 'public/index.html'
let html = readFileSync(file, 'utf8')
for (const name of ['app.js', 'app.css']) {
  const version = createHash('sha256')
    .update(readFileSync('public/' + name))
    .digest('hex')
    .slice(0, 16)
  const url = new RegExp(
    '"/' + name.replace('.', '[.]') + '(?:[?]v=[a-f0-9]+)?"',
  )
  if (!url.test(html)) throw Error('Missing ' + name + ' in index.html')
  html = html.replace(url, '"/' + name + '?v=' + version + '"')
}
writeFileSync(file, html)
