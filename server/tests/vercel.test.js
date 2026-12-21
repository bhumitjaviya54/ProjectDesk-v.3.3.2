import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import mongoose from 'mongoose'
import { io } from 'socket.io-client'

test(
  'Vercel routes, login, database files, scanner and WebSocket refresh',
  { timeout: 90000 },
  async (t) => {
    const db = await MongoMemoryReplSet.create({
      binary: { version: '7.0.24' },
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      instanceOpts: [{ args: process.platform === 'win32' ? [] : ['--nounixsocket'] }],
    })
    const origin = 'https://projectdesk-college.vercel.app'
    const google = '123-test.apps.googleusercontent.com'
    Object.assign(process.env, {
      NODE_ENV: 'test',
      VERCEL: '',
      DOTENV_CONFIG_PATH: 'missing',
      APP_ORIGIN: origin,
      GOOGLE_CLIENT_ID: google,
      MONGO_URI: db.getUri('pddesk'),
      MONGO_URI_FILE: '',
      CLAMD_HOST: '',
      CLOUDMERSIVE_API_KEY: '',
      SMTP_HOST: '',
      MAX_FILE_MB: '10',
    })
    let realtime, scanner, socket
    t.after(async () => {
      socket?.close()
      if (realtime?.listening) realtime.close()
      if (scanner?.listening) scanner.close()
      await mongoose.disconnect()
      await db.stop()
    })
    const { default: app } = await import('../../api/desk.js')
    const { config } = await import('../config.js')
    const { DocumentBytes, Notification, ProjectFile } = await import('../models/index.js')
    assert.equal(config.cloud, true)
    assert.equal(config.MAX_FILE_MB, 4)
    const call = request(app)
    const live = await call.get('/api/desk?__pd=health%2Flive&check=live').expect(200)
    assert.equal(live.body.alive, true)
    const pub = await call.get('/api/desk?__pd=api%2Fpublic%2Fconfig&path=public/config').expect(200)
    assert.equal(pub.body.data.google, google)
    await call.get('/api/public/config').expect(200)
    await call.get('/api/auth/me').expect(401)
    const ready = await call.get('/health/ready').expect(503)
    assert.equal(ready.body.database, true)
    assert.equal(ready.body.uploads, false)
    const post = (path) => call.post(path).set('Origin', origin).set('X-ProjectDesk', '1')
    const creds = { email: 'real@example.edu', password: 'test password for setup!' }
    await post('/api/desk?__pd=api/auth/register')
      .send({ name: 'Cloud testing', ...creds })
      .expect(201)
    const login = await post('/api/auth/login').send(creds).expect(200)
    const cookie = login.headers['set-cookie'][0].split(';')[0]
    assert.match(login.headers['set-cookie'][0], /Secure/)
    const me = await call.get('/api/auth/me').set('Cookie', cookie).expect(200)
    const user = me.body.data.user._id
    await call
      .get('/api/desk?__pd=api%2Fprojects&path=projects&limit=2')
      .set('Cookie', cookie)
      .expect(200)
    const pdf = Buffer.from('%PDF-1.4\n%%EOF')
    const propose = () =>
      post('/api/projects')
        .set('Cookie', cookie)
        .field({
          title: 'Cloud',
          description: 'Cloud agriculture',
          objectives: 'Monitor',
          technologies: 'Node',
        })
        .attach('file', pdf, 'myfile.pdf')
    await propose().expect(409)
    scanner = createServer((s) => {
      let chunks = Buffer.alloc(0)
      s.on('data', (d) => {
        chunks = Buffer.concat([chunks, d])
        if (chunks.toString().startsWith('zPING')) s.end('PONG\0')
        else if (chunks.length > 14 && chunks.readUInt32BE(chunks.length - 4) === 0)
          s.end('stream: OK\0')
      })
    })
    scanner.listen(0, '127.0.0.1')
    await once(scanner, 'listening')
    config.CLAMD_HOST = '127.0.0.1'
    config.CLAMD_PORT = scanner.address().port
    await call.get('/health/ready').expect(200)
    await propose().expect(201)
    await propose().expect(409)
    assert.equal(await DocumentBytes.countDocuments(), 1)
    const file = await ProjectFile.findOne()
    assert.equal(file.bytes, undefined)
    await call.get('/api/files/' + file.id).expect(401)
    assert.deepEqual(
      (
        await call
          .get('/api/files/' + file.id)
          .set('Cookie', cookie)
          .expect(200)
      ).body,
      pdf
    )
    const { default: ws } = await import('../../api/realtime.js')
    realtime = ws
    ws.listen(0, '127.0.0.1')
    await once(ws, 'listening')
    socket = io('http://127.0.0.1:' + ws.address().port, {
      path: '/api/realtime/socket.io',
      transports: ['websocket'],
      extraHeaders: { Cookie: cookie, Origin: origin },
      reconnection: false,
    })
    await once(socket, 'connect', { signal: AbortSignal.timeout(6000) })
    const delivered = once(socket, 'notification', { signal: AbortSignal.timeout(6000) })
    await sleep(450)
    await Notification.create({ recipient: user, kind: 'feedback', message: 'Hello' })
    await delivered
    socket.close()
    await post('/api/auth/logout').set('Cookie', cookie).send({}).expect(200)
    await call.get('/api/auth/me').set('Cookie', cookie).expect(401)
  }
)
