import { config } from '../config.js'
import * as profile from '../controllers/profile.js'
import * as recovery from '../controllers/recovery.js'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { auth, only } from '../middleware/auth.js'
import { upload } from '../middleware/upload.js'
import * as accounts from '../controllers/accounts.js'
import * as projects from '../controllers/projects.js'
import * as files from '../controllers/files.js'
import * as google from '../controllers/google.js'
const api = Router()
const admin = only('admin'),
  teacher = only('teacher'),
  student = only('student')
api.get('/public/config', (req, res) =>
  res.json({
    data: {
      name: config.COLLEGE_NAME,
      google: config.GOOGLE_CLIENT_ID,
      ...(config.cloud ? { realtime: '/api/realtime/socket.io' } : {}),
    },
  })
)
api.post(
  '/auth/login',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { error: { message: 'Too many attempts. Try again in 15 minutes.' } },
  }),
  rateLimit({
    windowMs: 900000,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) =>
      typeof req.body?.email === 'string'
        ? req.body.email.toLowerCase().trim().slice(0, 254)
        : 'unknown',
    message: { error: { message: 'Too many attempts. Try again in 15 minutes.' } },
  }),
  accounts.login
)
const limitPublic = (limit) =>
  rateLimit({
    windowMs: 900000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { message: 'Too many attempts. Please try again later.' } },
  })
api.post(
  '/auth/forgot-password',
  limitPublic(15),
  rateLimit({
    windowMs: 900000,
    limit: 4,
    keyGenerator: (req) =>
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase().slice(0, 254)
        : 'unknown',
    message: { error: { message: 'Please wait 15 minutes before requesting another link.' } },
  }),
  recovery.forgot
)
api.post('/auth/reset-password', limitPublic(20), recovery.reset)
api.post('/auth/register', limitPublic(12), accounts.register)
api.post('/auth/google/register', limitPublic(12), google.googleRegister)
api.post('/auth/nonce', limitPublic(60), google.nonce)
api.post('/auth/google', limitPublic(30), google.google)
api.use(auth)
api.get('/auth/me', accounts.me)
api.post('/auth/logout', accounts.logout)
api.post(
  '/auth/password',
  rateLimit({
    windowMs: 900000,
    limit: 8,
    keyGenerator: (req) => String(req.user._id),
    message: { error: { message: 'Please wait 15 minutes before trying again.' } },
  }),
  accounts.changePassword
)
api.use(
  rateLimit({
    windowMs: 60000,
    limit: 240,
    keyGenerator: (req) => String(req.user._id),
    message: { error: { message: 'Too many requests. Wait a minute and try again.' } },
  })
)
api.post('/auth/google/link', limitPublic(10), google.link)
api.delete('/auth/google/link', google.unlink)
api.get('/profile', profile.details)
api.patch('/profile', profile.rename)
const scanLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  keyGenerator: (req) => String(req.user._id),
  skip: () => !config.externalScan,
  message: { error: { message: 'Too many upload attempts. Try again in 15 minutes.' } },
})
api.post('/profile/photos', scanLimit, upload, profile.add)
api.get('/profile/photos/:id', profile.view)
api.patch('/profile/photos/:id', profile.primary)
api.delete('/profile/photos/:id', profile.remove)
api.get('/audit', admin, accounts.audit)
api.get('/teacher-stats', teacher, accounts.teacherStats)
api.get('/users', only('admin', 'student'), accounts.users)
api.post('/users', admin, accounts.createUser)
api.patch('/users/:id', admin, accounts.editUser)
api.get('/stats', admin, accounts.stats)
api.get('/projects', projects.list)
api.get('/projects/:id/history', projects.history)
api.get('/projects/:id', projects.detail)
api.post('/projects', student, scanLimit, upload, projects.propose)
api.patch('/projects/:id/decision', admin, projects.decide)
api.patch('/projects/:id/supervisor', admin, projects.reassign)
api.post('/projects/:id/requests', student, projects.requestTeacher)
api.post('/projects/:id/progress', student, projects.progress)
api.post('/projects/:id/feedback', teacher, projects.feedback)
api.get('/requests', projects.requests)
api.patch('/requests/:id', teacher, projects.respond)
api.post('/projects/:id/files', student, scanLimit, upload, files.submit)
api.get('/files', files.list)
api.get('/files/:id', files.download)
api.delete('/files/:id', only('admin', 'student'), files.remove)
api.get('/notifications', accounts.notifications)
api.patch('/notifications/:id/read', accounts.read)
export default api
