import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Mail, KeyRound } from 'lucide-react'
import { api } from './api'
import { Field, Form, Logo } from './ui'

function NewPassword() {
  return (
    <>
      <Field
        label="New password"
        type="password"
        name="password"
        autoComplete="new-password"
        placeholder="At least 12 characters"
        minLength={12}
        maxLength={72}
      />
      <Field
        label="Confirm new password"
        type="password"
        name="confirm"
        autoComplete="new-password"
        placeholder="Repeat your new password"
        minLength={12}
        maxLength={72}
      />
    </>
  )
}
function check(password, confirm) {
  if (password !== confirm) throw Error('The passwords do not match.')
  if (password.length < 12 || new TextEncoder().encode(password).length > 72)
    throw Error('Use at least 12 characters and at most 72 UTF-8 bytes.')
}
export function PasswordChange({ exit }) {
  return (
    <Form
      submit="Change password"
      onSubmit={async ({ current, password, confirm }) => {
        check(password, confirm)
        await api('/auth/password', 'POST', { current, password })
        exit('Password updated. Sign in with your new password.')
      }}
    >
      <Field
        label="Current password"
        name="current"
        type="password"
        autoComplete="current-password"
        placeholder="Enter your password"
      />
      <NewPassword />
      <small>Changing your password signs you out on every device.</small>
    </Form>
  )
}
export function RequestReset({ email }) {
  const [sent, set] = useState(null)
  if (sent)
    return (
      <div role="status" className="resetNote">
        <b>{sent.preview ? 'Check your local folder' : 'Check your inbox'}</b>
        <p>
          {sent.preview
            ? 'For a registered account, open .private/reset-link.txt in the project folder. Copy the link into this browser.'
            : 'If an active account matches this email, we’ll send a password reset link. Check your spam folder too.'}
        </p>
        <p>The link expires in 15 minutes.</p>
        <button type="button" className="textLink" onClick={() => set(null)}>
          Request another link
        </button>
      </div>
    )
  return (
    <Form
      submit="Send reset link"
      onSubmit={async (data) => set(await api('/auth/forgot-password', 'POST', data))}
    >
      <Field
        name="email"
        type="email"
        label="Email address"
        placeholder="you@example.com"
        maxLength={254}
        autoComplete="email"
        defaultValue={email}
        readOnly={!!email}
      />
    </Form>
  )
}
export function Recovery({ reset = false }) {
  const navigate = useNavigate()
  const [token] = useState(() => window.location.hash.slice(1))
  useEffect(() => {
    if (reset) window.history.replaceState(window.history.state, '', '/reset-password')
  }, [reset])
  return (
    <main className="recoveryPage">
      <section className="card stack">
        <Logo />
        <div className="tile">{reset ? <KeyRound /> : <Mail />}</div>
        <div>
          <h1>{reset ? 'Choose a new password' : 'Forgot password?'}</h1>
          <p>
            {reset
              ? 'Use at least 12 characters. You’ll sign in again on each device.'
              : 'Enter the email address you used for ProjectDesk to request a reset link.'}
          </p>
        </div>
        {!reset ? (
          <RequestReset />
        ) : (
          <>
            {/^[0-9a-f]{64}$/.test(token) ? (
              <Form
                submit="Reset password"
                onSubmit={async ({ password, confirm }) => {
                  check(password, confirm)
                  await api('/auth/reset-password', 'POST', { token, password })
                  navigate('/login', {
                    replace: true,
                    state: { notice: 'Password reset successful. Log in with your new password.' },
                  })
                }}
              >
                <NewPassword />
              </Form>
            ) : (
              <p role="alert">Open the complete reset link or request another one.</p>
            )}
            <Link className="textLink" to="/forgot-password">
              Request a new link
            </Link>
          </>
        )}
        <Link className="textLink" to="/login">
          <ArrowLeft />
          Back to login
        </Link>
      </section>
    </main>
  )
}
