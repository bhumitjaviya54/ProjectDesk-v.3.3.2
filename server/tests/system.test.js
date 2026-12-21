import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import { io as socket } from 'socket.io-client'
import { once } from 'node:events'
import { User, connect } from '../models/index.js'
const dir = await mkdtemp(join(tmpdir(), '.desk-test-'))
Object.assign(process.env, {
  NODE_ENV: 'test',
  APP_ORIGIN: 'http://localhost:5173',
  MONGO_URI: 'mongodb://127.0.0.1/test',
  UPLOAD_DIR: dir,
  MAX_FILE_MB: '1',
})
const { build } = await import('../app.js')
const { server, io, app: testApp } = build()
const call = request(server)
let db, base
const password = 'a test passphrase'
const users = {},
  cookies = {}
const roles = { a: 'admin', s: 'student', s2: 'student', t: 'teacher', t2: 'teacher' }
const api = (who, method, path) =>
  call[method]('/api' + path)
    .set('Cookie', cookies[who] || '')
    .set('X-ProjectDesk', '1')
const get = (who, path) => api(who, 'get', path)
const patch = (who, path, body) => api(who, 'patch', path).send(body)
const post = (who, path, body) => api(who, 'post', path).send(body)
before(async () => {
  db = await MongoMemoryReplSet.create({
    binary: { version: '7.0.24' },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ args: process.platform === 'win32' ? [] : ['--nounixsocket'] }],
  })
  await connect(db.getUri('desk_test'))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port
  const passwordHash = await bcrypt.hash(password, 4)
  for (const [key, role] of Object.entries(roles)) {
    const email = key + '@example.edu'
    users[key] = String((await User.create({ name: key, role, email, passwordHash }))._id)
    const result = await post(null, '/auth/login', { email, password }).expect(200)
    const [cookie] = result.headers['set-cookie']
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /SameSite=Strict/)
    assert.equal(result.body.data.user.passwordHash, undefined)
    cookies[key] = cookie.split(';')[0]
  }
})
after(async () => {
  await new Promise((r) => io.close(r))
  await mongoose.disconnect()
  await db?.stop()
  await rm(dir, { recursive: true, force: true })
})
const pdf = Buffer.from('%PDF-1.4\n%%EOF')
const propose = (who = 's', file = pdf) =>
  api(who, 'post', '/projects')
    .field({
      title: 'Water quality monitor',
      description: 'Monitor water remotely',
      objectives: 'Collect samples',
      technologies: 'React, Node',
    })
    .attach('file', file, 'My proposal.pdf')
