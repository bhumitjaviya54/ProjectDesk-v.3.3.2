import { config } from '../config.js'
import sharp from 'sharp'
import { z } from 'zod'
import { Gallery, User } from '../models/index.js'
import { change } from '../services/workflow.js'
import { send, ensure, id, line } from '../utils/http.js'
import { scanUpload } from '../services/scanner.js'
import { validateFile } from '../middleware/upload.js'

export async function details(req, res) {
  const owner = req.user._id
  const [gallery, user] = await Promise.all([
    Gallery.findOne({ owner }).select('photos._id'),
    User.findById(owner).select('name createdAt googleOnly +googleSub +googlePicture'),
  ])
  send(
    res,
    {
      name: user.name,
      createdAt: user.createdAt,
      googlePicture: user.googleSub ? user.googlePicture : undefined,
      googleLinked: !!user.googleSub,
      googleOnly: user.googleOnly,
      photos: gallery?.photos.map((p) => p.id) || [],
    },
    res.statusCode
  )
}
export async function rename(req, res) {
  const { name } = z.strictObject({ name: line(90) }).parse(req.body)
  await change(req, async ({ actor }) => {
    await User.updateOne({ _id: actor._id }, { $set: { name } })
  })
  return details(req, res)
}
export async function add(req, res) {
  const file = req.file
  ensure(['image/jpeg', 'image/png'].includes(file?.mimetype), 415, 'Select a JPG or PNG photo.')
  await validateFile(file)
  if (config.externalScan)
    ensure(
      !(await Gallery.exists({ owner: req.user._id, 'photos.3': { $exists: true } })),
      409,
      'You can keep four photos. Remove one before uploading another.'
    )
  await scanUpload(file)
  let jpeg
  try {
    const image = sharp(file.buffer, { limitInputPixels: 25000000 })
    const info = await image.metadata()
    if (!['jpeg', 'png'].includes(info.format) || (info.pages || 1) > 1) throw Error()
    // Store only a cropped, re-encoded image without embedded location or camera metadata.
    jpeg = await image
      .rotate()
      .resize(640, 640, { fit: 'cover', withoutEnlargement: false })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer()
  } catch {
    ensure(false, 415, 'Choose a valid JPG or PNG photo up to 25 megapixels.')
  }
  await change(req, async ({ actor }) => {
    const owner = actor._id
    const gallery = (await Gallery.findOne({ owner })) || new Gallery({ owner })
    ensure(
      gallery.photos.length < 4,
      409,
      'You can keep four photos. Remove one before uploading another.'
    )
    gallery.photos.push({ jpeg })
    await gallery.save()
    return gallery.photos.at(-1)._id
  })
  res.status(201)
  return details(req, res)
}
export async function view(req, res) {
  const key = id.parse(req.params.id)
  const gallery = await Gallery.findOne({ owner: req.user._id, 'photos._id': key }, { 'photos.$': 1 })
  ensure(gallery?.photos.length, 404, 'Photo unavailable.')
  res.set('Cache-Control', 'private, no-store').type('jpeg').send(gallery.photos[0].jpeg)
}
async function edit(req, res, remove) {
  const key = id.parse(req.params.id)
  await change(req, async ({ actor }) => {
    const gallery = await Gallery.findOne({ owner: actor._id })
    const photo = gallery?.photos.id(key)
    ensure(photo, 404, 'Photo unavailable.')
    const photos = gallery.photos.filter((p) => p.id !== key)
    gallery.photos = remove ? photos : [photo, ...photos]
    await gallery.save()
  })
  return details(req, res)
}
export const primary = (req, res) => edit(req, res, false)
export const remove = (req, res) => edit(req, res, true)
