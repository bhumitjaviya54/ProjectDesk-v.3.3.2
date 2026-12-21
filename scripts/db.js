import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
const dbPath = resolve('.local-db')
mkdirSync(dbPath, { recursive: true })
const db = await MongoMemoryReplSet.create({
  binary: { version: '7.0.24' },
  replSet: { count: 1, name: 'rs0', storageEngine: 'wiredTiger', ip: '127.0.0.1' },
  instanceOpts: [{ args: process.platform === 'win32' ? [] : ['--nounixsocket'], dbPath, port: 27017 }],
})
console.log('Development MongoDB ready on 127.0.0.1:27017. Leave this terminal open.')
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    await db.stop({ doCleanup: false })
    process.exit()
  })
