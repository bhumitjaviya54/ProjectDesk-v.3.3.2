import { parse } from 'cookie'
import { createHash } from 'node:crypto'
import { config, prod } from '../config.js'
import { Session } from '../models/index.js'
import { ensure } from '../utils/http.js'
export const cookieName = prod ? '__Host-projectdesk' : 'projectdesk'
export const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: prod || config.APP_ORIGIN.startsWith('https:'),
  path: '/',
}
export const digest = (value) => createHash('sha256').update(value).digest('hex')
export async function lookup(raw) {
  const token = parse(raw || '')[cookieName]
  if (!token) return null
  const session = await Session.findOne({
    digest: digest(token),
    expiresAt: { $gt: new Date() },
  }).populate('user')
  return session?.user?.active ? session : null
}
export async function auth(req, res, next) {
  req.session = await lookup(req.headers.cookie)
  ensure(req.session, 401, 'Sign in to continue.')
  ensure(req.session.user, 403, 'A college account is required.')
  req.user = req.session.user
  const expected = req.get('X-Account')
  ensure(!expected || expected === String(req.user._id), 401, 'Account changed. Reload this page.')
  next()
}
export const only =
  (...roles) =>
  (req, res, next) => {
    ensure(roles.includes(req.user.role), 403, 'You do not have permission for this action.')
    next()
  }
export function guard(req, res, next) {
  res.set('Cache-Control', 'no-store')
  if (!['GET', 'HEAD'].includes(req.method)) {
    ensure(
      req.get('X-ProjectDesk') === '1' &&
        (!req.get('origin') || req.get('origin') === config.APP_ORIGIN),
      403,
      'Request origin or header invalid.'
    )
  }
  next()
}
