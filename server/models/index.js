import mongoose, { Schema, model } from 'mongoose'
mongoose.set('transactionAsyncLocalStorage', true)
const ref = (name, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required })
const str = (maxlength, required = true) => ({ type: String, trim: true, maxlength, required })
const oneOf = (values, initial) => ({ type: String, enum: values, default: initial, required: true })
function define(name, fields, indexes = []) {
  const schema = new Schema(fields, { timestamps: true })
  for (const [keys, opts] of indexes) schema.index(keys, opts)
  return model(name, schema)
}
export const User = define(
  'User',
  {
    name: str(90),
    googlePicture: { ...str(2048, false), select: false },
    googleOnly: { type: Boolean, default: false },
    googleSub: { ...str(255, false), unique: true, sparse: true, select: false },
    email: { ...str(254), lowercase: true, unique: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    role: oneOf(['student', 'teacher', 'admin']),
    resetHash: { type: String, select: false, index: true, sparse: true },
    resetUntil: { type: Date, select: false },
    passwordHash: { ...str(100), select: false },
    active: { type: Boolean, default: true },
    department: str(100, false),
    revision: { type: Number, default: 0, select: false },
  },
  [[{ role: 1, active: 1, name: 1 }], [{ name: 1, _id: 1 }]]
)
export const Gallery = define('Gallery', {
  owner: { ...ref('User'), unique: true },
  photos: {
    type: [{ jpeg: { type: Buffer, required: true } }],
    validate: (photos) => photos.length <= 4,
  },
})
export const Session = define(
  'Session',
  {
    user: ref('User'),
    digest: { ...str(64), unique: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  [[{ user: 1 }]]
)
export const Challenge = define('Challenge', {
  digest: { ...str(64), unique: true },
  expiresAt: { type: Date, required: true, expires: 0 },
})
export const Project = define(
  'Project',
  {
    student: { ...ref('User'), unique: true },
    supervisor: { ...ref('User', false), default: null },
    title: str(140),
    description: str(6000),
    objectives: str(3000),
    technologies: { type: [str(60)], validate: (v) => v.length >= 1 && v.length <= 20 },
    approval: oneOf(['pending', 'approved', 'rejected'], 'pending'),
    decisionNote: str(2000, false),
    reviewer: ref('User', false),
    reviewedAt: Date,
    status: oneOf(['not_started', 'in_progress', 'completed'], 'not_started'),
    percent: { type: Number, min: 0, max: 100, default: 0 },
    revision: { type: Number, default: 0 },
  },
  [
    [{ updatedAt: -1, _id: -1 }],
    [{ supervisor: 1, updatedAt: -1, _id: -1 }],
    [{ approval: 1, updatedAt: -1 }],
    [{ status: 1 }],
    [{ title: 1 }],
  ]
)
export const SupervisionRequest = define(
  'SupervisionRequest',
  {
    project: ref('Project'),
    teacher: ref('User'),
    student: ref('User'),
    status: oneOf(['pending', 'accepted', 'rejected', 'cancelled'], 'pending'),
    note: str(500, false),
  },
  [
    [{ project: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } }],
    [{ teacher: 1, createdAt: -1, _id: -1 }],
    [{ teacher: 1, status: 1, createdAt: -1 }],
    [{ student: 1, createdAt: -1 }],
  ]
)
const history = [[{ project: 1, createdAt: -1 }]]
export const ProgressUpdate = define(
  'ProgressUpdate',
  {
    project: ref('Project'),
    student: ref('User'),
    message: str(3000),
    percent: { type: Number, min: 0, max: 100, required: true },
  },
  history
)
export const Feedback = define(
  'Feedback',
  { project: ref('Project'), teacher: ref('User'), message: str(3000) },
  history
)
// Store bytes separately so project queries cannot serialize file content.
export const DocumentBytes = define('DocumentBytes', {
  storageName: { ...str(50), unique: true },
  bytes: { type: Buffer, required: true, select: false },
})
export const ProjectFile = define(
  'ProjectFile',
  {
    project: ref('Project'),
    uploader: ref('User'),
    storageName: { ...str(50), unique: true, select: false },
    name: str(200),
    mime: str(120),
    size: { type: Number, min: 1, required: true },
    category: oneOf(['proposal', 'report', 'presentation', 'other']),
  },
  [...history, [{ createdAt: -1, _id: -1 }], [{ uploader: 1, createdAt: -1 }]]
)
export const Audit = define('Audit', { actor: ref('User'), event: str(70), target: str(40, false) }, [
  [{ createdAt: -1, _id: -1 }],
  [{ actor: 1, createdAt: -1 }],
])
export const Notification = define(
  'Notification',
  {
    recipient: ref('User'),
    project: ref('Project', false),
    message: str(450),
    kind: oneOf(['request', 'assignment', 'proposal', 'progress', 'file', 'feedback']),
    read: { type: Boolean, default: false },
  },
  [[{ recipient: 1, createdAt: -1, _id: -1 }], [{ recipient: 1, read: 1 }]]
)
export async function connect(uri, maxPoolSize = 40) {
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize,
    waitQueueTimeoutMS: 5000,
    socketTimeoutMS: 30000,
  })
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName && hello.msg !== 'isdbgrid')
    throw Error('MongoDB replica set required. Use npm run db or Atlas.')
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
}
