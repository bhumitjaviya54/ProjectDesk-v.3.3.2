import 'dotenv/config'
import mongoose from 'mongoose'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { resolve, relative, isAbsolute } from 'node:path'
const cloud = process.env.PROJECTDESK_VERCEL === '1'
const parsed = z
  .object({
    NODE_ENV: z.enum(['test', 'development', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    BIND_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(1).default(0),
    MONGO_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
    APP_ORIGIN: z.url().refine((s) => new URL(s).origin === s && /^https?:/.test(s)),
    MAX_FILE_MB: z.coerce.number().int().min(1).max(20).default(10),
    PROJECT_QUOTA_MB: z.coerce.number().int().min(1).max(5000).default(250),
    UPLOAD_DIR: z.string().trim().min(1).default('./uploads'),
    SESSION_HOURS: z.coerce.number().int().min(1).max(168).default(12),
    COLLEGE_NAME: z.string().trim().min(1).max(90).default('ProjectDesk'),
    SUPPORT_EMAIL: z.email().optional(),
    SMTP_HOST: z.string().trim().default(''),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().default(''),
    SMTP_PASS: z.string().default(''),
    SMTP_FROM: z.union([z.email(), z.literal('')]).default(''),
    LOCAL_RESET_PREVIEW: z.string().optional(),
    GOOGLE_CLIENT_ID: z
      .string()
      .regex(/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/)
      .optional(),
    CLOUDMERSIVE_API_KEY: z.string().trim().default(''),
    CLAMD_HOST: z.string().trim().min(1).optional(),
    CLAMD_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  })
  .safeParse({
    ...process.env,
    ...(cloud ? { TRUST_PROXY_HOPS: 1, CLAMD_HOST: process.env.CLAMD_HOST || undefined } : {}),
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || undefined,
    MONGO_URI: process.env.MONGO_URI_FILE
      ? readFileSync(process.env.MONGO_URI_FILE, 'utf8').trim()
      : process.env.MONGO_URI,
  })
if (!parsed.success)
  throw Error(
    'Missing or invalid configuration: ' + parsed.error.issues.map((i) => i.path[0]).join(', ')
  )
const env = parsed.data
export const prod = env.NODE_ENV === 'production'
if (env.SMTP_HOST && (!env.SMTP_USER || !env.SMTP_PASS || !env.SMTP_FROM))
  throw Error('Set SMTP_USER, SMTP_PASS and SMTP_FROM with SMTP_HOST.')
if (prod) {
  if (
    !env.APP_ORIGIN.startsWith('https://') ||
    (!cloud && !env.CLAMD_HOST) ||
    !env.SUPPORT_EMAIL ||
    process.env.SEED_PASSWORD
  )
    throw Error(
      cloud
        ? 'Vercel requires an HTTPS origin, SUPPORT_EMAIL and no SEED_PASSWORD.'
        : 'Production requires an HTTPS origin, CLAMD_HOST, SUPPORT_EMAIL and no SEED_PASSWORD.'
    )
  let options
  try {
    options = new mongoose.mongo.MongoClient(env.MONGO_URI).options
  } catch {
    throw Error('Invalid database configuration.')
  }
  if (
    !options.tls ||
    options.tlsInsecure ||
    options.tlsAllowInvalidCertificates ||
    options.tlsAllowInvalidHostnames ||
    options.rejectUnauthorized === false ||
    !options.credentials?.username ||
    !options.credentials?.password ||
    ['admin', 'test', 'local', 'config'].includes(options.dbName)
  )
    throw Error('Use authenticated TLS with a dedicated database and verified certificates.')
}
// Stay below the default Vercel function request limit, including multipart headers.
// A private daemon always wins. Never fall back to sending a document off-site.
const externalScan = cloud && !env.CLAMD_HOST && Boolean(env.CLOUDMERSIVE_API_KEY)
// Reserve room for multipart boundaries within the hosted scanner's free request limit.
if (cloud) env.MAX_FILE_MB = Math.min(externalScan ? 3 : 4, env.MAX_FILE_MB)
if (env.MAX_FILE_MB > env.PROJECT_QUOTA_MB) throw Error('Project quota must be at least MAX_FILE_MB.')
export const config = {
  ...env,
  cloud,
  externalScan,
  dir: resolve(env.UPLOAD_DIR),
  maxBytes: env.MAX_FILE_MB * 1048576,
  ttl: env.SESSION_HOURS * 3600000,
}
for (const folder of ['dist', 'client', 'node_modules']) {
  const path = relative(resolve(folder), config.dir)
  if (!isAbsolute(path) && !path.startsWith('..')) throw Error('Keep uploads outside ' + folder)
}
