import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { z } from 'zod'
import { config } from '../server/config.js'
import { connect, User, Session } from '../server/models/index.js'
import { record } from '../server/services/audit.js'
import { password } from '../server/controllers/accounts.js'
const recover = process.argv.includes('--recover')
const admin = z
  .object({
    ADMIN_EMAIL: z.email().toLowerCase(),
    ADMIN_NAME: recover ? z.string().optional() : z.string().trim().min(1).max(90),
    ADMIN_PASSWORD: password,
  })
  .parse(process.env)
try {
  await connect(config.MONGO_URI)
  if (config.NODE_ENV === 'production' && admin.ADMIN_EMAIL.endsWith('@campus.test'))
    throw Error('Use a real college email in production.')
  const passwordHash = await bcrypt.hash(admin.ADMIN_PASSWORD, 12)
  await mongoose.connection.transaction(async () => {
    if (recover) {
      const user = await User.findOneAndUpdate(
        { role: 'admin', email: admin.ADMIN_EMAIL, active: true },
        {
          $set: { passwordHash },
          $unset: { googleSub: 1, googlePicture: 1, resetHash: 1, resetUntil: 1 },
          $inc: { revision: 1 },
        }
      )
      if (!user) throw Error('No matching administrator.')
      await Session.deleteMany({ user: user._id })
      await record(user, 'administrator.recovered')
    } else {
      if (await User.exists({ role: 'admin' })) throw Error('An administrator already exists.')
      const user = await User.create({
        name: admin.ADMIN_NAME,
        email: admin.ADMIN_EMAIL,
        role: 'admin',
        passwordHash,
      })
      await record(user, 'administrator.created')
    }
  })
  console.log('Administrator password set. Sign in to open the dashboard.')
} catch (e) {
  console.error(
    ['No matching administrator.', 'An administrator already exists.'].includes(e.message)
      ? e.message
      : 'Admin setup failed. Check credentials and connectivity.'
  )
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
