import { useEffect, useState, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { GraduationCap, Eye, EyeOff, UserRound, Mail, LockKeyhole, ArrowRight } from 'lucide-react'
import { Logo } from './ui'
import { api, confirmLogin } from './api'
import Campus from './Campus'
export function Google({ client, onResult, link = false, register = false }) {
  const target = useRef(null),
    [error, set] = useState(''),
    [attempt, retry] = useState(0)
  const callback = useRef(onResult)
  callback.current = onResult
  useEffect(() => {
    if (!client) return
    let valid = true
    const div = target.current
    const fail = (e) => {
      if (valid) set(e.message || 'Google sign-in is unavailable. Please retry.')
    }
    async function load() {
      set('')
      if (!window.google?.accounts?.id)
        await new Promise((resolve, reject) => {
          const s = document.createElement('script')
          s.src = 'https://accounts.google.com/gsi/client'
          s.async = true
          s.onload = resolve
          s.onerror = () => reject(Error('Google sign-in could not load.'))
          document.head.appendChild(s)
        })
      if (!valid) return
      const { nonce } = await api('/auth/nonce', 'POST', {})
      if (!valid) return
      const gis = window.google.accounts.id
      gis.initialize({
        client_id: client,
        nonce,
        auto_select: false,
        callback: async ({ credential }) => {
          if (!valid) return
          try {
            const result = await api(
              link ? '/auth/google/link' : register ? '/auth/google/register' : '/auth/google',
              'POST',
              { credential }
            )
            if (valid) await callback.current(result)
          } catch (e) {
            if (valid && register && e.status === 409) callback.current(null, true)
            else fail(e)
          }
        },
      })
      div.replaceChildren()
      gis.renderButton(div, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        locale: 'en',
        width: Math.min(390, div.offsetWidth || 280),
      })
    }
    load().catch(fail)
    return () => {
      valid = false
    }
  }, [client, attempt, link, register])
  if (!client)
    return (
      <div className="googleBlock">
        <button className="outlineBtn" disabled type="button" aria-describedby="googleSetup">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.29-2.66l-3.57-2.76c-.98.66-2.23 1.05-3.72 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"
            />
            <path fill="#FBBC05" d="M5.84 14.1a6.61 6.61 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88Z" />
            <path
              fill="#EA4335"
              d="M12 5.37c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z"
            />
          </svg>
          Continue with Google
        </button>
        <small id="googleSetup">Google sign-in is unavailable. Check with your administrator.</small>
      </div>
    )
  return (
    <div className="googleBlock">
      <div ref={target} hidden={!!error} />
      {error && (
        <p role="alert">
          {error}{' '}
          <button className="textLink" type="button" onClick={() => retry(attempt + 1)}>
            Retry
          </button>
        </p>
      )}
    </div>
  )
}
function PasswordInput({ register, confirm = false }) {
  const [visible, toggle] = useState(false)
  const field = confirm ? 'confirm' : 'password'
  return (
    <div className="passwordField">
      <label htmlFor={field}>{confirm ? 'Confirm password' : 'Password'}</label>
      <div className="withIcon">
        <LockKeyhole aria-hidden="true" />
        <input
          id={field}
          name={field}
          type={visible ? 'text' : 'password'}
          autoComplete={register ? 'new-password' : 'current-password'}
          placeholder={
            confirm
              ? 'Repeat your password'
              : register
                ? 'At least 12 characters'
                : 'Enter your password'
          }
          required
          minLength={register ? 12 : 1}
        />
        <button
          type="button"
          className="icon"
          aria-label={(visible ? 'Hide ' : 'Show ') + (confirm ? 'confirmation password' : 'password')}
          onClick={() => toggle(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  )
}

export default function Auth({ campus, setSession, message, register = false }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  async function finish(result, duplicate = false) {
    if (register) {
      navigate('/login', {
        replace: true,
        state: {
          email: result?.email || '',
          notice: duplicate ? 'You are already Registered' : 'Registration successful. Please log in.',
        },
      })
      return
    }
    const session = await confirmLogin(result)
    setSession(session)
    navigate('/' + session.user.role + '/dashboard', { replace: true })
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const { name, email, password, confirm } = Object.fromEntries(new FormData(event.currentTarget))
    if (register && password !== confirm) return fail('The passwords do not match.')
    if (register && password.length < 12) return fail('Use at least 12 characters.')
    if (register && new TextEncoder().encode(password).length > 72)
      return fail('Use at most 72 UTF-8 bytes for your password.')
    setBusy(true)
    fail('')
    try {
      const data = register ? { name, email, password } : { email, password }
      const result = await api(register ? '/auth/register' : '/auth/login', 'POST', data)
      await finish(result)
    } catch (e) {
      if (register && e.status === 409) await finish({ email }, true)
      else fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <div className="loginForm">
        <Logo />
        <div>
          <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
          <p>
            {register
              ? 'Register with a personal, work or college email.'
              : 'Log in to your ProjectDesk workspace.'}
          </p>
          {error ? (
            <p role="alert">{error}</p>
          ) : state?.notice ? (
            <p className="notice" role="status">
              {state.notice}
            </p>
          ) : message ? (
            <p role="alert">{message}</p>
          ) : null}
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              {register && (
                <label>
                  Full name
                  <span className="withIcon">
                    <UserRound aria-hidden="true" />
                    <input
                      name="name"
                      autoComplete="name"
                      required
                      maxLength={90}
                      placeholder="Your full name"
                      pattern=".*\S.*"
                    />
                  </span>
                </label>
              )}
              <label>
                Email address
                <span className="withIcon">
                  <Mail aria-hidden="true" />
                  <input
                    type="email"
                    name="email"
                    autoComplete="username"
                    required
                    maxLength={254}
                    placeholder="you@example.com"
                    defaultValue={state?.email || ''}
                  />
                </span>
              </label>
              <PasswordInput register={register} />
              {!register && (
                <Link to="/forgot-password" className="textLink justify-self-end -mt-1">
                  Forgot password?
                </Link>
              )}
              {register && <PasswordInput register confirm />}
              <button className="primary" type="submit">
                {busy ? 'Please wait…' : register ? 'Register' : 'Log in'} <ArrowRight />
              </button>
            </fieldset>
          </form>
          <div className="orLine">OR</div>
          <Google client={campus.google} register={register} onResult={finish} />
          <small className="switchAuth">
            {register ? (
              <>
                Already have an account?{' '}
                <Link className="textLink" to="/login">
                  Log in
                </Link>
              </>
            ) : (
              <>
                New to ProjectDesk?{' '}
                <Link className="textLink" to="/register">
                  Register
                </Link>
              </>
            )}
          </small>
        </div>
      </div>
      <section className="cover">
        <div>
          <span className="eyebrow">
            <GraduationCap /> FINAL YEAR PROJECTS
          </span>
          <h2>
            From proposal
            <br />
            to presentation.
          </h2>
          <p>One place for students, supervisors and college teams to work together.</p>
        </div>
        <Campus />
      </section>
    </main>
  )
}
