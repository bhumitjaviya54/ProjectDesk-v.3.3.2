import { record, eventFor } from './audit.js'
import mongoose from 'mongoose'
import { Notification, Project, User, SupervisionRequest, Session } from '../models/index.js'
import { ensure, same, id } from '../utils/http.js'
export const person = 'name email role department active'
export const people = [
  { path: 'student', select: person },
  { path: 'supervisor', select: person },
]
export function scope(user) {
  if (user.role === 'admin') return {}
  return user.role === 'teacher' ? { supervisor: user._id } : { student: user._id }
}
export async function authorized(user, key) {
  const project = await Project.findOne({ _id: id.parse(key), ...scope(user) })
  ensure(project, 404, 'Project unavailable.')
  return project
}
export async function activeUser(key, role) {
  // Updating the same document serializes decisions with account deactivation.
  const account = await User.findOneAndUpdate(
    { _id: key, role, active: true },
    { $inc: { revision: 1 } },
    { timestamps: false, returnDocument: 'after' }
  )
  ensure(account, 409, 'Account unavailable. Refresh and try again.')
  return account
}
export async function change(req, operation) {
  const outcome = await mongoose.connection.transaction(async () => {
    const actor = await activeUser(req.user._id, req.user.role)
    ensure(
      await Session.exists({ _id: req.session._id, expiresAt: { $gt: new Date() } }),
      401,
      'Sign in again.'
    )
    const recipients = new Set()
    async function notify(recipient, kind, message, project) {
      if (!recipient) return
      await Notification.create({ recipient, kind, message, project })
      recipients.add(String(recipient))
    }
    async function admins(kind, message, project) {
      for (const admin of await User.find({ role: 'admin', active: true }))
        await notify(admin._id, kind, message, project)
    }
    const data = await operation({ actor, notify, admins })
    await record(actor, eventFor(req), req.params.id || data?._id || data)
    return { data, recipients }
  })
  for (const key of outcome.recipients) req.app.locals.io.to('user:' + key).emit('notification')
  return outcome.data
}
export async function assign(project, teacher, notify) {
  const old = project.supervisor
  ensure(!same(old, teacher) && (old || teacher), 409, 'Choose a different supervisor.')
  if (teacher) await activeUser(teacher, 'teacher')
  const pending = await SupervisionRequest.findOne({ project: project._id, status: 'pending' })
  if (pending) {
    pending.status = same(pending.teacher, teacher) ? 'accepted' : 'cancelled'
    await pending.save()
    if (pending.status === 'cancelled')
      await notify(pending.teacher, 'request', 'Request closed for ' + project.title)
  }
  project.supervisor = teacher
  project.revision++
  await project.save()
  if (old) await notify(old, 'assignment', 'Supervision ended for ' + project.title)
  if (teacher) await notify(teacher, 'assignment', 'You now supervise ' + project.title, project._id)
  await notify(
    project.student,
    'assignment',
    teacher ? 'Supervisor confirmed for ' + project.title : 'Supervisor removed from ' + project.title,
    project._id
  )
}
