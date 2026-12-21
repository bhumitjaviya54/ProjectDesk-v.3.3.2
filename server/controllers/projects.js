import { config } from '../config.js'
import { z } from 'zod'
import {
  Project,
  ProjectFile,
  Feedback,
  ProgressUpdate,
  SupervisionRequest as Request,
} from '../models/index.js'
import { id, ensure, send, line, same } from '../utils/http.js'
import { activeUser, assign, authorized, change, scope, people, person } from '../services/workflow.js'
import { page, parameters, names, titles } from '../services/paging.js'

import { checkQuota, withFile } from './files.js'
export async function list(req, res) {
  const p = parameters(req, {
    status: z.enum(['not_started', 'in_progress', 'completed']).optional(),
    approval: z.enum(['approved', 'pending', 'rejected']).optional(),
  })
  const filter = scope(req.user)
  if (p.status) filter.status = p.status
  if (p.approval) filter.approval = p.approval
  if (p.regex) {
    const ids = await names(p.regex)
    filter.$or = [
      { title: p.regex },
      { technologies: p.regex },
      { supervisor: { $in: ids } },
      { student: { $in: ids } },
    ]
  }
  const query = Project.find(filter).populate(people).sort({ updatedAt: -1, _id: -1 })
  if (req.user.role !== 'student')
    query.select('title student supervisor approval status percent updatedAt')
  return page(res, query, p)
}
export async function detail(req, res) {
  const project = await authorized(req.user, req.params.id)
  const filter = { project: project._id }
  const sorted = { createdAt: -1, _id: -1 }
  const [updates, feedback, files] = await Promise.all([
    ProgressUpdate.find(filter).sort(sorted).limit(10).lean(),
    Feedback.find(filter).populate('teacher', person).sort(sorted).limit(10).lean(),
    ProjectFile.find(filter).populate('uploader', person).sort(sorted).limit(10).lean(),
  ])
  await project.populate(people)
  send(res, { project, updates, feedback, files })
}
export async function history(req, res) {
  const p = parameters(req, { kind: z.enum(['updates', 'feedback']) })
  const project = await authorized(req.user, req.params.id)
  const query =
    p.kind === 'updates'
      ? ProgressUpdate.find({ project: project._id })
      : Feedback.find({ project: project._id }).populate('teacher', person)
  return page(res, query.sort({ createdAt: -1, _id: -1 }), p)
}
export async function propose(req, res) {
  const input = z
    .strictObject({
      title: line(140),
      description: line(6000),
      objectives: line(3000),
      technologies: line(1300)
        .transform((s) => [
          ...new Set(
            s
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          ),
        ])
        .pipe(z.array(line(60)).min(1).max(20)),
    })
    .parse(req.body)
  // Avoid sending an ineligible submission to the external scanner. Recheck under the transaction.
  if (config.externalScan)
    ensure(
      !(await Project.exists({ student: req.user._id, approval: { $ne: 'rejected' } })),
      409,
      'You already have an active proposal.'
    )
  const result = await withFile(req, async ({ actor, admins }, meta) => {
    let project = await Project.findOne({ student: actor._id })
    ensure(!project || project.approval === 'rejected', 409, 'You already have an active proposal.')
    if (!project) project = new Project({ student: actor._id })
    Object.assign(project, input, {
      approval: 'pending',
      decisionNote: undefined,
      reviewer: undefined,
      reviewedAt: undefined,
    })
    await project.save()
    await checkQuota(project._id, meta.size)
    await ProjectFile.create({ ...meta, project: project._id, category: 'proposal' })
    await admins('proposal', 'Proposal submitted by ' + actor.name + ' • ' + project.title, project._id)
    return project
  })
  send(res, result, 201)
}
export async function decide(req, res) {
  const { approval, note } = z
    .strictObject({
      approval: z.enum(['approved', 'rejected']),
      note: z.string().trim().max(2000).default(''),
    })
    .parse(req.body)
  ensure(approval !== 'rejected' || note, 400, 'Explain what the student should revise.')
  send(
    res,
    await change(req, async ({ actor, notify }) => {
      const project = await authorized(actor, req.params.id)
      ensure(project.approval === 'pending', 409, 'This proposal has already been reviewed.')
      Object.assign(project, {
        approval,
        decisionNote: note,
        reviewer: actor._id,
        reviewedAt: new Date(),
      })
      await project.save()
      await notify(
        project.student,
        'proposal',
        'Proposal ' + approval + ' • ' + project.title,
        project._id
      )
      return project
    })
  )
}
export async function reassign(req, res) {
  const { teacher } = z.strictObject({ teacher: id.nullable() }).parse(req.body)
  send(
    res,
    await change(req, async ({ actor, notify }) => {
      const project = await authorized(actor, req.params.id)
      ensure(project.approval === 'approved', 409, 'Approve the proposal first.')
      await assign(project, teacher, notify)
      return project
    })
  )
}
export async function requestTeacher(req, res) {
  const { teacher } = z.strictObject({ teacher: id }).parse(req.body)
  send(
    res,
    await change(req, async ({ actor, notify }) => {
      const project = await authorized(actor, req.params.id)
      ensure(
        project.approval === 'approved' && !project.supervisor,
        409,
        'An approved project without a supervisor is required.'
      )
      await activeUser(teacher, 'teacher')
      ensure(
        !(await Request.exists({ project: project._id, status: 'pending' })),
        409,
        'You already have a pending request.'
      )
      project.revision++
      await project.save()
      const item = await Request.create({ project: project._id, student: actor._id, teacher })
      await notify(teacher, 'request', actor.name + ' requested supervision for ' + project.title)
      return item
    }),
    201
  )
}
export async function requests(req, res) {
  const p = parameters(req, {
    status: z.enum(['pending', 'accepted', 'rejected', 'cancelled']).optional(),
  })
  const filter = req.user.role === 'admin' ? {} : { [req.user.role]: req.user._id }
  if (p.status) filter.status = p.status
  if (p.regex) {
    const ids = await names(p.regex)
    filter.$or = [
      { teacher: { $in: ids } },
      { student: { $in: ids } },
      { project: { $in: await titles(p.regex) } },
    ]
  }
  return page(
    res,
    Request.find(filter)
      .populate('student teacher', 'name department')
      .populate('project', 'title')
      .sort({ createdAt: -1, _id: -1 }),
    p
  )
}
export async function respond(req, res) {
  const { status, note } = z
    .strictObject({
      status: z.enum(['accepted', 'rejected']),
      note: z.string().trim().max(500).default(''),
    })
    .parse(req.body)
  send(
    res,
    await change(req, async ({ actor, notify }) => {
      const item = await Request.findOne({ _id: id.parse(req.params.id), teacher: actor._id })
      ensure(item, 404, 'Request unavailable.')
      ensure(item.status === 'pending', 409, 'Request already closed.')
      const project = await Project.findById(item.project)
      ensure(
        project &&
        !project.supervisor &&
        project.approval === 'approved' &&
        same(project.student, item.student),
        409,
        'Project unavailable for supervision.'
      )
      if (status === 'accepted') {
        await assign(project, actor._id, notify)
        return Request.findById(item._id)
      }
      item.status = status
      item.note = note
      await item.save()
      await notify(
        item.student,
        'request',
        actor.name + ' declined your request for ' + project.title,
        project._id
      )
      return item
    })
  )
}
export async function progress(req, res) {
  const input = z
    .strictObject({ message: line(3000), percent: z.number().int().min(0).max(100) })
    .parse(req.body)
  send(
    res,
    await change(req, async ({ actor, notify, admins }) => {
      const project = await authorized(actor, req.params.id)
      ensure(
        project.approval === 'approved' && project.supervisor,
        409,
        'Approval and supervision are required.'
      )
      ensure(
        input.percent >= project.percent && project.percent < 100,
        409,
        'Progress cannot decrease or exceed completion.'
      )
      project.percent = input.percent
      project.status = input.percent === 100 ? 'completed' : 'in_progress'
      project.revision++
      await project.save()
      const update = await ProgressUpdate.create({ ...input, project: project._id, student: actor._id })
      const message = actor.name + ' posted progress (' + input.percent + '%) • ' + project.title
      await notify(project.supervisor, 'progress', message, project._id)
      await admins('progress', message, project._id)
      return update
    }),
    201
  )
}
export async function feedback(req, res) {
  const { message } = z.strictObject({ message: line(3000) }).parse(req.body)
  send(
    res,
    await change(req, async ({ actor, notify }) => {
      const project = await authorized(actor, req.params.id)
      project.revision++
      await project.save()
      const item = await Feedback.create({ teacher: actor._id, project: project._id, message })
      await notify(
        project.student,
        'feedback',
        actor.name + ' left feedback on ' + project.title,
        project._id
      )
      return item
    }),
    201
  )
}