test('role restrictions, origin check, validation and unique email', async () => {
  await get(null, '/projects').expect(401)
  await get('s', '/stats').expect(403)
  await get('a', '/stats').set('X-Account', users.s).expect(401)
  await get('t', '/users').expect(403)
  await post('s', '/users', { role: 'admin' }).expect(403)
  await patch('a', '/users/' + users.s, { role: 'admin' }).expect(400)
  await post('a', '/users', { role: 'admin', name: 'New', email: 'new@example.edu', password }).expect(
    400
  )
  await post('a', '/users', { role: 'student', name: 'New', email: 'S@example.edu', password }).expect(
    409
  )
  await post('a', '/users', {}).set('Origin', 'https://other.example').expect(403)
  await call.post('/api/auth/login').send({}).expect(403)
  await propose('s', Buffer.from('text')).expect(415)
  await propose('s', Buffer.alloc(1048577)).expect(413)
  assert.deepEqual(await readdir(dir), [])
})
test(
  'proposal, request concurrency, live alert, progress, file permissions and reassignment',
  { timeout: 30000 },
  async (t) => {
    const project = (await propose().expect(201)).body.data
    const path = '/projects/' + project._id
    const requestTeacher = (teacher) => post('s', path + '/requests', { teacher })
    await requestTeacher(users.t).expect(409)
    await get('s2', path).expect(404)
    await get('t', path).expect(404)
    await patch('t', path + '/decision', { approval: 'approved' }).expect(403)
    await patch('a', path + '/decision', { approval: 'rejected' }).expect(400)
    await patch('a', path + '/decision', { approval: 'rejected', note: 'Revise' }).expect(200)
    assert.equal((await get('s', path)).body.data.project.decisionNote, 'Revise')
    assert.equal((await propose().expect(201)).body.data._id, project._id)
    await patch('a', path + '/decision', { approval: 'approved' }).expect(200)
    await patch('a', path + '/decision', { approval: 'rejected', note: 'Again' }).expect(409)
    const declined = (await requestTeacher(users.t2).expect(201)).body.data
    await patch('t2', '/requests/' + declined._id, { status: 'rejected' }).expect(200)
    const client = socket(base, { extraHeaders: { Cookie: cookies.t }, transports: ['websocket'] })
    t.after(() => client.disconnect())
    await once(client, 'connect')
    const signal = once(client, 'notification')
    const results = await Promise.all([requestTeacher(users.t), requestTeacher(users.t)])
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
    await signal
    const req = '/requests/' + results.find((r) => r.status === 201).body.data._id
    await get('t', path).expect(404)
    await patch('t2', req, { status: 'accepted' }).expect(404)
    await patch('t', req, { status: 'accepted' }).expect(200)
    await patch('t', req, { status: 'accepted' }).expect(409)
    await requestTeacher(users.t2).expect(409)
    await patch('a', '/users/' + users.t, { active: false }).expect(409)
    const result = await api('s', 'post', path + '/files')
      .field('category', 'report')
      .attach('file', pdf, 'Report.pdf')
      .expect(201)
    assert.equal(result.body.data.storageName, undefined)
    const file = '/files/' + result.body.data._id
    await get(null, file).expect(401)
    for (const key of ['t2', 's2']) await get(key, file).expect(404)
    for (const key of ['s', 't', 'a']) assert.deepEqual((await get(key, file).expect(200)).body, pdf)
    await api('t', 'delete', file).expect(403)
    await api('s2', 'delete', file).expect(404)
    await post('s2', path + '/progress', { message: 'Testing', percent: 40 }).expect(404)
    await post('s', path + '/progress', { message: 'Testing', percent: 40 }).expect(201)
    await post('s', path + '/progress', { message: 'Testing', percent: 10 }).expect(409)
    await post('t2', path + '/feedback', { message: 'Great' }).expect(404)
    await post('t', path + '/feedback', { message: 'Great' }).expect(201)
    const detail = (await get('s', path)).body.data
    assert.equal(detail.project.approval, 'approved')
    assert.equal(detail.project.status, 'in_progress')
    assert.equal(detail.feedback[0].message, 'Great')
    assert.ok((await get('s', '/notifications')).body.data.unread > 0)
    await patch('s', '/notifications/all/read', {}).expect(200)
    assert.equal((await get('s', '/notifications')).body.data.unread, 0)
    await patch('a', path + '/supervisor', { teacher: users.s2 }).expect(409)
    await patch('a', path + '/supervisor', { teacher: users.t2 }).expect(200)
    await get('t', file).expect(404)
    await get('t2', file).expect(200)
    await post('s', path + '/progress', { message: 'Final', percent: 100 }).expect(201)
    assert.equal((await get('a', path)).body.data.project.status, 'completed')
    await api('s', 'delete', file).expect(200)
    await get('a', file).expect(404)
    assert.equal((await readdir(dir)).length, 2)
  }
)
test('readiness, paged role-scoped search, audit visibility and literal queries', async () => {
  await call.get('/health/ready').expect(200)
  const first = (await get('a', '/users?limit=1&role=teacher&active=active').expect(200)).body.data
  assert.equal(first.items.length, 1)
  assert.equal(first.total, 2)
  assert.equal(first.items[0].passwordHash, undefined)
  const second = (await get('a', '/users?limit=1&role=teacher&page=2').expect(200)).body.data
  assert.notEqual(first.items[0]._id, second.items[0]._id)
  assert.equal(
    (await get('s', '/users?role=student').expect(200)).body.data.items.every(
      (u) => u.role === 'teacher'
    ),
    true
  )
  await get('a', '/users?limit=4000').expect(400)
  await get('a', '/users?active[$ne]=false').expect(400)
  assert.equal((await get('a', '/users?q=.*').expect(200)).body.data.total, 0)
  assert.equal((await get('a', '/projects?q=Water&status=completed').expect(200)).body.data.total, 1)
  assert.equal((await get('t', '/projects?q=Water').expect(200)).body.data.total, 0)
  assert.equal((await get('t', '/files?q=Water').expect(200)).body.data.total, 0)
  assert.equal((await get('t2', '/files?q=Water').expect(200)).body.data.total, 2)
  await get('t', '/audit').expect(403)
  const events = (await get('a', '/audit?q=proposal.approved').expect(200)).body.data
  assert.equal(events.total, 1)
  assert.equal(events.items[0].actor.role, 'admin')
  const mine = (await get('s', '/projects')).body.data.items[0]
  await get('s2', '/projects/' + mine._id + '/history?kind=updates').expect(404)
  const page = (await get('t2', '/projects/' + mine._id + '/history?kind=updates&limit=1').expect(200))
    .body.data
  assert.equal(page.total, 2)
  assert.equal(page.items.length, 1)
})
test('direct first login, optional password change, logout everywhere and administrator reset', async () => {
  const email = 'first@example.edu'
  const created = (
    await post('a', '/users', { name: 'Student First', email, role: 'student', password }).expect(201)
  ).body.data
  const login = async (pass) => {
    const result = await post(null, '/auth/login', { email, password: pass }).expect(200)
    cookies.first = result.headers['set-cookie'][0].split(';')[0]
    return result.body.data.user
  }
  assert.equal((await login(password)).role, 'student')
  const old = cookies.first
  await login(password)
  await get('first', '/projects').expect(200)
  await post('first', '/auth/password', { current: 'wrong', password: password + '!' }).expect(400)
  await post('first', '/auth/password', { current: password, password: password + '!' }).expect(200)
  await get('first', '/auth/me').expect(401)
  await call.get('/api/auth/me').set('Cookie', old).expect(401)
  assert.equal((await login(password + '!')).role, 'student')
  await get('first', '/projects').expect(200)
  await patch('a', '/users/' + created._id, { password }).expect(200)
  await get('first', '/auth/me').expect(401)
  assert.equal((await login(password)).role, 'student')
})
test('Google login validates tokens, consumes nonces, creates student accounts and requires explicit linking', async (t) => {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose')
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const key = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }
  const { config } = await import('../config.js')
  const previous = config.GOOGLE_CLIENT_ID
  config.GOOGLE_CLIENT_ID = '123-local.apps.googleusercontent.com'
  t.after(() => {
    config.GOOGLE_CLIENT_ID = previous
  })
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(String(url), 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [key] })
  })
  async function exchange(who, claims = {}, expected = 200, action = '/auth/google') {
    const challenge = await post(null, '/auth/nonce', {}).expect(200)
    const signed = await new SignJWT({
      nonce: challenge.body.data.nonce,
      email: 's@example.edu',
      email_verified: true,
      sub: '12345',
      aud: config.GOOGLE_CLIENT_ID,
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuedAt()
      .setIssuer('https://accounts.google.com')
      .setExpirationTime('5m')
      .sign(privateKey)
    const cookie = [cookies[who], challenge.headers['set-cookie'][0].split(';')[0]]
      .filter(Boolean)
      .join('; ')
    const run = () =>
      call
        .post('/api' + action)
        .set('Cookie', cookie)
        .set('X-ProjectDesk', '1')
        .send({ credential: signed })
    const result = await run().expect(expected)
    if (expected === 200) await run().expect(401)
    const sid = result.headers['set-cookie']?.find((c) => c.startsWith('projectdesk='))?.split(';')[0]
    if (sid) cookies[who] = sid
    return result.body.data
  }
  await exchange('guest', { aud: 'wrong' }, 401)
  await exchange('guest', { email_verified: false }, 401)
  await exchange('guest', { nonce: 'wrong' }, 401)
  await exchange('guest', {}, 403)
  const picture = 'https://lh3.googleusercontent.com/a-/google-test=s96-c'
  const second = { picture, email: 'new.account@company.org', sub: '213', name: 'New Student' }
  await exchange('second', second, 403)
  await exchange('second', second, 201, '/auth/google/register')
  await exchange('second', second, 409, '/auth/google/register')
  assert.equal(
    (await User.findOne({ email: second.email }).select('+googlePicture')).googlePicture,
    picture
  )
  const created = await exchange('second', second)
  assert.equal(created.user.googlePicture, undefined)
  assert.equal((await get('second', '/profile')).body.data.googlePicture, picture)
  await exchange('second', { ...second, picture: 'https://lh3.googleusercontent.com.example.org/fake' })
  assert.equal((await get('second', '/profile')).body.data.googlePicture, picture)
  await exchange('second', { ...second, picture: undefined })
  assert.equal((await get('second', '/profile')).body.data.googlePicture, picture)
  assert.equal(created.user.role, 'student')
  assert.equal(created.user.googleOnly, true)
  await post(null, '/auth/login', { email: second.email, password }).expect(401)
  await api('second', 'delete', '/auth/google/link').expect(403)
  assert.equal((await get('second', '/projects')).body.data.total, 0)
  await exchange('s', { email: 'other@example.edu' }, 403, '/auth/google/link')
  await exchange('s', { picture }, 200, '/auth/google/link')
  assert.equal((await get('s', '/profile')).body.data.googlePicture, picture)
  assert.equal((await get('s', '/auth/me')).body.data.user.googlePicture, undefined)
  await patch('s', '/profile', { googlePicture: picture }).expect(400)
  assert.equal((await get('s', '/profile')).body.data.googleLinked, true)
  const updated = picture + '-new'
  assert.equal((await exchange('linked', { picture: updated })).user.role, 'student')
  assert.equal((await get('linked', '/profile')).body.data.googlePicture, updated)
  const { default: sharp } = await import('sharp')
  const bytes = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#456789' } })
    .png()
    .toBuffer()
  const own = (await api('s', 'post', '/profile/photos').attach('file', bytes, 'me.png').expect(201))
    .body.data.photos[0]
  await exchange('linked', { picture })
  const personal = (await get('linked', '/profile')).body.data
  assert.equal(personal.photos[0], own)
  assert.equal(personal.googlePicture, picture)
  await get('linked', '/projects').expect(200)
  await api('s', 'delete', '/auth/google/link').expect(200)
  await get('linked', '/projects').expect(401)
  assert.equal((await get('s', '/profile')).body.data.googleLinked, false)
  assert.equal((await get('s', '/profile')).body.data.googlePicture, undefined)
  assert.equal((await get('s', '/profile')).body.data.photos[0], own)
  await exchange('unlinked', {}, 403)
})
test('deactivation revokes sessions, logout invalidates a copied cookie', async () => {
  await patch('a', '/users/' + users.s2, { active: false }).expect(200)
  await get('s2', '/auth/me').expect(401)
  await post('s2', '/auth/login', { email: 's2@example.edu', password }).expect(401)
  await post('a', '/auth/logout', {}).expect(200)
  await get('a', '/auth/me').expect(401)
})

