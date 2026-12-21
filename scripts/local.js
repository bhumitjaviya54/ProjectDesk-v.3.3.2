// One local installation. This launcher never touches the production or test database.
import 'dotenv/config'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { Writable } from 'node:stream'
import { mkdirSync, existsSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline/promises'
import { z } from 'zod'
import mongoose from 'mongoose'
if (process.env.NODE_ENV === 'production' || process.env.MONGO_URI_FILE)
  throw Error('Use the production deployment guide on a server.')
if (!existsSync('.env')) copyFileSync('.env.example', '.env')
const root = resolve('.private')
const dbPath = resolve(root, 'data')
mkdirSync(dbPath, { recursive: true, mode: 0o700 })
const db = await MongoMemoryReplSet.create({
  binary: { version: '7.0.24' },
  replSet: { count: 1, name: 'pdlocal', storageEngine: 'wiredTiger', ip: '127.0.0.1' },
  instanceOpts: [{ port: 27019, dbPath, args: process.platform === 'win32' ? [] : ['--nounixsocket'] }],
})
const env = {
  ...process.env,
  NODE_ENV: 'development',
  MONGO_URI: db.getUri('projectdesk_clean'),
  UPLOAD_DIR: resolve(root, 'uploads'),
  APP_ORIGIN: 'http://localhost:4100',
  PORT: '4100',
  LOCAL_RESET_PREVIEW: '1',
  BIND_HOST: '127.0.0.1',
  DOTENV_CONFIG_PATH: resolve(root, 'no-env'),
}
delete env.CLAMD_HOST
delete env.SEED_PASSWORD
let child
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child?.kill('SIGTERM'))
try {
  await mongoose.connect(env.MONGO_URI)
  const first = !(await mongoose.connection.db.collection('users').findOne({ role: 'admin' }))
  await mongoose.disconnect()
  if (first) {
    let hidden = false
    const output = new Writable({
      write(chunk, encoding, done) {
        if (!hidden) process.stdout.write(chunk)
        done()
      },
    })
    const input = createInterface({ input: process.stdin, output, terminal: !!process.stdin.isTTY })
    let email, chosen
    try {
      email = (await input.question('First administrator email: ')).trim().toLowerCase()
      if (!z.email().safeParse(email).success || email.endsWith('@campus.test'))
        throw Error('Enter your own email and restart npm run local.')
      hidden = true
      process.stdout.write('Choose administrator password (12+ characters, hidden): ')
      chosen = await input.question('')
      process.stdout.write('\nConfirm password: ')
      const confirm = await input.question('')
      process.stdout.write('\n')
      if (chosen !== confirm || chosen.length < 12 || Buffer.byteLength(chosen) > 72)
        throw Error(
          'Use matching passwords with at least 12 characters and at most 72 UTF-8 bytes. Restart npm run local.'
        )
    } finally {
      input.close()
    }
    const setup = spawn(process.execPath, ['scripts/bootstrap.js'], {
      stdio: 'inherit',
      env: { ...env, ADMIN_NAME: 'Administrator', ADMIN_EMAIL: email, ADMIN_PASSWORD: chosen },
    })
    if ((await once(setup, 'exit'))[0] !== 0) throw Error('Admin setup failed')
  }
  console.log('Open http://localhost:4100 after the API starts. Stop with Ctrl+C.')
  child = spawn(process.execPath, ['server/index.js'], { env, stdio: 'inherit' })
  const [code] = await once(child, 'exit')
  process.exitCode = code || 0
} finally {
  await mongoose.disconnect()
  await db.stop({ doCleanup: false })
}
