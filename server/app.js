import { resetDelivery } from './services/resetMail.js'
import express from 'express'
import helmet from 'helmet'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { access, constants, statfs } from 'node:fs/promises'
import { Server } from 'socket.io'
import mongoose from 'mongoose'
import { resolve } from 'node:path'
import { config, prod } from './config.js'
import { lookup, guard } from './middleware/auth.js'
import { errorHandler } from './utils/http.js'
import { clamCommand } from './services/scanner.js'
import api from './routes/index.js'
async function ready(req, res) {
  res.set('Cache-Control', 'no-store')
  try {
    if (mongoose.connection.readyState !== 1) throw Error()
    if (config.cloud) {
      await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2500 })
      // Do not spend a paid scan or send test documents on public health requests.
      if (config.externalScan)
        return res.json({ ready: true, database: true, uploads: true, scanner: 'configured-unverified' })
      if (!config.CLAMD_HOST || (await clamCommand(null).catch(() => null)) !== 'PONG')
        return res.status(503).json({ ready: false, database: true, uploads: false })
      return res.json({ ready: true, database: true, uploads: true })
    }
    const [, , disk, scanner] = await Promise.all([
      mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2500 }),
      access(config.dir, constants.R_OK | constants.W_OK),
      statfs(config.dir),
      config.CLAMD_HOST ? clamCommand(null) : 'PONG',
    ])
    if (scanner !== 'PONG' || disk.bavail * disk.bsize < config.maxBytes * 2) throw Error()
    res.json({ ready: true })
  } catch {
    res.status(503).json({ ready: false })
  }
}
export function build({ database, cloudRoute } = {}) {
  const app = express()
  if (config.TRUST_PROXY_HOPS) app.set('trust proxy', config.TRUST_PROXY_HOPS)
  const server = createServer({ requestTimeout: 90000, headersTimeout: 15000 }, app)
  const io = new Server(server, {
    serveClient: false,
    maxHttpBufferSize: 4096,
    connectTimeout: 10000,
    allowRequest: (req, done) =>
      done(null, !req.headers.origin || req.headers.origin === config.APP_ORIGIN),
  })
  app.locals.io = io
  app.locals.resetMail = resetDelivery()
  io.use(async (socket, next) => {
    try {
      const session = await lookup(socket.request.headers.cookie)
      if (!session?.user) return next(Error('Unauthenticated'))
      socket.data.session = session
      next()
    } catch {
      next(Error('Connection failed'))
    }
  })
  io.on('connection', (socket) => {
    const session = socket.data.session
    socket.join('user:' + session.user._id)
    socket.join('session:' + session._id)
    const expiry = setTimeout(() => socket.disconnect(true), session.expiresAt - Date.now())
    socket.on('disconnect', () => clearTimeout(expiry))
  })
  app.disable('x-powered-by')
  // Keep old local bookmarks on the same browser origin as login and Socket.IO.
  if (!prod && config.APP_ORIGIN === 'http://localhost:4100') {
    app.use((req, res, next) => {
      if (
        req.method === 'GET' &&
        req.get('host') === '127.0.0.1:4100' &&
        req.originalUrl.startsWith('/')
      )
        return res.redirect(302, config.APP_ORIGIN + req.originalUrl)
      next()
    })
  }
  app.use(
    helmet({
      strictTransportSecurity: prod,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      contentSecurityPolicy: prod
        ? {
          directives: {
            imgSrc: ["'self'", 'data:', 'https://*.googleusercontent.com'],
            frameAncestors: ["'none'"],
            scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
            frameSrc: ["'self'", 'https://accounts.google.com/gsi/'],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
            connectSrc: [
              "'self'",
              config.APP_ORIGIN.replace('https:', 'wss:'),
              'https://accounts.google.com/gsi/',
            ],
            objectSrc: ["'none'"],
          },
        }
        : false,
    })
  )
  if (cloudRoute) app.use(cloudRoute)
  app.get('/health/live', (req, res) => res.json({ alive: true }))
  if (database)
    app.use(async (req, res, next) => {
      if (req.path === '/api/public/config' && req.method === 'GET') return next()
      try {
        await database()
        next()
      } catch {
        res
          .set('Cache-Control', 'no-store')
          .status(503)
          .json({ error: { message: 'Database unavailable. Contact your administrator.' } })
      }
    })
  app.get('/health/ready', ready)
  app.use(
    '/api',
    (req, res, next) => {
      req.trace = randomUUID()
      res.set('X-Request-Id', req.trace)
      const start = performance.now()
      if (prod)
        res.on('finish', () =>
          console.log(
            JSON.stringify({
              timestamp: new Date(),
              request: req.trace,
              method: req.method,
              route: req.route?.path || 'unmatched',
              status: res.statusCode,
              ms: Math.round(performance.now() - start),
            })
          )
        )
      next()
    },
    guard,
    express.json({ limit: '48kb' }),
    api,
    (req, res) => res.status(404).json({ error: { message: 'Endpoint unavailable.' } })
  )
  if (cloudRoute) {
    app.use((req, res) => res.status(404).json({ error: { message: 'Endpoint unavailable.' } }))
    app.use(errorHandler)
    return { app, server, io }
  }
  app.use(
    '/assets',
    express.static(resolve('dist/assets'), {
      immutable: true,
      maxAge: '1y',
      index: false,
      fallthrough: false,
    })
  )
  app.get('/{*path}', (req, res) =>
    // Google Identity Services needs a referrer on the app document. Keep
    // Helmet's no-referrer default for API responses and private downloads.
    res
      .set('Cache-Control', 'no-cache')
      .set(
        'Referrer-Policy',
        config.APP_ORIGIN.startsWith('https:')
          ? 'strict-origin-when-cross-origin'
          : 'no-referrer-when-downgrade'
      )
      .sendFile(resolve('dist/index.html'))
  )
  app.use(errorHandler)
  return { app, server, io }
}
