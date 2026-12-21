import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
Object.assign(process.env, {
  NODE_ENV: 'test',
  APP_ORIGIN: 'http://localhost:5173',
  MONGO_URI: 'mongodb://127.0.0.1/test',
})
const { scan, clamCommand } = await import('../services/scanner.js')
test('ClamD transport handles multi-chunk data, blocked files, errors and downtime', async (t) => {
  let answer = 'stream: OK'
  const data = Buffer.alloc(130000, 43)
  const server = createServer((socket) => {
    let bytes = Buffer.alloc(0)
    socket.on('data', (chunk) => {
      bytes = Buffer.concat([bytes, chunk])
      if (bytes.toString() === 'zPING\0') return socket.end('PONG\0')
      if (bytes.length < 10 + data.length + 12) return
      assert.equal(bytes.subarray(0, 10).toString(), 'zINSTREAM\0')
      assert.equal(bytes.readUInt32BE(10), 65536)
      assert.equal(bytes.readUInt32BE(14 + 65536), data.length - 65536)
      assert.equal(bytes.readUInt32BE(bytes.length - 4), 0)
      socket.end(answer + '\0')
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const port = server.address().port
  assert.equal(await clamCommand(null, '127.0.0.1', port), 'PONG')
  await scan(data, '127.0.0.1', port)
  answer = 'stream: test FOUND'
  await assert.rejects(scan(data, '127.0.0.1', port), { status: 422 })
  answer = 'daemon ERROR'
  await assert.rejects(scan(data, '127.0.0.1', port), { status: 503 })
  server.close()
  await assert.rejects(scan(data, '127.0.0.1', port), { status: 503 })
})
test('production requires HTTPS, verified database TLS, private credentials and scanner', () => {
  const valid = {
    NODE_ENV: 'production',
    MONGO_URI: 'mongodb+srv://demo:example@dummy.example.org/desk',
    APP_ORIGIN: 'https://desk.example.org',
    SUPPORT_EMAIL: 'support@example.org',
    CLAMD_HOST: 'scanner',
    DOTENV_CONFIG_PATH: 'nonexistent',
  }
  const check = (opts) =>
    spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import {cookieOptions,cookieName} from './server/middleware/auth.js'; if(!cookieOptions.secure||!cookieName.startsWith('__Host-'))process.exit(1)",
      ],
      { env: { ...valid, ...opts }, timeout: 15000 }
    )
  assert.equal(check({}).status, 0)
  for (const invalid of [
    { SEED_PASSWORD: 'bad' },
    { CLAMD_HOST: '' },
    { APP_ORIGIN: 'http://desk.example.org' },
    { MONGO_URI: 'mongodb://localhost/demo' },
    { MONGO_URI: valid.MONGO_URI + '?tlsAllowInvalidCertificates=true' },
  ]) {
    assert.notEqual(check(invalid).status, 0)
  }
})
