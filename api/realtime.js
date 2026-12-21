import '../server/vercel-env.js'
import { createServer } from 'node:http'
import { Server } from 'socket.io'
import { config } from '../server/config.js'
import { lookup } from '../server/middleware/auth.js'
import { Notification } from '../server/models/index.js'
import { database } from '../server/services/cloud.js'

const server = createServer((req, res) => {
  res.writeHead(404)
  res.end()
})
const io = new Server(server, {
  serveClient: false,
  transports: ['websocket'],
  maxHttpBufferSize: 4096,
  allowRequest: (req, done) => done(null, req.headers.origin === config.APP_ORIGIN),
})
server.prependListener('upgrade', (req) => {
  // Vercel may forward the full route or strip the function prefix.
  const url = new URL(req.url, 'https://projectdesk.invalid')
  if (
    ['/api/realtime', '/api/realtime/socket.io', '/api/realtime/socket.io/', '/socket.io', '/'].includes(
      url.pathname
    )
  )
    req.url = '/socket.io/' + url.search
})
io.use(async (socket, next) => {
  try {
    await database()
    const session = await lookup(socket.request.headers.cookie)
    if (!session?.user) return next(Error('Please sign in.'))
    socket.data.session = session
    next()
  } catch {
    next(Error('Session unavailable.'))
  }
})
// API calls and WebSockets may land on different instances. Watch the durable
// notification collection and send only refresh hints, never private records.
let feed
function startFeed() {
  if (feed) return
  const stream = Notification.watch([], { fullDocument: 'updateLookup' })
  feed = stream
  stream.on('change', (event) => {
    const recipient = event.fullDocument?.recipient
    if (recipient) io.to('user:' + recipient).emit('notification')
  })
  stream.on('error', () => {
    console.warn('Notification stream unavailable. Client refresh remains enabled.')
    if (feed === stream) feed = null
    stream.close().catch(() => {})
  })
}
io.on('connection', (socket) => {
  const session = socket.data.session
  socket.join('user:' + session.user._id)
  const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, session.expiresAt - Date.now()))
  const check = setInterval(async () => {
    try {
      if (!(await lookup(socket.request.headers.cookie))?.user) socket.disconnect(true)
    } catch {
      socket.disconnect(true)
    }
  }, 30000)
  socket.on('disconnect', () => {
    clearInterval(check)
    clearTimeout(expiry)
    if (!io.sockets.sockets.size && feed) {
      const old = feed
      feed = null
      old.close().catch(() => {})
    }
  })
  startFeed()
})
export default server
