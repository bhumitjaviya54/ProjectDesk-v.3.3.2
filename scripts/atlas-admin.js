// One-time local command. No public account creation route or saved admin credentials.
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { spawnSync } from 'node:child_process'
import { z } from 'zod'
import { resolve } from 'node:path'

if (!process.stdin.isTTY || !process.stdout.isTTY)
  throw Error('Run this command in an interactive terminal.')
let hidden = false
const output = new Writable({
  write(data, encoding, done) {
    if (!hidden) process.stdout.write(data)
    done()
  },
})
const prompt = createInterface({ input: process.stdin, output, terminal: true })
async function secret(label) {
  process.stdout.write(label)
  hidden = true
  try {
    return await prompt.question('')
  } finally {
    hidden = false
    process.stdout.write('\n')
  }
}
try {
  const email = (await prompt.question('Administrator email: ')).trim().toLowerCase()
  if (!z.email().safeParse(email).success || email.endsWith('@campus.test'))
    throw Error('Use a valid email.')
  const uri = (await secret('Atlas connection string with database name (hidden): ')).trim()
  if (!/^mongodb\+srv:\/\/[^/]+\/[A-Za-z0-9_-]+(?:\?.*)?$/.test(uri))
    throw Error('Use an Atlas SRV connection string including the database name.')
  const password = await secret('New password, 12+ characters (hidden): ')
  if (
    password !== (await secret('Repeat password (hidden): ')) ||
    password.length < 12 ||
    Buffer.byteLength(password) > 72
  )
    throw Error('Use matching passwords of 12+ characters and up to 72 UTF-8 bytes.')
  prompt.close()
  const run = spawnSync(process.execPath, ['scripts/bootstrap.js'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DOTENV_CONFIG_PATH: resolve('.private/no-dotenv'),
      NODE_ENV: 'production',
      MONGO_URI_FILE: '',
      MONGO_URI: uri,
      APP_ORIGIN: 'https://projectdesk-college.vercel.app',
      PROJECTDESK_VERCEL: '1',
      SUPPORT_EMAIL: email,
      ADMIN_EMAIL: email,
      ADMIN_NAME: 'Administrator',
      ADMIN_PASSWORD: password,
    },
  })
  process.exitCode = run.status ?? 1
} finally {
  prompt.close()
}
