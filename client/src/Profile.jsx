import { useState, useRef, useEffect } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { LogOut, Check, KeyRound, Trash2, UserRound, Link2, ImagePlus, Plus } from 'lucide-react'
import { Avatar, Busy, Form, Field, Modal, fmt, date, useDesk } from './ui'
import { api } from './api'
import { Google } from './Auth'
import { PasswordChange, RequestReset } from './security'

function Photos() {
  const { profile, updateProfile, user, show, maxFileMB, externalScan } = useDesk()
  const input = useRef()
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [remove, confirm] = useState(null),
    [progress, setProgress] = useState(null)
  const { photos } = profile
  const room = 4 - photos.length
  async function act(fn) {
    setBusy(true)
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
      setProgress(null)
      confirm(null)
    }
  }
  function upload(e) {
    const chosen = Array.from(e.target.files)
    e.target.value = ''
    if (!chosen.length) return
    if (chosen.length > room)
      return fail('You can upload ' + room + ' more ' + (room === 1 ? 'photo.' : 'photos.'))
    if (
      chosen.some((f) => !['image/jpeg', 'image/png'].includes(f.type) || f.size > maxFileMB * 1048576)
    )
      return fail('Choose JPG or PNG images up to ' + maxFileMB + ' MB each.')
    act(async () => {
      for (const [i, file] of chosen.entries()) {
        const data = new FormData()
        data.append('file', file)
        if (externalScan) data.set('scanProvider', 'cloudmersive')
        setProgress((100 * i) / chosen.length)
        updateProfile(
          await api('/profile/photos', 'POST', data, (n) => setProgress((100 * i + n) / chosen.length))
        )
      }
      show(chosen.length === 1 ? 'Photo added.' : 'Photos added.')
    })
  }
  function edit(key, method) {
    act(async () => {
      updateProfile(await api('/profile/photos/' + key, method, method === 'PATCH' ? {} : undefined))
      show(method === 'DELETE' ? 'Photo deleted.' : 'Profile photo updated.')
    })
  }
  return (
    <section className="card photoCard">
      <div className="photoCover" />
      <div className="identity">
        <Avatar user={user} />
        <h2>{user.name}</h2>
        <p>{user.email}</p>
        <span className="rolePill">{fmt(user.role)}</span>
      </div>
      <div className="between">
        <h3>Profile photos</h3>
        <small>{photos.length} of 4</small>
      </div>
      {room > 0 && externalScan && (
        <small>Cloudmersive receives each selected photo for malware scanning before it is saved.</small>
      )}
      <div className="photoGrid">
        {photos.map((key, i) => (
          <div className="photoSlot" key={key}>
            <button
              aria-label={
                i === 0 ? 'Current profile photo' : 'Use photo ' + (i + 1) + ' as profile photo'
              }
              disabled={busy || i === 0}
              className={i === 0 ? 'selectedPhoto' : 'otherPhoto'}
              onClick={() => edit(key, 'PATCH')}
            >
              <img src={'/api/profile/photos/' + key} alt={'Photo ' + (i + 1)} />
              {i === 0 && (
                <span>
                  <Check />
                </span>
              )}
            </button>
            <button
              type="button"
              className="removePhoto"
              aria-label={'Delete photo ' + (i + 1)}
              disabled={busy}
              onClick={() => confirm(key)}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        {Array.from({ length: room }, (_, i) => (
          <button
            key={i}
            className="addPhoto"
            aria-label="Add photo"
            disabled={busy}
            onClick={() => input.current.click()}
          >
            <Plus />
          </button>
        ))}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept="image/jpeg,image/png"
        aria-label="Choose profile photos"
        onChange={upload}
      />
      {progress !== null && <progress aria-label="Uploading photos" value={progress} max={100} />}
      {error && <p role="alert">{error}</p>}
      {room > 0 && (
        <button
          type="button"
          className="outlineBtn w-full"
          disabled={busy}
          onClick={() => input.current.click()}
        >
          <ImagePlus />
          {busy ? 'Saving…' : 'Upload photos'}
        </button>
      )}
      <small>
        {room ? 'JPG or PNG, up to ' + maxFileMB + ' MB each.' : 'Remove a photo to upload another.'}{' '}
        {profile.googlePicture && !photos.length
          ? 'Your Google photo is used by default. Upload a photo to replace it.'
          : profile.googlePicture && photos.length === 1
            ? 'Your upload stays selected when you sign in with Google. Remove it to use your Google photo again.'
            : photos.length > 1
              ? 'Select a photo to use it beside your name.'
              : 'The first photo appears beside your name.'}
      </small>
      {remove && (
        <Modal title="Delete this photo?" close={() => confirm(null)} busy={busy}>
          <p className="my-4">This permanently removes the photo from your account.</p>
          <div className="actions">
            <button className="outlineBtn" disabled={busy} onClick={() => confirm(null)}>
              Cancel
            </button>
            <button className="danger" disabled={busy} onClick={() => edit(remove, 'DELETE')}>
              Delete photo
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
function GoogleSettings() {
  const { profile, loadProfile, campus, show, user } = useDesk()
  const [error, fail] = useState('')
  const connected = profile.googleLinked
  async function done(value) {
    await loadProfile()
    show(value ? 'Google sign-in connected.' : 'Google disconnected.')
  }
  return (
    <section id="google" className="card settingsCard">
      <div className="between">
        <h2>
          <Link2 />
          Google sign-in
        </h2>
        <span className={'connection ' + (connected ? 'linked' : '')}>
          {connected ? 'Connected' : 'Not connected'}
        </span>
      </div>
      {connected ? (
        <>
          <p>Connected to {user.email}.</p>
          {profile.googleOnly ? (
            <small>Set a password before disconnecting Google.</small>
          ) : (
            <button
              className="redLink"
              onClick={async () => {
                if (
                  !window.confirm(
                    'Disconnect Google and sign out your other devices? You will need your password next time.'
                  )
                )
                  return
                try {
                  await api('/auth/google/link', 'DELETE')
                  await done(false)
                } catch (e) {
                  fail(e.message)
                }
              }}
            >
              Disconnect Google
            </button>
          )}
        </>
      ) : (
        <>
          <p>Use the Google account matching your email. Connecting it signs out your other devices.</p>
          <Google client={campus.google} link onResult={() => done(true)} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
export default function Profile() {
  const { logout } = useDesk()
  return (
    <>
      <div className="profileActions">
        <button className="redLink" onClick={logout}>
          <LogOut />
          Sign out
        </button>
      </div>
      <ProfileContent />
    </>
  )
}
function ProfileContent() {
  const { profile, updateProfile, user, exit, show, profileError, loadProfile } = useDesk()
  const location = useLocation()
  useEffect(() => {
    if (profile && location.hash) {
      const target = document.getElementById(location.hash.slice(1))
      target?.scrollIntoView?.({ block: 'start' })
    }
  }, [location.key, !!profile])
  if (profileError && !profile)
    return (
      <div role="alert">
        {profileError}{' '}
        <button className="textLink" onClick={loadProfile}>
          Retry
        </button>
      </div>
    )
  if (!profile) return <Busy />
  return (
    <div className="profilePage">
      <div className="stack">
        <Photos />
        <section className="card settingsCard">
          <h2>
            <UserRound />
            Account details
          </h2>
          <Form
            key={profile.name}
            submit="Save name"
            onSubmit={async (data) => {
              updateProfile(await api('/profile', 'PATCH', data))
              show('Name saved.')
            }}
          >
            <Field
              name="name"
              label="Full name"
              maxLength={90}
              autoComplete="name"
              defaultValue={profile.name}
            />
          </Form>
          <dl className="detailList">
            {user.department && (
              <>
                <dt>Department</dt>
                <dd>{user.department}</dd>
              </>
            )}
            <dt>Member since</dt>
            <dd>{date(profile.createdAt)}</dd>
          </dl>
        </section>
      </div>
      <div className="stack">
        <GoogleSettings />
        <section id="password" className="card settingsCard">
          <h2>
            <KeyRound />
            {profile.googleOnly ? 'Set a password' : 'Change password'}
          </h2>
          {profile.googleOnly ? (
            <>
              <p>Verify your email to add a ProjectDesk password alongside Google sign-in.</p>
              <RequestReset email={user.email} />
            </>
          ) : (
            <>
              <PasswordChange exit={exit} />
              <Link className="textLink" to="/forgot-password">
                Forgot your password?
              </Link>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