test('email registration, least privilege, case-insensitive duplicates and sign-in', async () => {
  const d = { name: 'Nita Shah', email: 'Nita+first@university.ac.in', password: 'my private password' }
  await post(null, '/auth/register', { ...d, role: 'admin' }).expect(400)
  await post(null, '/auth/register', { ...d, email: 'student@campus.test' }).expect(400)
  await post(null, '/auth/register', { ...d, password: 'short' }).expect(400)
  const both = await Promise.all([post(null, '/auth/register', d), post(null, '/auth/register', d)])
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409])
  assert.equal(both.find((r) => r.status === 409).body.error.message, 'You are already Registered')
  const email = d.email.toLowerCase()
  const duplicate = await post(null, '/auth/register', {
    ...d,
    password: 'a different password',
    email: ' ' + email + ' ',
  }).expect(409)
  assert.equal(duplicate.body.error.message, 'You are already Registered')
  for (const wrong of [
    'a different password',
    d.password.toUpperCase(),
    d.password + ' ',
    ' ' + d.password,
  ]) {
    const denied = await post(null, '/auth/login', { email, password: wrong }).expect(401)
    assert.equal(denied.headers['set-cookie'], undefined)
    assert.equal(denied.body.error.message, 'Incorrect email or password.')
  }
  const response = await post(null, '/auth/login', { email, password: d.password }).expect(200)
  assert.equal(response.body.data.user.role, 'student')
  cookies.me = response.headers['set-cookie'][0].split(';')[0]
  assert.equal((await get('me', '/projects')).body.data.total, 0)
  await get('me', '/stats').expect(403)
  await post('me', '/auth/logout', {}).expect(200)
  await get('me', '/projects').expect(401)
})

