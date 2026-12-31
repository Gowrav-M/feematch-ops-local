import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
const env = ['__DEV_PASSWORD__', '__TEST_PASSWORD__', '__AUTH_SECRET__'].reduce(
  (text, token) => text.replaceAll(token, randomBytes(32).toString('hex')),
  template,
)
try {
  writeFileSync(new URL('../.env', import.meta.url), env, { flag: 'wx', mode: 0o600 })
  console.log('Created .env with fresh local credentials.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('Existing .env left unchanged. See README.md for upgrades.')
}
