import { useState, useRef, useEffect, createContext, useContext } from 'react'
import { api } from './api'
import { BookOpen, Search, ChevronLeft, ChevronRight, LoaderCircle, X, Inbox } from 'lucide-react'
export const Desk = createContext(null)
export const useDesk = () => useContext(Desk)
export const fmt = (value) => value?.replaceAll('_', ' ').replace(/^./, (s) => s.toUpperCase())
export const date = (v) =>
  new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const time = (v) =>
  date(v) + ' · ' + new Date(v).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const size = (n) =>
  n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
export function Logo() {
  return (
    <div className="logo">
      <span>
        <BookOpen size={24} strokeWidth={2.4} />
      </span>
      ProjectDesk
    </div>
  )
}
export function Avatar({ user }) {
  const [failed, setFailed] = useState(null)
  const src = user?.photo ? '/api/profile/photos/' + user.photo : user?.googlePicture
  if (src && src !== failed)
    return (
      <img
        key={src}
        className="avatar"
        alt=""
        referrerPolicy="no-referrer"
        src={src}
        onError={() => setFailed(src)}
      />
    )
  return (
    <span className="avatar">
      {user?.name
        .replace(/^(Dr\.|Prof\.) /, '')
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join('')
        .toUpperCase()}
    </span>
  )
}
export function Badge({ value }) {
  return <span className={'badge ' + value}>{fmt(value)}</span>
}
export function Meter({ percent }) {
  return (
    <div className="meter">
      <div
        role="progressbar"
        aria-label="Progress"
        aria-valuenow={percent}
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <i style={{ width: percent + '%' }} />
      </div>
      <b>{percent}%</b>
    </div>
  )
}
export function Title({ title, subtitle, children }) {
  return (
    <div className="title">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}
export function Empty({ children }) {
  return (
    <div className="empty">
      <Inbox size={26} />
      {children}
    </div>
  )
}
export function Busy() {
  return (
    <span role="status" className="flex items-center gap-2 p-4 text-slate-500">
      <LoaderCircle className="animate-spin" size={18} />
      Loading…
    </span>
  )
}
export function Modal({ title, children, close, busy }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="between">
        <h2 id="modal-heading">{title}</h2>
        <button aria-label="Close dialog" className="icon" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Form({ onSubmit, submit, children, close, danger = false }) {
  const [state, set] = useState({}),
    guard = useRef(false)
  async function send(e) {
    e.preventDefault()
    if (guard.current) return
    guard.current = true
    const form = e.currentTarget
    set({ busy: true })
    try {
      const data = new FormData(form)
      await onSubmit(Object.fromEntries(data), data, (n) => set({ busy: true, n }))
      form.reset()
      set({})
    } catch (e) {
      set({ error: e.message })
    } finally {
      guard.current = false
    }
  }
  return (
    <form onSubmit={send}>
      <fieldset disabled={state.busy} className="grid gap-4 min-w-0">
        {children}
        {state.error && <p role="alert">{state.error}</p>}
        {state.n != null && (
          <label>
            {state.n === 100 ? 'Scanning and saving…' : 'Uploading ' + state.n + '%'}
            <progress value={state.n} max="100" />
          </label>
        )}
        <div className="actions">
          {close && (
            <button type="button" className="outlineBtn" onClick={close}>
              Cancel
            </button>
          )}
          <button className={danger ? 'danger' : 'primary'}>
            {state.busy ? (
              <>
                <LoaderCircle className="animate-spin" />
                Please wait
              </>
            ) : (
              submit
            )}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
export function Field({ label, area = false, required = true, ...props }) {
  const Input = area ? 'textarea' : 'input'
  return (
    <label>
      {label}
      <Input required={required} {...props} />
    </label>
  )
}
export function Select({ label, options, ...props }) {
  return (
    <label>
      {label}
      <select {...props}>
        {options.map(([v, text]) => (
          <option value={v} key={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Table({
  endpoint,
  columns,
  filters = [],
  initial = {},
  empty = 'No matching records.',
  limit = 8,
}) {
  const [query, setQuery] = useState(''),
    [choices, choose] = useState(initial),
    [page, go] = useState(0)
  const params = new URLSearchParams({ page: page + 1, limit, q: query })
  for (const [name, key] of filters) if (choices[name]) params.set(key, choices[name])
  const { data, error, pending } = useRemote(endpoint + (endpoint.includes('?') ? '&' : '?') + params)
  const result = data?.items || []
  const total = data?.total || 0
  const last = Math.max(0, Math.ceil(total / limit) - 1),
    current = page
  useEffect(() => {
    if (!pending && data && page > last) go(last)
  }, [data, page, last, pending])
  return (
    <section className="card tablebox">
      <div className="tools">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search records"
            placeholder="Search…"
            maxLength={80}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              go(0)
            }}
          />
        </label>
        {filters.map(([name, , values]) => (
          <select
            aria-label={name}
            key={name}
            value={choices[name] || ''}
            onChange={(e) => {
              choose({ ...choices, [name]: e.target.value })
              go(0)
            }}
          >
            <option value="">{name}</option>
            {values.map((v) => (
              <option key={v} value={v}>
                {fmt(v)}
              </option>
            ))}
          </select>
        ))}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <Busy />
      ) : result.length ? (
        <>
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  {columns.map(([name]) => (
                    <th key={name}>{name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.map((row) => (
                  <tr key={row._id}>
                    {columns.map(([name, render]) => (
                      <td key={name} data-label={name}>
                        {render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="between pager">
            <span>
              {current * limit + 1}–{Math.min(total, (current + 1) * limit)} of {total}
            </span>
            <div className="row">
              <button
                className="icon"
                aria-label="Previous page"
                disabled={!current}
                onClick={() => go(current - 1)}
              >
                <ChevronLeft />
              </button>
              {current + 1} / {last + 1}
              <button
                className="icon"
                aria-label="Next page"
                disabled={current === last}
                onClick={() => go(current + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </>
      ) : (
        <Empty>{empty}</Empty>
      )}
    </section>
  )
}

export function useRemote(path) {
  const { revision } = useDesk()
  const [result, set] = useState({})
  useEffect(() => {
    if (!path) return
    let stopped = false
    const timer = setTimeout(
      () =>
        api(path)
          .then((data) => {
            if (!stopped) set({ path, data })
          })
          .catch((e) => {
            if (!stopped) set({ path, error: e.message })
          }),
      path.includes('q=') ? 180 : 0
    )
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [path, revision])
  return path && result.path === path ? result : { pending: true }
}
export function Controls({ page, setPage, total, limit }) {
  if (total <= limit && page === 1) return null
  return (
    <div className="between pager">
      <button
        className="icon"
        aria-label="Previous page"
        disabled={page === 1}
        onClick={() => setPage(page - 1)}
      >
        <ChevronLeft />
      </button>
      Page {page} of {Math.max(1, Math.ceil(total / limit))}
      <button
        className="icon"
        aria-label="Next page"
        disabled={page * limit >= total}
        onClick={() => setPage(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
