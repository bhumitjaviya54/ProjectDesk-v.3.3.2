import mongoose from 'mongoose'
import { connect, User } from '../models/index.js'
import { config, prod } from '../config.js'

// Reuse a single connection pool and a single initialization per warm function instance.
let opening
export function database() {
  if (!opening) {
    opening = (async () => {
      try {
        await connect(config.MONGO_URI, 8)
        if (prod && (await User.exists({ email: /@campus\.test$/i })))
          throw Error('Use a clean production database.')
      } catch (error) {
        await mongoose.disconnect().catch(() => {})
        opening = undefined
        console.error(
          'Database startup failed. Verify Atlas access, credentials and database name.',
          error.name
        )
        throw Object.assign(Error('Database unavailable.'), { status: 503 })
      }
    })()
  }
  return opening
}

export function cloudRoute(req, res, next) {
  const url = new URL(req.url, 'https://projectdesk.invalid')
  const query = Object.getOwnPropertyDescriptor(req, 'query')
  const route = url.searchParams.get('__pd') || (query && req.query?.__pd)
  if (query?.configurable) delete req.query
  // Vercel also adds each named rewrite capture as a query field.
  for (const param of ['__pd', 'path', 'check']) url.searchParams.delete(param)
  let path = url.pathname
  // Depending on the runtime, the function sees the original path or its internal destination.
  if (path === '/api/desk' || path === '/api/desk/' || path === '/') path = '/' + (route || '')
  if (!/^\/(?:api\/[a-zA-Z0-9_/-]+|health\/(?:live|ready))$/.test(path) || path === '/api/desk') {
    return res.status(404).json({ error: { message: 'Endpoint unavailable.' } })
  }
  req.url = path + url.search
  next()
}
