import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { User, Session } from '../models/index.js'
import { config } from '../config.js'
import { password } from './accounts.js'
import { digest } from '../middleware/auth.js'
import { record } from '../services/audit.js'
import { ensure, send } from '../utils/http.js'

async function issue(email, delivery) {
  const token = randomBytes(32).toString('hex')
  const resetHash = digest(token)
  const user = await User.findOneAndUpdate(
    { email, active: true },
    { $set: { resetHash, resetUntil: new Date(Date.now() + 15 * 60000) } },
    { timestamps: false }
  ).select('_id')
  if (!user) return
  try {
    await delivery.send(email, config.APP_ORIGIN + '/reset-password#' + token)
  } catch {
    await User.updateOne(
      { _id: user._id, resetHash },
      { $unset: { resetHash: 1, resetUntil: 1 } },
      { timestamps: false }
    )
    throw Error('Mail delivery failed')
  }
}
export async function forgot(req, res) {
  const { email } = z
    .strictObject({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) })
    .parse(req.body)
  const delivery = req.app.locals.resetMail
  ensure(delivery, 409, 'Email recovery is unavailable. Please contact your administrator.')
  // Respond without waiting for the account lookup or mail delivery. Never include the link in HTTP responses or logs.
  const pending = issue(email, delivery).catch(() =>
    console.error('Could not send password reset. Check database and mail configuration.')
  )
  req.app.locals.background?.(pending)
  send(res, { preview: !!delivery.preview }, 202)
}
export async function reset(req, res) {
  const data = z
    .strictObject({ token: z.string().regex(/^[0-9a-f]{64}$/, 'Invalid reset link.'), password })
    .parse(req.body)
  const resetHash = digest(data.token)
  const query = () => ({ resetHash, active: true, resetUntil: { $gt: new Date() } })
  const error = 'This reset link has expired or already been used. Request a new one.'
  ensure(await User.exists(query()), 400, error)
  const passwordHash = await bcrypt.hash(data.password, 12)
  const owner = await mongoose.connection.transaction(async () => {
    const user = await User.findOneAndUpdate(query(), {
      $set: { passwordHash, googleOnly: false },
      $unset: { resetHash: 1, resetUntil: 1 },
      $inc: { revision: 1 },
    })
    ensure(user, 400, error)
    await Session.deleteMany({ user: user._id })
    await record(user, 'password.recovered')
    return user.id
  })
  req.app.locals.io.in('user:' + owner).disconnectSockets(true)
  send(res, null)
}
