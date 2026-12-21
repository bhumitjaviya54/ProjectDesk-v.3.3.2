import { createConnection } from 'node:net'
import { scanHosted } from './hostedScanner.js'
import { config } from '../config.js'
import { ensure } from '../utils/http.js'

// clamd INSTREAM, with a hard deadline even if a daemon never ends its reply.
export function clamCommand(bytes, host = config.CLAMD_HOST, port = config.CLAMD_PORT) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port })
    const timer = setTimeout(() => finish(), bytes ? 45000 : 2500)
    let reply = '',
      done = false
    function finish(value) {
      if (done) return
      done = true
      clearTimeout(timer)
      socket.destroy()
      if (value) resolve(value)
      else
        reject(
          Object.assign(Error('Document scanner unavailable. Please retry later.'), { status: 503 })
        )
    }
    socket.once('connect', () => {
      if (!bytes) return socket.write('zPING\0')
      socket.write('zINSTREAM\0')
      for (let start = 0; start < bytes.length; start += 65536) {
        const chunk = bytes.subarray(start, start + 65536)
        const length = Buffer.alloc(4)
        length.writeUInt32BE(chunk.length)
        socket.write(length)
        socket.write(chunk)
      }
      socket.write(Buffer.alloc(4))
    })
    socket.on('data', (b) => {
      reply += b.toString()
      if (reply.length > 2048) return finish()
      if (reply.includes('\0')) finish(reply.split('\0')[0])
    })
    socket.on('error', () => finish())
    socket.on('close', () => finish())
  })
}
// Call only after validating the file signature, MIME type and filename.
export function scanUpload(file) {
  return config.externalScan ? scanHosted(file) : scan(file.buffer)
}
export async function scan(bytes, host = config.CLAMD_HOST, port = config.CLAMD_PORT) {
  if (!host) {
    ensure(!config.cloud, 409, 'Uploads are paused until the administrator connects the file scanner.')
    return
  }
  const result = await clamCommand(bytes, host, port)
  ensure(!result.endsWith(' FOUND'), 422, 'Document rejected by the malware scanner.')
  ensure(result === 'stream: OK', 503, 'Document scanner unavailable. Please retry later.')
}
