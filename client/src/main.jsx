import React, { useEffect, useRef, useState, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
  Link,
} from 'react-router-dom'
import { io } from 'socket.io-client'
import {
  Bell,
  ShieldCheck,
  ChartNoAxesCombined,
  ClipboardCheck,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Users,
  UserRoundCheck,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import { api, setAccount } from './api'
import { Desk, Avatar, Busy, Logo, fmt } from './ui'
import { Dashboard, Project } from './Pages'
import { Recovery } from './security'
import Profile from './Profile'
import { Audit, Alerts, Files, Projects, Requests, Users as Accounts } from './Lists'
import Actions from './Actions'
import Auth from './Auth'
const all = [
  ['dashboard', 'Dashboard', LayoutDashboard, <Dashboard />],
  ['project', 'My project', FileText, <Project />, 'student'],
  ['projects', 'Projects', FolderOpen, <Projects />, 'teacher admin'],
  ['proposals', 'Proposals', ClipboardCheck, <Projects proposals />, 'admin'],
  ['requests', 'Supervisor', UserRoundCheck, <Requests />, 'student'],
  ['requests', 'Requests', UserRoundCheck, <Requests />, 'teacher'],
  ['progress', 'Progress', ChartNoAxesCombined, <Project view="progress" />, 'student'],
  ['files', 'Files', FolderOpen, <Files />],
  ['feedback', 'Feedback', MessageSquare, <Project view="feedback" />, 'student'],
  ['users', 'Users', Users, <Accounts />, 'admin'],
  ['audit', 'Activity log', ShieldCheck, <Audit />, 'admin'],
  ['notifications', 'Notifications', Bell, <Alerts />],
]
function Workspace({ session, exit, campus }) {
  const [profile, updateProfile] = useState(null)
  const [profileError, report] = useState('')
  const loadProfile = useCallback(async () => {
    report('')
    try {
      updateProfile(await api('/profile'))
    } catch (e) {
      report(e.message)
    }
  }, [])
  useEffect(() => {
    loadProfile()
  }, [loadProfile])
  const user = profile
      ? {
          ...session.user,
          name: profile.name,
          photo: profile.photos[0],
          googlePicture: profile.googlePicture,
        }
      : session.user,
    role = user.role,
    root = '/' + role
  const pages = all.filter((a) => !a[4] || a[4].includes(role))
  const [state, set] = useState(null),
    [action, modal] = useState(null),
    [menu, toggle] = useState(''),
    [error, fail] = useState(''),
    [toast, show] = useState('')
  const counter = useRef(0)
  const location = useLocation()
  const current = pages.find(([key]) => location.pathname.split('/')[2] === key)
  const title =
    location.pathname.split('/')[2] === 'profile' ? 'My profile' : current?.[1] || 'Dashboard'
  const refresh = useCallback(async () => {
    const revision = ++counter.current
    try {
      const [notifications, summary, pending, stats] = await Promise.all([
        api('/notifications?limit=3'),
        api('/projects?limit=5'),
        role === 'student' ? api('/requests?status=pending&limit=1') : null,
        role === 'admin' ? api('/stats') : role === 'teacher' ? api('/teacher-stats') : null,
      ])
      const projects = summary.items
      const detail = role === 'student' && projects[0] ? await api('/projects/' + projects[0]._id) : null
      if (revision === counter.current) {
        set({ projects, requests: pending?.items || [], notifications, stats, detail, revision })
        fail('')
      }
    } catch (e) {
      if (revision === counter.current) fail(e.message)
    }
  }, [role])
  useEffect(() => {
    const socket = io(
      campus.realtime
        ? { path: campus.realtime, transports: ['websocket'] }
        : { transports: ['websocket', 'polling'], tryAllTransports: true }
    )
    let timer,
      connected = false
    const queue = () => {
      if (!timer)
        timer = setTimeout(() => {
          timer = null
          refresh()
        }, 300)
    }
    socket.on('notification', queue)
    socket.on('connect', () => {
      if (connected || campus.realtime) queue()
      connected = true
    })
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') queue()
    })
    const interval = setInterval(
      () => {
        if (!document.hidden) queue()
      },
      campus.realtime ? 30000 : 120000
    )
    window.addEventListener('focus', queue)
    return () => {
      clearInterval(interval)
      clearTimeout(timer)
      window.removeEventListener('focus', queue)
      socket.disconnect()
    }
  }, [refresh, campus.realtime])
  useEffect(() => {
    toggle('')
    modal(null)
    if (!counter.current || location.pathname.endsWith('/dashboard')) refresh()
    if (!location.hash) window.scrollTo(0, 0)
  }, [location.pathname, location.hash, refresh])
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => show(''), 3000)
      return () => clearTimeout(t)
    }
  }, [toast])
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') toggle('')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  async function logout() {
    try {
      await api('/auth/logout', 'POST', {})
      exit()
    } catch (e) {
      show(e.message)
    }
  }
  const open = (kind, item, value) => modal({ kind, item, value })
  const unread = state?.notifications.unread || 0
  const home = root + '/dashboard'
  return (
    <Desk.Provider
      value={{
        ...session,
        ...state,
        user,
        role,
        root,
        refresh,
        show,
        open,
        profile,
        updateProfile,
        profileError,
        loadProfile,
        exit,
        logout,
        campus,
      }}
    >
      {menu && <button aria-label="Close menu" className={'scrim ' + menu} onClick={() => toggle('')} />}
      <aside className={menu === 'mobile' ? 'visible' : ''}>
        <div className="between">
          <Logo />
          <button aria-label="Close navigation" className="icon mobile" onClick={() => toggle('')}>
            <X />
          </button>
        </div>
        <div className="navLabel">Workspace</div>
        <nav>
          {pages.map(([key, label, Icon]) => (
            <NavLink key={key} to={root + '/' + key} onClick={() => toggle('')}>
              <Icon />
              {label}
              {key === 'notifications' && unread > 0 && <span className="count">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sideFoot">
          <GraduationCap />
          <div>
            <b>{campus.name || 'Final Year Projects'}</b>
            <small>{fmt(role)} portal</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <div className="row">
            <button
              aria-label="Open navigation"
              className="icon mobile"
              onClick={() => toggle('mobile')}
            >
              <Menu />
            </button>
            <b>{title}</b>
          </div>
          <div className="row">
            <Link
              to={root + '/notifications'}
              className="icon relative"
              aria-label={'Notifications, ' + unread + ' unread'}
            >
              <Bell />
              {unread > 0 && <i className="dot" />}
            </Link>
            <div className="separator" />
            <Link
              className="row profile"
              to={root + '/profile'}
              aria-label="My profile"
              onClick={() => toggle('')}
            >
              <Avatar user={user} />
              <div>
                <b>{user.name}</b>
                <small>{fmt(role)}</small>
              </div>
            </Link>
          </div>
        </header>
        <main className="content">
          {error && (
            <div role="alert">
              {error}{' '}
              <button className="textLink" onClick={refresh}>
                Retry
              </button>
            </div>
          )}
          {!state ? (
            !error && <Busy />
          ) : (
            <Routes>
              <Route path={root + '/profile'} element={<Profile />} />
              {pages.map(([key, , , page]) => (
                <Route key={key} path={root + '/' + key} element={page} />
              ))}
              {role !== 'student' && <Route path={root + '/projects/:id'} element={<Project />} />}
              <Route path="*" element={<Navigate to={home} replace />} />
            </Routes>
          )}
        </main>
      </div>
      {action && <Actions action={action} close={() => modal(null)} />}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </Desk.Provider>
  )
}
function App() {
  const navigate = useNavigate()
  const [campus, brand] = useState({})
  const [session, store] = useState(),
    [message, warn] = useState('')
  function set(value) {
    setAccount(value?.user?._id)
    store(value)
  }
  function exit(msg = '') {
    warn(msg)
    set(null)
    navigate('/login', { replace: true })
  }
  useEffect(() => {
    const expired = () => exit('Your session ended. Please sign in again.')
    window.addEventListener('expired', expired)
    api('/public/config')
      .then((d) => {
        brand(d)
        if (d.name !== 'ProjectDesk') document.title = d.name + ' | ProjectDesk'
      })
      .catch(() => {})
    api('/auth/me')
      .then(set)
      .catch((e) => {
        warn(e.status === 401 ? '' : e.message)
        set(null)
      })
    return () => {
      window.removeEventListener('expired', expired)
      setAccount(undefined)
    }
  }, [])
  if (session === undefined) return <Busy />

  return session ? (
    <Workspace session={session} exit={exit} campus={campus} />
  ) : (
    <Routes>
      <Route path="/" element={<Auth campus={campus} setSession={set} message={message} />} />
      <Route path="/login" element={<Auth campus={campus} setSession={set} message={message} />} />
      <Route
        path="/register"
        element={<Auth key="register" register campus={campus} setSession={set} />}
      />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      <Route path="/reset-password" element={<Recovery reset />} />
      <Route path="/forgot-password" element={<Recovery />} />
      <Route path="*" element={<App />} />
    </Routes>
  </BrowserRouter>
)