test('exact password including whitespace and UTF-8, no bcrypt truncation', async () => {
  const email = 'exact.password@company.net'
  const secret = ' ' + 'é'.repeat(35) + ' '
  const reg = await post(null, '/auth/register', {
    name: 'Test Student',
    email,
    password: secret,
  }).expect(201)
  assert.equal(reg.headers['set-cookie'], undefined)
  for (const value of [secret.trim(), secret + 'a', secret.slice(1)]) {
    await post(null, '/auth/login', { email, password: value }).expect(401)
  }
  const result = await post(null, '/auth/login', { email, password: secret }).expect(200)
  cookies.exact = result.headers['set-cookie'][0].split(';')[0]
  const me = await get('exact', '/auth/me').expect(200)
  assert.equal(me.body.data.user.role, 'student')
  for (const path of [
    '/notifications?limit=3',
    '/projects?limit=5',
    '/requests?status=pending&limit=1',
  ]) {
    const data = (await get('exact', path).expect(200)).body.data
    assert.deepEqual(data.items, [])
  }
  await post('exact', '/auth/logout', {}).expect(200)
  await get('exact', '/auth/me').expect(401)
})

test('private photos, four photo limit, active image, name and ownership', async () => {
  const { default: sharp } = await import('sharp')
  const bytes = await sharp({ create: { width: 32, height: 40, channels: 3, background: '#6651d1' } })
    .png()
    .toBuffer()
  const upload = (file = bytes) => api('t', 'post', '/profile/photos').attach('file', file, 'photo.png')
  await get(null, '/profile').expect(401)
  await patch('t', '/profile', { name: 'Faculty', role: 'admin' }).expect(400)
  assert.equal((await patch('t', '/profile', { name: 'Faculty' }).expect(200)).body.data.name, 'Faculty')
  await upload(Buffer.from('bad image')).expect(415)
  const first = (await upload().expect(201)).body.data.photos[0]
  const route = '/profile/photos/' + first
  await get(null, route).expect(401)
  await get('s', route).expect(404)
  await patch('s', route, {}).expect(404)
  await api('s', 'delete', route).expect(404)
  const response = await get('t', route).expect(200)
  assert.equal(response.headers['content-type'], 'image/jpeg')
  assert.equal((await sharp(response.body).metadata()).width, 640)
  await upload().expect(201)
  await upload().expect(201)
  const last = await Promise.all([upload(), upload()])
  assert.deepEqual(last.map((x) => x.status).sort(), [201, 409])
  const photos = (await get('t', '/profile')).body.data.photos
  assert.equal(photos.length, 4)
  const newer = '/profile/photos/' + photos[3]
  assert.equal((await patch('t', newer, {}).expect(200)).body.data.photos[0], photos[3])
  assert.equal((await api('t', 'delete', newer).expect(200)).body.data.photos[0], first)
  await get('t', newer).expect(404)
})
test('reset link is private, scoped, short-lived and usable once, and revokes all sessions', async (t) => {
  const mail = []
  const app = testApp
  const email = 'first@example.edu'
  const address = '/auth/forgot-password'
  const reset = '/auth/reset-password'
  const { setTimeout: wait } = await import('node:timers/promises')
  const before = app.locals.resetMail
  t.after(() => {
    app.locals.resetMail = before
  })
  app.locals.resetMail = { send: async (to, url) => mail.push({ to, url }) }
  const missing = (await post(null, address, { email: 'nobody@college.edu' }).expect(202)).body
  const getLink = async () => {
    const count = mail.length
    const answer = (await post(null, address, { email }).expect(202)).body
    assert.deepEqual(answer, missing)
    for (let i = 0; i < 100 && mail.length === count; i++) await wait(15)
    assert.equal(mail.length, count + 1)
    const sent = mail.at(-1)
    assert.equal(sent.to, email)
    assert.match(sent.url, /^http:\/\/localhost:5173\/reset-password#[0-9a-f]{64}$/)
    return sent.url.split('#')[1]
  }
  const secret = 'changed password #2'
  const old = await getLink()
  assert.doesNotMatch(JSON.stringify((await get('first', '/auth/me')).body), /resetHash|resetUntil/)
  await User.updateOne({ email }, { $set: { resetUntil: new Date(1) } })
  await post(null, reset, { token: old, password: secret }).expect(400)
  const token = await getLink()
  await post(null, reset, { token, password: 'short' }).expect(400)
  const second = (await post(null, '/auth/login', { email, password }).expect(200)).headers[
    'set-cookie'
  ][0].split(';')[0]
  const attempts = await Promise.all([1, 2].map(() => post(null, reset, { token, password: secret })))
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400])
  await post(null, reset, { token, password: secret }).expect(400)
  await get('first', '/auth/me').expect(401)
  await call.get('/api/auth/me').set('Cookie', second).expect(401)
  await post(null, '/auth/login', { email, password }).expect(401)
  await post(null, '/auth/login', { email, password: secret }).expect(200)
})

