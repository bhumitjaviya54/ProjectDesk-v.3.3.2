import { Audit } from '../models/index.js'
export async function record(actor, event, target) {
  await Audit.create({ actor: actor._id, event, target: target ? String(target) : undefined })
}
// Store only an allowlisted verb and IDs. Never store the submitted form or URL query.
export function eventFor(req) {
  const events = {
    'POST /projects': 'proposal.submitted',
    'POST /projects/:id/requests': 'supervision.requested',
    'POST /projects/:id/progress': 'progress.posted',
    'POST /projects/:id/feedback': 'feedback.posted',
    'POST /projects/:id/files': 'file.uploaded',
    'DELETE /files/:id': 'file.deleted',
    'PATCH /projects/:id/decision': 'proposal.' + req.body?.approval,
    'PATCH /projects/:id/supervisor': req.body?.teacher ? 'supervisor.assigned' : 'supervisor.removed',
    'PATCH /requests/:id': 'request.' + req.body?.status,
    'PATCH /profile': 'profile.updated',
    'POST /profile/photos': 'photo.added',
    'PATCH /profile/photos/:id': 'photo.selected',
    'DELETE /profile/photos/:id': 'photo.deleted',
    'POST /users': 'account.created',
    'PATCH /users/:id':
      req.body?.active === false
        ? 'account.deactivated'
        : req.body?.active
          ? 'account.reactivated'
          : req.body?.password
            ? 'password.reset'
            : 'account.edited',
  }
  return events[req.method + ' ' + req.route.path] || 'record.changed'
}
