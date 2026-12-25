import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Discord can cache the JavaScript for several hours. Change its URL only
// when the actual bundle changes, preserving the same storage origin.
const version = createHash('sha256').update(readFileSync('public/app.js')).digest('hex').slice(0, 16)
const file = 'public/index.html'
const html = readFileSync(file, 'utf8')
const script = /src="\/app\.js(?:\?v=[a-f0-9]+)?"/
if (!script.test(html)) throw new Error('Missing app.js script in index.html')
writeFileSync(file, html.replace(script, 'src="/app.js?v=' + version + '"'))
