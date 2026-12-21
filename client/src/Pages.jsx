import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  ClipboardList,
  FileText,
  Folder,
  GraduationCap,
  Mail,
  MessageSquare,
  Plus,
  Upload,
  UserRoundCheck,
  Users,
  UserRound,
} from 'lucide-react'
import { Controls, useRemote, useDesk, Title, Badge, Avatar, Meter, Busy, Empty, time, date } from './ui'
import { Alerts, Files } from './Lists'
import Campus from './Campus'
import { api } from './api'
function ProjectActions({ p }) {
  const { role, open, root } = useDesk()
  if (role === 'teacher')
    return (
      <button className="primary" onClick={() => open('feedback', p)}>
        <MessageSquare />
        Give feedback
      </button>
    )
  if (role === 'admin')
    return p.approval === 'pending' ? (
      <div className="row">
        <button className="outlineBtn redLink" onClick={() => open('decision', p, 'rejected')}>
          Reject
        </button>
        <button className="primary" onClick={() => open('decision', p, 'approved')}>
          <Check />
          Approve
        </button>
      </div>
    ) : p.approval === 'approved' ? (
      <button className="primary" onClick={() => open('assign', p)}>
        Manage supervisor
      </button>
    ) : null
  if (!p || p.approval === 'rejected')
    return (
      <button className="primary" onClick={() => open('proposal', p)}>
        <Plus />
        {p ? 'Revise proposal' : 'Submit proposal'}
      </button>
    )
  if (p.approval === 'pending') return <p>Your proposal is waiting for admin review.</p>
  if (!p.supervisor)
    return (
      <Link className="primary" to={root + '/requests'}>
        Find a supervisor
        <ArrowRight />
      </Link>
    )
  return (
    <div className="row flex-wrap">
      {p.percent < 100 && (
        <button className="primary" onClick={() => open('progress', p)}>
          <Plus />
          Add progress
        </button>
      )}
      <button className="outlineBtn" onClick={() => open('upload', p)}>
        <Upload />
        Upload file
      </button>
    </div>
  )
}
function History({ items, feedback = false, compact = false, project }) {
  const [page, setPage] = useState(1)
  const { data, error } = useRemote(
    compact
      ? null
      : '/projects/' +
          project +
          '/history?limit=10&kind=' +
          (feedback ? 'feedback' : 'updates') +
          '&page=' +
          page
  )
  if (!compact) items = data?.items || []
  const { root, role } = useDesk()
  return (
    <section className="card">
      <div className="between">
        <h2>{feedback ? (compact ? 'Latest feedback' : 'Teacher feedback') : 'Progress updates'}</h2>
        {compact && (
          <Link to={root + (feedback ? '/feedback' : '/progress')} className="textLink">
            View all
            <ArrowRight />
          </Link>
        )}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !compact && !data ? (
        <Busy />
      ) : items?.length ? (
        (compact ? items.slice(0, feedback ? 1 : 2) : items).map((i) => (
          <div key={i._id} className="history">
            <div className="row">
              {feedback ? (
                <Avatar user={i.teacher} />
              ) : (
                <span className="tile progress">
                  <ChartNoAxesCombined />
                </span>
              )}
              <div>
                <b>{feedback ? i.teacher.name : i.percent + '% complete'}</b>
                <small>{time(i.createdAt)}</small>
              </div>
            </div>
            <p className="whitespace-pre-wrap">{i.message}</p>
          </div>
        ))
      ) : (
        <Empty>
          {feedback
            ? 'No teacher feedback yet.'
            : role === 'student'
              ? 'Your progress updates will appear here.'
              : 'No progress updates yet.'}
        </Empty>
      )}
      {data && <Controls {...{ page, setPage, total: data.total, limit: data.limit }} />}
    </section>
  )
}
function Overview() {
  const { detail, root, projects, requests } = useDesk()
  const p = projects[0],
    pending = requests.find((r) => r.status === 'pending')
  if (!p)
    return (
      <section className="card">
        <h2>Start your final year project</h2>
        <p className="my-4">
          Describe your idea, set objectives and attach a supporting document for review.
        </p>
        <ProjectActions />
      </section>
    )
  return (
    <div className="twocol">
      <div className="stack">
        <section className="card">
          <div className="between">
            <h2>My project</h2>
            <Link className="textLink" to={root + '/project'}>
              View details <ArrowRight />
            </Link>
          </div>
          <div className="projectName">
            <span className="tile">
              <Folder />
            </span>
            <div>
              <h3>{p.title}</h3>
              <small>Last updated {date(p.updatedAt)}</small>
            </div>
          </div>
          <div className="between">
            <b>Overall progress</b>
            <Badge value={p.status} />
          </div>
          <Meter percent={p.percent} />
          {p.approval === 'rejected' && <p role="alert">{p.decisionNote}</p>}
          <div className="mt-5">
            <ProjectActions p={p} />
          </div>
        </section>
        <History feedback compact items={detail?.feedback} />
        <History compact items={detail?.updates} />
      </div>
      <div className="stack">
        <section className="card">
          <div className="between">
            <h2>Project overview</h2>
            <BookOpenCheck className="text-violet-600" />
          </div>
          <div className="between py-5 border-b border-slate-100">
            <p>Proposal status</p>
            <Badge value={p.approval} />
          </div>
          <p className="mt-4 mb-3">Supervisor</p>
          {p.supervisor ? (
            <div className="row">
              <Avatar user={p.supervisor} />
              <div>
                <b>{p.supervisor.name}</b>
                <small>{p.supervisor.department}</small>
              </div>
              <a
                className="icon ml-auto"
                aria-label="Email supervisor"
                href={'mailto:' + p.supervisor.email}
              >
                <Mail />
              </a>
            </div>
          ) : (
            <span>{pending ? 'Requested ' + pending.teacher.name : 'Unassigned'}</span>
          )}
        </section>
        <Alerts compact />
      </div>
    </div>
  )
}
function Staff() {
  const { projects, stats, role, root } = useDesk()
  const admin = role === 'admin'
  const metrics = admin
    ? [
        ['Students', stats.students, GraduationCap, 'users?role=student'],
        ['Teachers', stats.teachers, UserRoundCheck, 'users?role=teacher'],
        ['Projects', stats.projects, Folder, 'projects'],
        ['Pending proposals', stats.pending, ClipboardList, 'proposals'],
      ]
    : [
        ['Assigned students', stats.projects, Users, 'projects'],
        ['Pending requests', stats.pending, UserRound, 'requests?decision=pending'],
        ['In progress', stats.started, ChartNoAxesCombined, 'projects?stage=in_progress'],
        ['Completed', stats.completed, Check, 'projects?stage=completed'],
      ]
  return (
    <>
      <div className="metrics">
        {metrics.map(([name, num, Icon, to], i) => (
          <Link key={name} className="card row" to={root + '/' + to}>
            <span className={'tile color' + i}>
              <Icon />
            </span>
            <div>
              <p>{name}</p>
              <h2>{num}</h2>
            </div>
            <ArrowUpRight className="ml-auto text-slate-400" />
          </Link>
        ))}
      </div>
      <div className="twocol">
        <section className="card">
          <div className="between">
            <h2>Recent projects</h2>
            <Link className="textLink" to={root + '/projects'}>
              View all <ArrowRight />
            </Link>
          </div>
          {projects.length ? (
            projects.slice(0, 5).map((p) => (
              <Link
                key={p._id}
                to={root + '/projects/' + p._id}
                className="alertRow hover:text-violet-700"
              >
                <span className="tile">
                  <Folder />
                </span>
                <div className="grow">
                  <b>{p.title}</b>
                  <small>{p.student.name}</small>
                </div>
                {p.approval === 'approved' ? (
                  <Meter percent={p.percent} />
                ) : (
                  <Badge value={p.approval} />
                )}
                <ChevronRight />
              </Link>
            ))
          ) : (
            <Empty>No projects yet.</Empty>
          )}
        </section>
        <Alerts compact />
      </div>
    </>
  )
}
export function Dashboard() {
  const { user, role } = useDesk()
  return (
    <>
      <section className="banner">
        <Campus />
        <div>
          <h1>Welcome back, {user.name.split(' ')[/^(Dr\.|Prof\.) /.test(user.name) ? 1 : 0]}!</h1>
          <p>
            {role === 'student'
              ? 'Here’s how your final year project is coming along.'
              : role === 'admin'
                ? 'Here’s what’s happening across final year projects.'
                : 'Catch up on your students’ projects and requests.'}
          </p>
        </div>
      </section>
      {role === 'student' ? <Overview /> : <Staff />}
    </>
  )
}
export function Project({ view }) {
  const { id } = useParams()
  const { role, detail, projects, revision } = useDesk()
  const [info, set] = useState(null)
  useEffect(() => {
    if (!id) return
    let active = true
    api('/projects/' + id)
      .then((data) => {
        if (active) set(data)
      })
      .catch((e) => {
        if (active) set({ error: e.message })
      })
    return () => {
      active = false
    }
  }, [id, revision])
  const data = id ? info : detail
  if (!id && !projects.length) return <Overview />
  if (data?.error) return <p role="alert">{data.error}</p>
  if (!data || data.project._id !== (id || projects[0]?._id)) return <Busy />
  const { project: p, updates, feedback } = data
  if (view === 'feedback') return <History project={p._id} feedback items={feedback} />
  if (view === 'progress')
    return (
      <>
        <Title title="Progress" subtitle={p.title}>
          {p.supervisor && p.percent < 100 && <ProjectActions p={p} />}
        </Title>
        <History project={p._id} items={updates} />
      </>
    )
  return (
    <>
      <Title title={p.title} subtitle={'Submitted by ' + p.student.name + ' · ' + p.student.email}>
        <ProjectActions p={p} />
      </Title>
      <section className="card stack">
        <div className="row flex-wrap">
          <b>Proposal</b>
          <Badge value={p.approval} />
          <b>Progress</b>
          <Badge value={p.status} />
          <Meter percent={p.percent} />
        </div>
        {p.decisionNote && (
          <div>
            <b>Admin review</b>
            <p className="whitespace-pre-wrap">{p.decisionNote}</p>
          </div>
        )}
        <div>
          <b>Supervisor</b>
          <p>{p.supervisor?.name || 'Unassigned'}</p>
        </div>
        <div>
          <b>Description</b>
          <p className="whitespace-pre-wrap">{p.description}</p>
        </div>
        <div>
          <b>Objectives</b>
          <p className="whitespace-pre-wrap">{p.objectives}</p>
        </div>
        <div className="row flex-wrap">
          {p.technologies.map((t) => (
            <span className="tag" key={t}>
              {t}
            </span>
          ))}
        </div>
      </section>
      <div className="my-6">
        <Files embedded={p._id} />
      </div>
      <div className="twocol">
        <History project={p._id} items={updates} />
        <History project={p._id} feedback items={feedback} />
      </div>
      {role === 'teacher' && (
        <div className="mt-5">
          <ProjectActions p={p} />
        </div>
      )}
    </>
  )
}
