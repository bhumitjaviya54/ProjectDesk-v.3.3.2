import { randomBytes } from 'node:crypto'
import { Audit } from '../models/index.js'
import { page, parameters, names } from '../services/paging.js'
import { record } from '../services/audit.js'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { z } from 'zod'
import { User, Project, Session, SupervisionRequest, Notification } from '../models/index.js'
import { id, line, ensure, send } from '../utils/http.js'
import { change, person } from '../services/workflow.js'
import { cookieOptions, cookieName, digest } from '../middleware/auth.js'
import { config } from '../config.js'
const email = z.string().trim().toLowerCase().pipe(z.email().max(254))
export const password = z
  .string()
  .min(12)
  .refine((s) => Buffer.byteLength(s) <= 72, 'Use at most 72 UTF-8 bytes.')
const fields = { name: line(90), email, department: z.string().trim().max(100).default(''), password }
const fallback = await bcrypt.hash(randomBytes(24).toString('hex'), 12)
const profile = (user) => ({ user, maxFileMB: config.MAX_FILE_MB, externalScan: config.externalScan })
const duplicate = 'You are already Registered'
export async function registerStudent({
  email: address,
  name,
  googleSub,
  googlePicture,
  password: plain,
}) {
  const normalized = email.parse(address)
  ensure(!normalized.endsWith('@campus.test'), 400, 'Use your personal, work or college email.')
  ensure(!(await User.exists({ email: normalized })), 409, duplicate)
  const passwordHash = await bcrypt.hash(plain ?? randomBytes(36).toString('hex'), 12)
  try {
    await mongoose.connection.transaction(async () => {
      const user = await User.create({
        name: line(90).parse(name),
        email: normalized,
        passwordHash,
        role: 'student',
        googleOnly: !!googleSub,
        googleSub,
        googlePicture,
      })
      await record(user, 'account.registered')
    })
  } catch (error) {
    if (error.code === 11000) ensure(false, 409, duplicate)
    throw error
  }
  return { email: normalized }
}
export async function register(req, res) {
  const data = z.strictObject({ name: line(90), email, password }).parse(req.body)
  send(res, await registerStudent(data), 201)
}
export async function login(req, res) {
  const input = z.strictObject({ email, password: z.string().min(1).max(1024) }).parse(req.body)
  const account = await User.findOne({ email: input.email, active: true }).select('+passwordHash')
  // Never trim or truncate credentials. Bcrypt only uses the first 72 bytes.
  const valid =
    Buffer.byteLength(input.password) <= 72 &&
    (await bcrypt.compare(input.password, account?.passwordHash || fallback))
  ensure(account && !account.googleOnly && valid, 401, 'Incorrect email or password.')
  const token = randomBytes(32).toString('hex')
  const user = await mongoose.connection.transaction(async () => {
    // Serialize login with password resets and deactivation, even during bcrypt comparison.
    const current = await User.findOneAndUpdate(
      { _id: account._id, email: input.email, active: true, passwordHash: account.passwordHash },
      { $inc: { revision: 1 } },
      { timestamps: false, returnDocument: 'after' }
    ).select(person + ' googleOnly')
    ensure(current, 401, 'Account details changed. Sign in again.')
    await Session.create({
      user: current._id,
      digest: digest(token),
      expiresAt: new Date(Date.now() + config.ttl),
    })
    await record(current, 'session.login')
    return current
  })
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: config.ttl })
  send(res, profile(user))
}
export const me = (req, res) => send(res, profile(req.user))
export async function logout(req, res) {
  await Session.deleteOne({ _id: req.session._id })
  req.app.locals.io.in('session:' + req.session._id).disconnectSockets(true)
  res.clearCookie(cookieName, cookieOptions)
  send(res, null)
}
export async function users(req, res) {
  const p = parameters(req, {
    role: z.enum(['student', 'teacher']).optional(),
    active: z.enum(['active', 'inactive']).optional(),
  })
  const filter =
    req.user.role === 'student'
      ? { role: 'teacher', active: true }
      : { role: p.role || { $in: ['student', 'teacher'] } }
  if (req.user.role === 'admin' && p.active) filter.active = p.active === 'active'
  if (p.regex) filter.$or = [{ name: p.regex }, { email: p.regex }, { department: p.regex }]
  return page(res, User.find(filter).select(person).sort({ name: 1, _id: 1 }), p)
}
export async function changePassword(req, res) {
  const data = z.strictObject({ current: z.string().min(1).max(128), password }).parse(req.body)
  const user = await User.findById(req.user._id).select('+passwordHash')
  ensure(
    Buffer.byteLength(data.current) <= 72 && (await bcrypt.compare(data.current, user.passwordHash)),
    400,
    'Current password is incorrect.'
  )
  ensure(data.current !== data.password, 400, 'Choose a different password.')
  const hash = await bcrypt.hash(data.password, 12)
  await mongoose.connection.transaction(async () => {
    const updated = await User.updateOne(
      { _id: user._id, active: true, passwordHash: user.passwordHash },
      { $set: { passwordHash: hash }, $unset: { resetHash: 1, resetUntil: 1 }, $inc: { revision: 1 } }
    )
    ensure(updated.modifiedCount === 1, 409, 'Account changed. Sign in again.')
    ensure(
      await Session.exists({ _id: req.session._id, expiresAt: { $gt: new Date() } }),
      401,
      'Sign in again.'
    )
    await Session.deleteMany({ user: user._id })
    await record(user, 'password.changed')
  })
  res.clearCookie(cookieName, cookieOptions)
  send(res, null)
  req.app.locals.io.in('user:' + user._id).disconnectSockets(true)
}
export async function audit(req, res) {
  const p = parameters(req)
  const filter = p.regex
    ? { $or: [{ event: p.regex }, { target: p.regex }, { actor: { $in: await names(p.regex) } }] }
    : {}
  return page(res, Audit.find(filter).populate('actor', 'name role').sort({ createdAt: -1, _id: -1 }), p)
}
export async function teacherStats(req, res) {
  const supervisor = req.user._id
  const [projects, pending, started, completed] = await Promise.all([
    Project.countDocuments({ supervisor }),
    SupervisionRequest.countDocuments({ teacher: supervisor, status: 'pending' }),
    Project.countDocuments({ supervisor, status: 'in_progress' }),
    Project.countDocuments({ supervisor, status: 'completed' }),
  ])
  send(res, { projects, pending, started, completed })
}
export async function createUser(req, res) {
  const { password: plain, ...account } = z
    .strictObject({ ...fields, role: z.enum(['student', 'teacher']) })
    .parse(req.body)
  const passwordHash = await bcrypt.hash(plain, 12)
  const user = await change(req, async () => User.create({ ...account, passwordHash }))
  send(res, await User.findById(user._id), 201)
}
export async function editUser(req, res) {
  const input = z
    .strictObject({ ...fields, department: z.string().trim().max(100), active: z.boolean() })
    .partial()
    .parse(req.body)
  ensure(Object.keys(input).length, 400, 'Supply at least one change.')
  const key = id.parse(req.params.id)
  const hash = input.password ? await bcrypt.hash(input.password, 12) : null
  delete input.password
  const invalidate = hash || input.active === false || input.email
  await change(req, async ({ notify }) => {
    const user = await User.findOne({ _id: key, role: { $ne: 'admin' } }).select(
      '+revision +googleSub +googlePicture'
    )
    ensure(user, 404, 'Account unavailable.')
    if (input.active === false && user.role === 'teacher') {
      ensure(
        !(await Project.exists({ supervisor: key })),
        409,
        'Reassign or remove supervised projects before deactivation.'
      )
      for (const item of await SupervisionRequest.find({ teacher: key, status: 'pending' })) {
        item.status = 'cancelled'
        await item.save()
        await notify(
          item.student,
          'request',
          'Teacher unavailable. Choose another supervisor.',
          item.project
        )
      }
    }
    if (hash) {
      user.passwordHash = hash
      user.googleOnly = false
    }
    ensure(
      !user.googleOnly || !input.email || input.email === user.email,
      400,
      'Set a password when changing a Google-only address.'
    )
    if (hash || (input.email && input.email !== user.email)) {
      user.googleSub = undefined
      user.googlePicture = undefined
    }
    if (invalidate) await User.updateOne({ _id: key }, { $unset: { resetHash: 1, resetUntil: 1 } })
    Object.assign(user, input)
    user.revision++
    await user.save()
    if (invalidate) await Session.deleteMany({ user: key })
  })
  if (invalidate) req.app.locals.io.in('user:' + key).disconnectSockets(true)
  send(res, await User.findById(key))
}
export async function stats(req, res) {
  const [students, teachers, projects, pending] = await Promise.all([
    User.countDocuments({ role: 'student' }),
    User.countDocuments({ role: 'teacher' }),
    Project.countDocuments(),
    Project.countDocuments({ approval: 'pending' }),
  ])
  send(res, { students, teachers, projects, pending })
}
export async function notifications(req, res) {
  const recipient = req.user._id
  const p = parameters(req)
  const unread = await Notification.countDocuments({ recipient, read: false })
  return page(res, Notification.find({ recipient }).sort({ createdAt: -1, _id: -1 }), p, { unread })
}
export async function read(req, res) {
  const filter = { recipient: req.user._id, read: false }
  if (req.params.id !== 'all') filter._id = id.parse(req.params.id)
  await Notification.updateMany(filter, { $set: { read: true } })
  req.app.locals.io.to('user:' + req.user._id).emit('notification')
  send(res, null)
}
