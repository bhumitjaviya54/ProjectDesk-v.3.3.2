import { scanUpload } from '../services/scanner.js'
import { page, parameters, titles, names } from '../services/paging.js'
import { record } from '../services/audit.js'
import { randomUUID } from 'node:crypto'
import { writeFile, unlink, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { Project, ProjectFile, DocumentBytes } from '../models/index.js'
import { change, authorized, scope, person } from '../services/workflow.js'
import { id, ensure, send, same } from '../utils/http.js'
import { validateFile } from '../middleware/upload.js'
import { config } from '../config.js'
async function removeBytes(name) {
  try {
    await unlink(join(config.dir, name))
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('File cleanup required', name, err.code)
  }
}
export async function withFile(req, action) {
  await validateFile(req.file)
  await scanUpload(req.file)
  const storageName = randomUUID()
  if (!config.cloud) {
    await mkdir(config.dir, { recursive: true, mode: 0o700 })
    await writeFile(join(config.dir, storageName), req.file.buffer, { flag: 'wx', mode: 0o600 })
  }
  const metadata = {
    uploader: req.user._id,
    name: req.file.originalname,
    size: req.file.size,
    mime: req.file.mimetype,
    storageName,
  }
  if (config.cloud) {
    return change(req, async (ctx) => {
      const data = await action(ctx, metadata)
      await DocumentBytes.create({ storageName, bytes: req.file.buffer })
      return data
    })
  }
  try {
    return await change(req, (ctx) => action(ctx, metadata))
  } catch (err) {
    if (!err.hasErrorLabel?.('UnknownTransactionCommitResult')) await removeBytes(storageName)
    throw err
  }
}
export async function submit(req, res) {
  const { category } = z
    .strictObject({ category: z.enum(['report', 'presentation', 'other']) })
    .parse(req.body)
  if (config.externalScan) {
    const project = await authorized(req.user, req.params.id)
    ensure(
      project.approval === 'approved' && project.supervisor,
      409,
      'You need approval and a supervisor to upload files.'
    )
  }
  const key = await withFile(req, async ({ actor, notify, admins }, meta) => {
    const project = await authorized(actor, req.params.id)
    ensure(
      project.approval === 'approved' && project.supervisor,
      409,
      'You need approval and a supervisor to upload files.'
    )
    project.revision++
    await project.save()
    await checkQuota(project._id, meta.size)
    const file = await ProjectFile.create({ ...meta, category, project: project._id })
    const message = 'New ' + category + ' file for ' + project.title
    await notify(project.supervisor, 'file', message, project._id)
    await admins('file', message, project._id)
    return file._id
  })
  send(res, await ProjectFile.findById(key), 201)
}
export async function checkQuota(project, size) {
  const [usage] = await ProjectFile.aggregate([
    { $match: { project } },
    { $group: { _id: null, total: { $sum: '$size' } } },
  ])
  ensure(
    (usage?.total || 0) + size <= config.PROJECT_QUOTA_MB * 1048576,
    409,
    'Project storage limit reached. Remove old files or contact your administrator.'
  )
}
export async function list(req, res) {
  const p = parameters(req, {
    category: z.enum(['report', 'presentation', 'proposal', 'other']).optional(),
    project: id.optional(),
  })
  let filter = {}
  if (p.project) filter.project = (await authorized(req.user, p.project))._id
  else if (req.user.role !== 'admin')
    filter.project = { $in: await Project.find(scope(req.user)).distinct('_id') }
  if (p.category) filter.category = p.category
  if (p.regex)
    filter.$or = [
      { name: p.regex },
      { project: { $in: await titles(p.regex) } },
      { uploader: { $in: await names(p.regex) } },
    ]
  return page(
    res,
    ProjectFile.find(filter)
      .populate('project', 'title')
      .populate('uploader', person)
      .sort({ createdAt: -1, _id: -1 }),
    p
  )
}
async function locate(user, key) {
  const file = await ProjectFile.findById(id.parse(key)).select('+storageName')
  ensure(file, 404, 'File unavailable.')
  const project = await authorized(user, String(file.project))
  return { file, project }
}
export async function download(req, res, next) {
  const { file } = await locate(req.user, req.params.id)
  await record(req.user, 'file.requested', file._id)
  ensure(/^[a-f0-9-]{36}$/.test(file.storageName), 404, 'File unavailable.')
  if (config.cloud) {
    const payload = await DocumentBytes.findOne({ storageName: file.storageName }).select('+bytes')
    ensure(payload, 404, 'File unavailable.')
    return res
      .set('Cache-Control', 'private, no-store')
      .attachment(file.name)
      .type(file.mime)
      .send(payload.bytes)
  }
  res.type(file.mime)
  res.download(file.storageName, file.name, { root: config.dir, cacheControl: false }, (err) => {
    if (err)
      next(err.code === 'ENOENT' ? Object.assign(Error('File unavailable.'), { status: 404 }) : err)
  })
}
export async function remove(req, res) {
  const name = await change(req, async ({ actor }) => {
    const { file, project } = await locate(actor, req.params.id)
    ensure(
      actor.role === 'admin' || (same(file.uploader, actor) && file.category !== 'proposal'),
      403,
      'Only administrators can remove proposal documents.'
    )
    project.revision++
    await project.save()
    await file.deleteOne()
    if (config.cloud) await DocumentBytes.deleteOne({ storageName: file.storageName })
    return file.storageName
  })
  if (!config.cloud) await removeBytes(name)
  send(res, null)
}
