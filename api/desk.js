import '../server/vercel-env.js'
import { waitUntil } from '@vercel/functions'
import { build } from '../server/app.js'
import { database, cloudRoute } from '../server/services/cloud.js'

const { app } = build({ database, cloudRoute })
app.locals.background = waitUntil
export default app