test('production recovery uses SMTP with TLS, never the local file', async (t) => {
  const { resetDelivery } = await import('../services/resetMail.js')
  const { default: mail } = await import('nodemailer')
  const settings = {
    NODE_ENV: 'production',
    LOCAL_RESET_PREVIEW: '1',
    BIND_HOST: '127.0.0.1',
    APP_ORIGIN: 'http://localhost:4100',
  }
  assert.equal(resetDelivery(settings), null)
  const messages = []
  t.mock.method(mail, 'createTransport', (options) => ({
    sendMail: async (data) => messages.push({ options, data }),
  }))
  for (const port of [465, 587]) {
    const smtp = resetDelivery({
      ...settings,
      SMTP_HOST: 'mail.example.edu',
      SMTP_PORT: port,
      SMTP_FROM: 'admin@example.edu',
      SMTP_USER: 'test',
      SMTP_PASS: 'test',
    })
    await smtp.send('owner@example.edu', 'https://app.example.edu/reset-password#example')
    const { options, data } = messages.at(-1)
    assert.equal(options.requireTLS, true)
    assert.equal(options.secure, port === 465)
    assert.equal(data.to, 'owner@example.edu')
    assert.match(data.text, /reset-password#example/)
  }
})

test('recovery uses the configured public HTTPS domain for new links', async (t) => {
  const { config } = await import('../config.js')
  const oldOrigin = config.APP_ORIGIN,
    previous = testApp.locals.resetMail
  t.after(() => {
    config.APP_ORIGIN = oldOrigin
    testApp.locals.resetMail = previous
  })
  const origin = 'https://projects.example.edu'
  config.APP_ORIGIN = origin
  let sent
  testApp.locals.resetMail = {
    send: async (to, url) => {
      sent = { to, url }
    },
  }
  await post(null, '/auth/forgot-password', { email: 't2@example.edu' })
    .set('Origin', origin)
    .set('X-Forwarded-Host', 'localhost:4100')
    .expect(202)
  const { setTimeout: wait } = await import('node:timers/promises')
  for (let i = 0; i < 100 && !sent; i++) await wait(15)
  assert.equal(sent?.to, 't2@example.edu')
  const address = new URL(sent.url)
  assert.equal(address.origin, origin)
  assert.equal(address.pathname, '/reset-password')
  assert.match(address.hash, /^#[0-9a-f]{64}$/)
})
