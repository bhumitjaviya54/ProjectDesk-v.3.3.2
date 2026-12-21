import { useState } from 'react'
import { useRemote, useDesk, Field, Form, Modal, Select } from './ui'
import { api } from './api'
export default function Actions({ action, close }) {
  const { refresh, maxFileMB, externalScan, show } = useDesk()
  const [busy, setBusy] = useState(false)
  const { kind, item: p = {}, value } = action
  const project = '/projects/' + p._id
  const file = (
    <label>
      Document
      <input required name="file" type="file" accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg" />
      <small>PDF, DOCX, PPTX, PNG or JPG up to {maxFileMB} MB</small>
      {externalScan && (
        <small>Cloudmersive receives this file for malware scanning before it is saved.</small>
      )}
    </label>
  )
  let title,
    submit,
    fields,
    send,
    danger = false
  switch (kind) {
    case 'proposal':
      title = p._id ? 'Revise proposal' : 'New proposal'
      submit = 'Submit proposal'
      fields = (
        <>
          <Field label="Project title" name="title" maxLength={140} defaultValue={p.title} />
          <Field
            area
            label="Description"
            name="description"
            maxLength={6000}
            defaultValue={p.description}
          />
          <Field
            area
            label="Objectives"
            name="objectives"
            maxLength={3000}
            defaultValue={p.objectives}
          />
          <Field
            label="Technologies (comma separated)"
            name="technologies"
            maxLength={1300}
            defaultValue={p.technologies?.join(', ')}
            placeholder="React, Node.js, MongoDB"
          />
          {file}
        </>
      )
      send = (_, data, progress) => api('/projects', 'POST', data, progress)
      break
    case 'progress':
      title = 'Add progress update'
      submit = 'Post update'
      fields = (
        <>
          <Field
            label="Project completion (%)"
            type="number"
            min={p.percent}
            max="100"
            name="percent"
            defaultValue={p.percent}
          />
          <Field area label="What have you completed?" name="message" maxLength={3000} />
          <small>
            Progress can only increase. Posting 100% completes the project and closes progress updates.
          </small>
        </>
      )
      send = (d) => api(project + '/progress', 'POST', { ...d, percent: Number(d.percent) })
      break
    case 'feedback':
      title = 'Give feedback'
      submit = 'Send feedback'
      fields = (
        <>
          <p>
            {p.title} · {p.student.name}
          </p>
          <Field area label="Feedback for the student" name="message" maxLength={3000} />
        </>
      )
      send = (d) => api(project + '/feedback', 'POST', d)
      break
    case 'upload':
      title = 'Upload project file'
      submit = 'Upload file'
      fields = (
        <>
          <Select
            name="category"
            label="Category"
            options={[
              ['report', 'Report'],
              ['presentation', 'Presentation'],
              ['other', 'Other'],
            ]}
          />
          {file}
        </>
      )
      send = (_, data, progress) => api(project + '/files', 'POST', data, progress)
      break
    case 'delete':
      title = 'Delete file?'
      danger = true
      submit = 'Delete permanently'
      fields = <p>This permanently removes “{p.name}” for everyone with access.</p>
      send = () => api('/files/' + p._id, 'DELETE')
      break
    case 'decision':
      danger = value === 'rejected'
      title = submit = danger ? 'Reject proposal' : 'Approve proposal'
      fields = (
        <>
          <p>{p.title}</p>
          <Field
            area
            name="note"
            label={danger ? 'Reason for rejection' : 'Review note (optional)'}
            required={danger}
            maxLength={2000}
          />
        </>
      )
      send = (d) => api(project + '/decision', 'PATCH', { ...d, approval: value })
      break
    case 'request':
      title = 'Request supervision?'
      submit = 'Send request'
      fields = (
        <p>
          Ask {value.name} to supervise “{p.title}”? You can have one pending request at a time.
        </p>
      )
      send = () => api(project + '/requests', 'POST', { teacher: value._id })
      break
    case 'respond':
      danger = value === 'rejected'
      title = submit = danger ? 'Reject request' : 'Accept request'
      fields = (
        <>
          <p>
            {p.student.name} · {p.project.title}
          </p>
          {danger ? (
            <Field name="note" label="Reason (optional)" required={false} maxLength={500} />
          ) : (
            <p>You will become the supervisor for this project.</p>
          )}
        </>
      )
      send = (d) => api('/requests/' + p._id, 'PATCH', { ...d, status: value })
      break
    case 'assign':
      title = 'Manage supervisor'
      submit = 'Confirm assignment'
      fields = (
        <>
          <p>{p.title}</p>
          <SupervisorPicker current={p.supervisor} />
          <small>
            This replaces the current assignment and closes any pending request. The former supervisor
            loses access.
          </small>
        </>
      )
      send = (d) => api(project + '/supervisor', 'PATCH', { teacher: d.teacher || null })
      break
    case 'account':
      title = p._id ? 'Edit account' : 'Create account'
      submit = p._id ? 'Save changes' : 'Create account'
      fields = (
        <>
          {!p._id && (
            <Select
              name="role"
              label="Role"
              options={[
                ['student', 'Student'],
                ['teacher', 'Teacher'],
              ]}
            />
          )}
          <Field name="name" label="Full name" maxLength={90} defaultValue={p.name} />
          <Field
            name="email"
            label="Email address"
            type="email"
            maxLength={254}
            defaultValue={p.email}
          />
          <Field
            name="department"
            label="Department (optional)"
            required={false}
            maxLength={100}
            defaultValue={p.department}
          />
          <Field
            name="password"
            type="password"
            autoComplete="new-password"
            label={p._id ? 'New password (leave blank to keep)' : 'Password'}
            required={!p._id}
            minLength={12}
            maxLength={72}
          />
          <small>
            12 characters minimum, up to 72 UTF-8 bytes. Share passwords privately. Users can change them in My profile.
          </small>
        </>
      )
      send = (d) => {
        if (!d.password) delete d.password
        if (d.email === p.email) delete d.email
        return p._id ? api('/users/' + p._id, 'PATCH', d) : api('/users', 'POST', d)
      }
      break
    case 'toggle':
      danger = p.active
      title = submit = p.active ? 'Deactivate account' : 'Reactivate account'
      fields = (
        <p>
          {p.name} {p.active ? 'will be signed out and lose access.' : 'will be able to sign in again.'}
        </p>
      )
      send = () => api('/users/' + p._id, 'PATCH', { active: !p.active })
      break
  }
  async function handle(d, data, progress) {
    if (d.file?.size > maxFileMB * 1048576) throw Error('Select a file under ' + maxFileMB + ' MB.')
    if (externalScan && d.file) data.set('scanProvider', 'cloudmersive')
    setBusy(true)
    try {
      await send(d, data, progress)
      close()
      show('Changes saved.')
      await refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal {...{ title, close, busy }}>
      <Form {...{ submit, close, danger }} onSubmit={handle}>
        {fields}
      </Form>
    </Modal>
  )
}

function SupervisorPicker({ current }) {
  const [term, search] = useState(''),
    [chosen, choose] = useState(current?._id || '')
  const { data, error } = useRemote(
    '/users?role=teacher&active=active&limit=20&q=' + encodeURIComponent(term)
  )
  const choices = data?.items || []
  const selected = choices.some((u) => u._id === chosen)
  return (
    <>
      <Field
        label="Find a teacher by name or email"
        value={term}
        maxLength={80}
        required={false}
        onChange={(e) => {
          search(e.target.value)
          choose(current?._id || '')
        }}
      />
      {error && <p role="alert">{error}</p>}
      <Select
        label="Supervisor"
        name="teacher"
        value={chosen}
        onChange={(e) => choose(e.target.value)}
        options={[
          ['', 'Unassigned'],
          ...(current && !selected && chosen === current._id ? [[current._id, current.name]] : []),
          ...choices.map((u) => [u._id, u.name + ' · ' + u.email]),
        ]}
      />
      {data?.total > 20 && <small>Showing the first 20 results. Refine your search to see more.</small>}
    </>
  )
}
