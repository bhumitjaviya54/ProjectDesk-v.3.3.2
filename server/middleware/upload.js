import multer from 'multer'
import yauzl from 'yauzl'
import { extname } from 'node:path'
import { config } from '../config.js'
import { ensure } from '../utils/http.js'
const types = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}
const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxBytes, files: 1, fields: 8, fieldSize: 32000, parts: 11 },
  defParamCharset: 'utf8',
}).single('file')
function officeFile(buffer, main) {
  return new Promise((resolve) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
      if (error) return resolve(false)
      const names = new Set()
      zip.on('error', () => resolve(false))
      zip.on('entry', (entry) => {
        if (
          names.size > 5000 ||
          entry.isEncrypted() ||
          /vbaProject\.bin$/i.test(entry.fileName) ||
          names.has(entry.fileName)
        ) {
          zip.close()
          return resolve(false)
        }
        names.add(entry.fileName)
        zip.readEntry()
      })
      zip.on('end', () => resolve(names.has('[Content_Types].xml') && names.has(main)))
      zip.readEntry()
    })
  })
}
let inflight = 0
export function upload(req, res, next) {
  ensure(inflight < 6, 503, 'Upload queue full. Try again shortly.')
  inflight++
  res.once('close', () => {
    inflight--
  })
  receive(req, res, (err) => {
    if (err && !err.code) err.status = 400
    if (!err && config.externalScan) {
      // An old tab from a deployment without a processor notice must refresh first.
      if (req.body?.scanProvider !== 'cloudmersive')
        return next(
          Object.assign(Error('Upload settings changed. Reload the page and choose your file again.'), {
            status: 409,
          })
        )
      delete req.body.scanProvider
    }
    next(err)
  })
}
export async function validateFile(file) {
  ensure(file?.size, 400, 'Select a non-empty file.')
  const { buffer: b, originalname: name, mimetype: mime } = file
  const ext = extname(name).slice(1).toLowerCase()
  ensure(
    name.length <= 200 && !/[\x00-\x1f\x7f/\\]/.test(name),
    400,
    'Use a shorter filename without control characters.'
  )
  ensure(
    Object.hasOwn(types, ext) && types[ext] === mime,
    415,
    'Choose a PDF, DOCX, PPTX, PNG or JPG file.'
  )
  let valid = false
  if (ext === 'pdf')
    valid = b.subarray(0, 5).toString() === '%PDF-' && b.subarray(-1024).includes('%%EOF')
  else if (ext === 'png')
    valid = b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && b.subarray(-12).includes('IEND')
  else if (mime === 'image/jpeg')
    valid = b.subarray(0, 3).toString('hex') === 'ffd8ff' && b.subarray(-2).toString('hex') === 'ffd9'
  else if (b.subarray(0, 4).toString('hex') === '504b0304')
    valid = await officeFile(b, ext === 'pptx' ? 'ppt/presentation.xml' : 'word/document.xml')
  ensure(valid, 415, 'The file contents do not match its extension.')
}
