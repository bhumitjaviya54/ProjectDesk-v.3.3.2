import mongoose from 'mongoose'
import { randomBytes } from 'node:crypto'
import { parse } from 'cookie'
import { z } from 'zod'
import { Challenge, Session, User } from '../models/index.js'
import { config, prod } from '../config.js'
import { person } from '../services/workflow.js'
import { verifyGoogle } from '../services/google.js'
import { record } from '../services/audit.js'
import { cookieName, cookieOptions, digest } from '../middleware/auth.js'
import { ensure, send, line } from '../utils/http.js'
import * as accounts from './accounts.js'
const challengeName = prod ? '__Host-pdnonce' : 'pdnonce'
const random = () => randomBytes(32).toString('hex')
export async function nonce(req, res) {
  ensure(config.GOOGLE_CLIENT_ID, 404, 'Google sign-in is not configured.')
  const nonce = random()
  await Challenge.create({ digest: digest(nonce), expiresAt: new Date(Date.now() + 300000) })
  res.cookie(challengeName, nonce, { ...cookieOptions, maxAge: 300000 })
  send(res, { nonce })
}
async function identity(req, res) {
  const { credential } = z.strictObject({ credential: line(8192) }).parse(req.body)
  const nonce = parse(req.headers.cookie || '')[challengeName]
  res.clearCookie(challengeName, cookieOptions)
  ensure(
    config.GOOGLE_CLIENT_ID &&
    nonce &&
    (await Challenge.findOneAndDelete({ digest: digest(nonce), expiresAt: { $gt: new Date() } })),
    401,
    'Sign-in expired. Please retry.'
  )
  try {
    return await verifyGoogle(credential, config.GOOGLE_CLIENT_ID, nonce)
  } catch {
    ensure(false, 401, 'Google could not verify this sign-in. Please retry.')
  }
}
export async function googleRegister(req, res) {
  const { email, sub, name, picture } = await identity(req, res)
  send(res, await accounts.registerStudent({ name, email, googleSub: sub, googlePicture: picture }), 201)
}
export async function google(req, res) {
  const { email, sub, picture } = await identity(req, res)
  const raw = random()
  const fields = { digest: digest(raw), expiresAt: new Date(Date.now() + config.ttl) }
  const result = await mongoose.connection.transaction(async () => {
    const member = await User.findOneAndUpdate(
      { googleSub: sub },
      { $inc: { revision: 1 }, ...pictureUpdate(picture) },
      { timestamps: false, returnDocument: 'after' }
    ).select(person + ' googleOnly')
    if (member) {
      ensure(
        member.active && email === member.email,
        403,
        'Sign in with your college password or contact your administrator.'
      )
      await Session.create({ ...fields, user: member._id })
      await record(member, 'session.google')
      return { user: member, maxFileMB: config.MAX_FILE_MB, externalScan: config.externalScan }
    }
    ensure(
      false,
      403,
      'Register with Google first. If you already use a password, log in and connect Google from your profile.'
    )
  })
  res.cookie(cookieName, raw, { ...cookieOptions, maxAge: config.ttl })
  send(res, result)
}
function pictureUpdate(picture) {
  // Google can omit the optional picture claim. Keep the last verified picture in that case.
  return picture ? { $set: { googlePicture: picture } } : {}
}
async function changeLink(req, res, identity) {
  await mongoose.connection.transaction(async () => {
    const user = await User.findOneAndUpdate(
      { _id: req.user._id, active: true, email: req.user.email },
      identity
        ? {
          $set: { googleSub: identity.sub, googlePicture: identity.picture ?? null },
          $inc: { revision: 1 },
        }
        : { $unset: { googleSub: 1, googlePicture: 1 }, $inc: { revision: 1 } }
    )
    ensure(
      user && (await Session.exists({ _id: req.session._id, expiresAt: { $gt: new Date() } })),
      401,
      'Sign in again.'
    )
    await Session.deleteMany({ user: user._id, _id: { $ne: req.session._id } })
    await record(user, identity ? 'google.linked' : 'google.unlinked')
  })
  req.app.locals.io
    .in('user:' + req.user._id)
    .except('session:' + req.session._id)
    .disconnectSockets(true)
  send(res, null)
}
export async function link(req, res) {
  const verified = await identity(req, res)
  ensure(
    verified.email === req.user.email,
    403,
    'Choose the Google account matching your college email.'
  )
  return changeLink(req, res, verified)
}
export async function unlink(req, res) {
  ensure(!req.user.googleOnly, 403, 'Set a password before removing your only sign-in method.')
  return changeLink(req, res, null)
}
