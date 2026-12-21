import mongoose from 'mongoose'
import { once } from 'node:events'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { User, Project, Notification, Session, connect } from '../server/models/index.js'
const dir = await mkdtemp(join(tmpdir(), 'projectdesk-bench-'))
const db = await MongoMemoryReplSet.create({
  binary: { version: '7.0.24' },
  replSet: { count: 1, storageEngine: 'wiredTiger' },
  instanceOpts: [{ args: process.platform === 'win32' ? [] : ['--nounixsocket'] }],
})
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGO_URI: db.getUri('benchmark'),
  APP_ORIGIN: 'http://localhost:5173',
  UPLOAD_DIR: dir,
  DOTENV_CONFIG_PATH: 'none',
})
delete process.env.MONGO_URI_FILE
const { build } = await import('../server/app.js')
const { digest, cookieName } = await import('../server/middleware/auth.js')
const { server, io } = build()
const students = 2000,
  concurrency = 8,
  repeats = 30
try {
  await connect(db.getUri('benchmark'))
  const actors = await User.insertMany(
    Array.from({ length: students + concurrency }, (_, i) => ({
      name: 'Member ' + i,
      email: 'member' + i + '@example.edu',
      passwordHash: 'disabled',
      role: i < students ? 'student' : 'admin',
    }))
  )
  await Project.insertMany(
    actors
      .slice(0, students)
      .map((student, i) => ({
        student: student._id,
        title: 'Department project ' + i,
        description: 'Project description '.repeat(25),
        objectives: 'Review',
        technologies: ['React'],
        approval: i % 3 ? 'approved' : 'pending',
      }))
  )
  const admins = actors.slice(students)
  const tokens = admins.map(() => randomBytes(32).toString('hex'))
  await Session.insertMany(
    admins.map((a, i) => ({
      user: a._id,
      digest: digest(tokens[i]),
      expiresAt: new Date(Date.now() + 600000),
    }))
  )
  await Notification.insertMany(
    admins.flatMap((a) =>
      Array.from({ length: 100 }, () => ({
        recipient: a._id,
        kind: 'proposal',
        message: 'Proposal submitted',
      }))
    )
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/api'
  const paths = [
    '/projects?limit=5',
    '/users?role=student&page=10',
    '/projects?approval=pending&page=2',
    '/notifications?limit=3',
    '/stats',
    '/projects?q=Member%20123',
  ]
  let failures = 0
  const times = []
  async function visit(i, n, measure) {
    const start = performance.now()
    const r = await fetch(base + paths[(i + n) % paths.length], {
      headers: { cookie: cookieName + '=' + tokens[i] },
    })
    const body = await r.json()
    if (!r.ok || !body.data || body.data.items?.length === 0) failures++
    if (measure) times.push(performance.now() - start)
  }
  for (let i = 0; i < paths.length; i++) await visit(0, i, false)
  const start = performance.now()
  await Promise.all(
    tokens.map(async (_, i) => {
      for (let n = 0; n < repeats; n++) await visit(i, n, true)
    })
  )
  const seconds = (performance.now() - start) / 1000
  times.sort((a, b) => a - b)
  const percentile = (p) => Math.round(times[Math.ceil(times.length * p) - 1])
  console.log(
    JSON.stringify({
      students,
      concurrency,
      requests: times.length,
      failures,
      perSecond: Number((times.length / seconds).toFixed(1)),
      medianMs: percentile(0.5),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
    })
  )
  if (failures) process.exitCode = 1
} finally {
  await new Promise((r) => io.close(r))
  await mongoose.disconnect()
  await db.stop()
  await rm(dir, { recursive: true, force: true })
}
