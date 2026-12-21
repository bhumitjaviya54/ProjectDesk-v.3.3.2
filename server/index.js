import mongoose from 'mongoose'
import { mkdir } from 'node:fs/promises'
import { config, prod } from './config.js'
import { connect, User } from './models/index.js'
import { build } from './app.js'
try {
  await mkdir(config.dir, { recursive: true, mode: 0o700 })
  await connect(config.MONGO_URI)
  if (prod && (await User.exists({ email: /@campus\.test$/i }))) {
    console.error('Demo accounts detected. Use a separate production database.')
    process.exit(1)
  }
  const { server, io } = build()
  server.listen(config.PORT, config.BIND_HOST, () =>
    console.log('ProjectDesk API running on port ' + config.PORT)
  )
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      setTimeout(() => process.exit(1), 35000).unref()
      io.close(async () => {
        await mongoose.disconnect()
        process.exit(0)
      })
    })
} catch (err) {
  console.error(
    'Startup failed. Check database TLS, replica set, credentials and storage permissions.',
    err.name,
    err.code || ''
  )
  process.exit(1)
}
