import { z } from 'zod'
import multer from 'multer'
import { config } from '../config.js'
export function ensure(condition, status, message) {
  if (!condition) throw Object.assign(Error(message), { status })
}
export function send(res, data, status = 200) {
  return res.status(status).json({ data })
}
export const id = z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid identifier')
export const line = (max) => z.string().trim().min(1).max(max)
export const same = (a, b) => a != null && b != null && String(a._id ?? a) === String(b._id ?? b)
const scanErrors = new Map([
  ['SCAN_KEY', 'File scanning is not configured correctly. Contact your administrator.'],
  ['SCAN_LIMIT', 'File scanning is busy or over its quota. Retry later or contact your administrator.'],
  ['SCAN_NETWORK', 'The file scanner could not be reached. Please retry later.'],
  ['SCAN_SERVICE', 'The file scanner is temporarily unavailable. Please retry later.'],
  ['SCAN_RESPONSE', 'The scanner could not verify this file. No upload was saved.'],
])
export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err)
  let status = err.status || 500,
    message = err.message
  if (err instanceof z.ZodError) {
    status = 400
    message = err.issues.map((i) => [i.path.join('.'), i.message].filter(Boolean).join(' • ')).join(', ')
  } else if (err instanceof multer.MulterError) {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400
    message =
      status === 413
        ? 'File exceeds ' + config.MAX_FILE_MB + ' MB.'
        : 'Choose one file in the file field.'
  } else if (err.code === 11000) {
    status = 409
    message = 'A matching record already exists.'
  } else if (err.name === 'ValidationError' || err.name === 'CastError') {
    status = 400
    message = 'Check the supplied values.'
  } else if (err.type === 'entity.parse.failed') {
    status = 400
    message = 'Invalid JSON.'
  }
  if (status >= 500) {
    console.error(
      JSON.stringify({ level: 'error', request: req.trace, error: err.name, code: err.code })
    )
    message =
      status === 503
        ? scanErrors.get(err.code) || 'Service temporarily unavailable. Please retry later.'
        : 'The server could not complete your request.'
  }
  res.status(status).json({ error: { message } })
}
