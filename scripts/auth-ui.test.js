import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { JSDOM, CookieJar } from 'jsdom'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { User, connect } from '../server/models/index.js'

// Exercise the compiled React forms against real HTTP endpoints and an isolated replica set.
test('registration, login, profile gallery, password recovery and session handling', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'pd-ui-'))
  const db = await MongoMemoryReplSet.create({
    binary: { version: '7.0.24' },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ args: process.platform === 'win32' ? [] : ['--nounixsocket'] }],
  })
  const windows = []
  let io
  t.after(async () => {
    windows.forEach((w) => w.close())
    if (io) await new Promise((resolve) => io.close(resolve))
    await mongoose.disconnect()
    await db.stop()
    await rm(dir, { recursive: true, force: true })
  })
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGO_URI: db.getUri('ui'),
    MONGO_URI_FILE: '',
    GOOGLE_CLIENT_ID: '',
    UPLOAD_DIR: dir,
    APP_ORIGIN: 'http://127.0.0.1',
  })
  const { config } = await import('../server/config.js')
  const { build } = await import('../server/app.js')
  await connect(config.MONGO_URI)
  const app = build()
  let resetUrl
  app.app.locals.resetMail = {
    send: async (to, url) => {
      resetUrl = url
    },
  }
  io = app.io
  app.server.listen(0, '127.0.0.1')
  await once(app.server, 'listening')
  const origin = (config.APP_ORIGIN = 'http://127.0.0.1:' + app.server.address().port)
  for (const path of ['/', '/login', '/register']) {
    const response = await fetch(origin + path)
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer-when-downgrade')
    assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups')
  }
  assert.equal(
    (await fetch(origin + '/api/public/config')).headers.get('referrer-policy'),
    'no-referrer'
  )
  config.APP_ORIGIN = 'https://projects.example.edu'
  assert.equal(
    (await fetch(origin + '/login')).headers.get('referrer-policy'),
    'strict-origin-when-cross-origin'
  )
  config.APP_ORIGIN = origin
  const html = await (await fetch(origin + '/')).text()
  const bundle = await readFile('dist' + html.match(/src="(\/assets\/[^"]+\.js)"/)[1], 'utf8')
  const cookies = new CookieJar()
  let w
  const open = (path, jar = cookies, setup) => {
    w = new JSDOM(html, {
      url: origin + path,
      cookieJar: jar,
      runScripts: 'outside-only',
      pretendToBeVisual: true,
    }).window
    windows.push(w)
    w.TextEncoder = TextEncoder
    w.TextDecoder = TextDecoder
    w.scrollTo = () => {}
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false
    }
    setup?.(w)
    w.eval(bundle)
  }
  const el = (s) => w.document.querySelector(s)
  const text = () => w.document.body.textContent
  async function until(fn) {
    for (let i = 0; i < 400; i++) {
      if (fn()) return
      await wait(25)
    }
    assert.fail('Timed out at ' + w.location.pathname + ' ' + text().slice(0, 380))
  }
  const fill = (data) => {
    for (const [field, value] of Object.entries(data)) el('input[name="' + field + '"]').value = value
    el('button[type="submit"]').click()
  }
  const email = 'Student@college.edu',
    password = 'My chosen Password!'
  const register = { name: 'New Student', email, password, confirm: password }
  open('/')
  await until(() => el('a[href="/register"]'))
  for (const page of ['login', 'register']) {
    if (page === 'register') el('a[href="/register"]').click()
    await until(() => page === 'login' || el('input[name="confirm"]'))
    assert.equal(el('.orLine').textContent, 'OR')
    assert.match(el('.googleBlock').textContent, /Continue with Google/)
    assert.equal(el('input[type="file"]'), null)
  }
  fill({ ...register, confirm: password + 'x' })
  await until(() => text().includes('passwords do not match'))
  fill(register)
  await until(() => w.location.pathname === '/login' && text().includes('Registration successful'))
  assert.equal(el('[name="email"]').value, email.toLowerCase())
  assert.equal(el('[name="password"]').value, '')
  el('a[href="/register"]').click()
  await until(() => el('[name="confirm"]'))
  fill({ ...register, password: 'New password2', confirm: 'New password2' })
  await until(() => w.location.pathname === '/login' && text().includes('You are already Registered'))
  fill({ password: 'New password2' })
  await until(() => text().includes('Incorrect email or password.'))
  assert.equal(w.location.pathname, '/login')
  fill({ password })
  await until(() => text().includes('Start your final year project'))
  assert.equal(w.location.pathname, '/student/dashboard')
  assert.equal(el('[role="alert"]'), null)
  assert.equal(w.document.cookie, '')
  assert.ok(cookies.getCookiesSync(origin).some((c) => c.httpOnly && c.key === 'projectdesk'))
  w.close()
  const picture = 'https://lh3.googleusercontent.com/a-/ui-photo'
  await User.updateOne(
    { email: email.toLowerCase() },
    { $set: { googleSub: 'ui-user', googlePicture: picture } }
  )
  open('/student/dashboard')
  await until(() => text().includes('Start your final year project'))
  assert.equal(el('aside a[href$="/profile"]'), null)
  assert.equal(w.document.querySelectorAll('a[href$="/profile"]').length, 1)
  el('header a[aria-label="My profile"]').click()
  await until(() => w.location.pathname === '/student/profile')
  assert.equal(el('.dropdown'), null)
  await until(() => el('.photoGrid'))
  assert.equal(el('header .row b').textContent, 'My profile')
  assert.equal(el('.photoGrid').children.length, 4)
  assert.equal(el('#google .connection').textContent, 'Connected')
  assert.equal(el('header img.avatar').src, picture)
  assert.equal(el('.identity img.avatar').src, picture)
  assert.equal(el('.identity img.avatar').getAttribute('referrerpolicy'), 'no-referrer')
  el('.identity img.avatar').dispatchEvent(new w.Event('error'))
  await until(() => el('.identity span.avatar') !== null)
  assert.equal(el('#password [name="current"]').type, 'password')
  const file = el('input[type="file"]')
  const { default: sharp } = await import('sharp')
  const png = await sharp({ create: { width: 20, height: 30, channels: 3, background: '#123456' } })
    .png()
    .toBuffer()
  const files = [1, 2, 3, 4].map((i) => new w.File([png], i + '.png', { type: 'image/png' }))
  Object.defineProperty(file, 'files', { value: files })
  file.dispatchEvent(new w.Event('change', { bubbles: true }))
  await until(
    () => w.document.querySelectorAll('.photoSlot').length === 4 && !el('.removePhoto').disabled
  )
  const previous = el('header img.avatar').src
  assert.ok(previous.startsWith(origin + '/api/profile/photos/'))
  assert.equal(el('.identity img.avatar').src, previous)
  el('.otherPhoto').click()
  await until(() => el('header img.avatar').src !== previous)
  el('input[name="name"]').value = 'New Name'
  el('.settingsCard form .primary').click()
  await until(() => el('.identity h2').textContent === 'New Name')
  for (const role of ['teacher', 'admin', 'student']) {
    w.close()
    await User.updateOne({ email: email.toLowerCase() }, { $set: { role } })
    open('/' + role + '/dashboard')
    await until(() => el('header a[aria-label="My profile"]'))
    assert.equal(el('aside a[href$="/profile"]'), null)
    el('header a[aria-label="My profile"]').click()
    await until(() => el('.photoGrid'))
    assert.equal(w.location.pathname, '/' + role + '/profile')
    assert.equal(el('.dropdown'), null)
    assert.equal(el('header img.avatar').src, el('.identity img.avatar').src)
    assert.ok(el('.profileActions button'))
  }
  el('.profileActions button').click()
  await until(() => w.location.pathname === '/login' && el('form'))
  assert.equal(el('[role="alert"]'), null)
  assert.equal(cookies.getCookiesSync(origin).length, 0)
  w.close()
  const blocked = new CookieJar()
  blocked.setCookieSync = () => undefined
  open('/login', blocked)
  await until(() => el('form'))
  fill({ email, password })
  await until(() => text().includes('Allow cookies for this site'))
  assert.equal(w.location.pathname, '/login')
  w.close()
  open('/login')
  await until(() => el('a[href="/forgot-password"]'))
  el('a[href="/forgot-password"]').click()
  await until(() => el('.recoveryPage input'))
  el('input[name="email"]').value = email
  el('.recoveryPage .primary').click()
  await until(() => resetUrl && text().includes('Check your inbox'))
  w.close()
  open(resetUrl.slice(origin.length))
  await until(() => el('input[name="confirm"]') && !w.location.hash)
  const nextPassword = 'A fresh password 75!'
  el('input[name="password"]').value = nextPassword
  el('input[name="confirm"]').value = nextPassword
  el('.recoveryPage .primary').click()
  await until(() => text().includes('Password reset successful'))
  fill({ email, password: nextPassword })
  await until(() => el('a[href="/student/profile"]'))
  el('a[href="/student/profile"]').click()
  await until(() => el('#password input'))
  assert.equal(w.document.querySelectorAll('.photoSlot').length, 4)
  el('.removePhoto').click()
  await until(() => el('dialog .danger'))
  el('dialog .danger').click()
  await until(() => w.document.querySelectorAll('.photoSlot').length === 3)
  el('#password [name="current"]').value = nextPassword
  el('#password [name="password"]').value = password
  el('#password [name="confirm"]').value = password
  el('#password .primary').click()
  await until(() => text().includes('Password updated.'))
  assert.equal(w.location.pathname, '/login')
  w.close()
  // Only simulate the provider button. Server tests cover the signed credentials.
  config.GOOGLE_CLIENT_ID = '123-test.apps.googleusercontent.com'
  const labels = []
  open('/login', new CookieJar(), (win) => {
    win.google = {
      accounts: {
        id: {
          initialize({ nonce, client_id }) {
            assert.ok(nonce)
            assert.equal(client_id, config.GOOGLE_CLIENT_ID)
          },
          renderButton(div, options) {
            labels.push(options.text)
            div.textContent = 'Google control'
          },
        },
      },
    }
  })
  await until(() => labels.length === 1)
  el('a[href="/register"]').click()
  await until(() => labels.length === 2)
  assert.deepEqual(labels, ['continue_with', 'continue_with'])
})

test('a late unauthorized response cannot expire a newer session', async (t) => {
  const { api, setAccount } = await import('../client/src/api.js')
  const requests = []
  const target = new EventTarget()
  let expired = 0
  target.addEventListener('expired', () => expired++)
  globalThis.window = target
  globalThis.XMLHttpRequest = class {
    open() {}
    setRequestHeader() {}
    send() {
      requests.push(this)
    }
  }
  t.after(() => {
    delete globalThis.window
    delete globalThis.XMLHttpRequest
  })
  function rejectRequest() {
    const xhr = requests.shift()
    xhr.status = 401
    xhr.response = { error: { message: 'Expired' } }
    xhr.onload()
  }
  setAccount('first')
  const old = api('/projects')
  setAccount(null)
  setAccount('first')
  rejectRequest()
  await assert.rejects(old, /Expired/)
  assert.equal(expired, 0)
  const current = api('/projects')
  rejectRequest()
  await assert.rejects(current, /Expired/)
  assert.equal(expired, 1)
})
