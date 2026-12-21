import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Download,
  Trash2,
  Upload,
  UserPlus,
  FileText,
  ArrowRight,
  Bell,
  CheckCheck,
  MessageSquare,
  FolderOpen,
  UserCheck,
  ChartNoAxesCombined,
} from 'lucide-react'
import {
  Controls,
  useRemote,
  Busy,
  useDesk,
  Title,
  Table,
  Badge,
  Meter,
  Avatar,
  date,
  time,
  size,
  fmt,
  Empty,
} from './ui'
import { api } from './api'
export function Projects({ proposals = false }) {
  const { root, role } = useDesk()
  const [params] = useSearchParams()

  return (
    <>
      <Title
        title={
          proposals ? 'Pending proposals' : role === 'teacher' ? 'Assigned projects' : 'All projects'
        }
        subtitle={
          proposals
            ? 'Open a proposal to read the document and record a decision.'
            : 'Select a project to view submissions, files and feedback.'
        }
      />
      <Table
        initial={{ 'All stages': params.get('stage') }}
        endpoint={proposals ? '/projects?approval=pending' : '/projects'}

        filters={[
          ...(!proposals
            ? [
                ['All stages', 'status', ['not_started', 'in_progress', 'completed']],
                ['All approvals', 'approval', ['pending', 'approved', 'rejected']],
              ]
            : []),
        ]}
        columns={[
          [
            'Project',
            (p) => (
              <Link className="textLink" to={root + '/projects/' + p._id}>
                {p.title}
              </Link>
            ),
          ],
          ['Student', (p) => p.student.name],
          ['Supervisor', (p) => p.supervisor?.name || 'Unassigned'],
          ['Proposal', (p) => <Badge value={p.approval} />],
          ...(proposals ? [] : [['Progress', (p) => <Meter percent={p.percent} />]]),
          ['Updated', (p) => date(p.updatedAt)],
        ]}
      />
    </>
  )
}
export function Users() {
  const { open } = useDesk()
  const [params] = useSearchParams()
  return (
    <>
      <Title title="User accounts">
        <button className="primary" onClick={() => open('account')}>
          <UserPlus />
          Create account
        </button>
      </Title>
      <Table
        initial={{ 'All roles': params.get('role') }}
        endpoint="/users"

        filters={[
          ['All roles', 'role', ['student', 'teacher']],
          ['All accounts', 'active', ['active', 'inactive']],
        ]}
        columns={[
          [
            'Name',
            (u) => (
              <div className="row">
                <Avatar user={u} />
                <div>
                  <b>{u.name}</b>
                  <small>{u.email}</small>
                </div>
              </div>
            ),
          ],
          ['Role', (u) => fmt(u.role)],
          ['Department', (u) => u.department || 'None'],
          ['Status', (u) => <Badge value={u.active ? 'active' : 'inactive'} />],
          [
            'Actions',
            (u) => (
              <div className="row">
                <button className="textLink" onClick={() => open('account', u)}>
                  Edit
                </button>
                <button className={u.active ? 'redLink' : 'textLink'} onClick={() => open('toggle', u)}>
                  {u.active ? 'Deactivate' : 'Reactivate'}
                </button>
              </div>
            ),
          ],
        ]}
      />
    </>
  )
}
export function Requests() {
  const { projects, requests, role, open } = useDesk()
  const p = projects[0],
    student = role === 'student',
    pending = requests.find((r) => r.status === 'pending')
  const [params] = useSearchParams()
  const can = p?.approval === 'approved' && !p.supervisor && !pending
  return (
    <>
      <Title
        title={student ? 'Supervisor' : 'Supervision requests'}
        subtitle={
          student
            ? p?.supervisor
              ? 'Your supervisor is ' + p.supervisor.name + '.'
              : pending
                ? 'Waiting for ' + pending.teacher.name + ' to respond.'
                : can
                  ? 'Choose a teacher to supervise your project.'
                  : 'You can send a request once your proposal is approved.'
            : 'Review student requests and track decisions.'
        }
      />
      {student && (
        <>
          <h2 className="mb-3">Teacher directory</h2>
          <Table
            endpoint="/users"

            columns={[
              [
                'Teacher',
                (u) => (
                  <div className="row">
                    <Avatar user={u} />
                    <b>{u.name}</b>
                  </div>
                ),
              ],
              ['Department', (u) => u.department],
              ['Email', (u) => u.email],
              [
                'Action',
                (u) =>
                  p?.supervisor?._id === u._id ? (
                    <Badge value="assigned" />
                  ) : pending?.teacher._id === u._id ? (
                    <Badge value="pending" />
                  ) : (
                    <button disabled={!can} className="outlineBtn" onClick={() => open('request', p, u)}>
                      Send request
                    </button>
                  ),
              ],
            ]}
          />
          <h2 className="mt-7 mb-3">Request history</h2>
        </>
      )}
      <Table
        initial={{ 'All decisions': params.get('decision') }}
        endpoint="/requests"

        filters={[['All decisions', 'status', ['pending', 'accepted', 'rejected', 'cancelled']]]}
        columns={[
          [student ? 'Teacher' : 'Student', (r) => (student ? r.teacher.name : r.student.name)],
          ['Project', (r) => r.project.title],
          ['Sent', (r) => date(r.createdAt)],
          ['Status', (r) => <Badge value={r.status} />],
          [
            'Decision',
            (r) =>
              role === 'teacher' && r.status === 'pending' ? (
                <div className="row">
                  <button className="textLink" onClick={() => open('respond', r, 'accepted')}>
                    Accept
                  </button>
                  <button className="redLink" onClick={() => open('respond', r, 'rejected')}>
                    Reject
                  </button>
                </div>
              ) : (
                r.note || 'No note'
              ),
          ],
        ]}
        empty="No supervision requests yet."
      />
    </>
  )
}
export function Files({ embedded }) {
  const { projects, role, open } = useDesk()
  const p = projects[0]
  return (
    <>
      <Title title="Project files">
        {role === 'student' && p?.supervisor && (
          <button className="primary" onClick={() => open('upload', p)}>
            <Upload />
            Upload file
          </button>
        )}
      </Title>
      <Table
        endpoint={embedded ? '/files?project=' + embedded : '/files'}

        filters={[['All categories', 'category', ['proposal', 'report', 'presentation', 'other']]]}
        columns={[
          [
            'File',
            (f) => (
              <div className="row">
                <FileText className="text-violet-600" />
                <div>
                  <b>{f.name}</b>
                  <small>{size(f.size)}</small>
                </div>
              </div>
            ),
          ],
          ...(embedded ? [] : [['Project', (f) => f.project?.title]]),
          ['Category', (f) => fmt(f.category)],
          ['Uploaded by', (f) => f.uploader.name],
          ['Date', (f) => date(f.createdAt)],
          [
            'Actions',
            (f) => (
              <div className="row">
                <a
                  className="icon"
                  href={'/api/files/' + f._id}
                  download
                  title="Download"
                  aria-label={'Download ' + f.name}
                >
                  <Download />
                </a>
                {(role === 'admin' || (role === 'student' && f.category !== 'proposal')) && (
                  <button
                    title="Delete"
                    aria-label={'Delete ' + f.name}
                    className="icon redLink"
                    onClick={() => open('delete', f)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            ),
          ],
        ]}
        empty="No files have been uploaded."
      />
    </>
  )
}
export function Alerts({ compact = false }) {
  const { notifications, root, refresh, show } = useDesk()
  const icons = {
    proposal: FileText,
    request: UserCheck,
    assignment: UserCheck,
    progress: ChartNoAxesCombined,
    feedback: MessageSquare,
    file: FolderOpen,
  }
  async function read(key) {
    try {
      await api('/notifications/' + key + '/read', 'PATCH', {})
      await refresh()
    } catch (e) {
      show(e.message)
    }
  }
  const [page, setPage] = useState(1)
  const { data, error } = useRemote(compact ? null : '/notifications?page=' + page)
  const items = compact ? notifications.items : data?.items || []
  if (!compact && !data) return error ? <p role="alert">{error}</p> : <Busy />
  return (
    <section className="card">
      <div className="between">
        <h2>{compact ? 'Recent notifications' : 'Notifications'}</h2>
        {compact ? (
          <Link className="textLink" to={root + '/notifications'}>
            View all <ArrowRight />
          </Link>
        ) : (
          <button disabled={!notifications.unread} className="textLink" onClick={() => read('all')}>
            <CheckCheck />
            Mark all read
          </button>
        )}
      </div>
      {items.length ? (
        items.map((n) => {
          const Icon = icons[n.kind] || Bell
          return (
            <div key={n._id} className="alertRow">
              <span className={'tile ' + n.kind}>
                <Icon />
              </span>
              <div className="grow">
                <div>{n.message}</div>
                <small>{time(n.createdAt)}</small>
              </div>
              {!n.read &&
                (compact ? (
                  <span className="dot" aria-label="Unread" />
                ) : (
                  <button className="textLink" onClick={() => read(n._id)}>
                    Mark read
                  </button>
                ))}
            </div>
          )
        })
      ) : (
        <Empty>You're all caught up.</Empty>
      )}
      {!compact && <Controls {...{ page, setPage, total: data.total, limit: data.limit }} />}
    </section>
  )
}

export function Audit() {
  return (
    <>
      <Title
        title="Activity log"
        subtitle="Search by name, action or record ID. Times use your local time zone."
      />
      <Table
        endpoint="/audit"
        columns={[
          ['Time', (a) => time(a.createdAt)],
          ['Account', (a) => a.actor?.name || 'Unavailable'],
          ['Role', (a) => fmt(a.actor?.role)],
          ['Action', (a) => fmt(a.event.replace('.', ' '))],
          ['Record ID', (a) => <small>{a.target || 'Account session'}</small>],
        ]}
      />
    </>
  )
}
