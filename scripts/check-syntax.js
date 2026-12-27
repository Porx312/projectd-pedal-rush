import { readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
for (const dir of ['src', 'server', 'test', 'scripts']) {
  for (const file of readdirSync(dir, { recursive: true }).filter((name) => name.endsWith('.js'))) {
    execFileSync(process.execPath, ['--check', dir + '/' + file], {
      stdio: 'inherit',
    })
  }
}
