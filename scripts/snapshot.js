import mongoose from 'mongoose'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { config } from '../server/config.js'
import { connect, Session, ProjectFile, User } from '../server/models/index.js'

// Run under deploy/backup.sh with the sole app stopped. The stream contains
// password hashes and private documents. Pipe it directly to age.
const models = Object.values(mongoose.models).filter((m) => m !== Session && m.modelName !== 'Challenge')
const { EJSON } = mongoose.mongo.BSON
const digest = createHash('sha256')
function path(row) {
  if (!/^[0-9a-f-]{36}$/.test(row.storageName)) throw Error('Invalid name')
  return join(config.dir, row.storageName)
}
async function output(obj) {
  const line = EJSON.stringify(obj) + '\n'
  digest.update(line)
  if (!process.stdout.write(line)) await once(process.stdout, 'drain')
}
async function save() {
  if (process.stdout.isTTY || !(await User.exists({ role: 'admin' })))
    throw Error('Missing administrator or unsafe output')
  await output({ format: 'projectdesk-v2', createdAt: new Date() })
  for (const model of models) {
    for await (const row of model.collection.find({})) {
      if (model === User) {
        delete row.resetHash
        delete row.resetUntil
      }
      let bytes
      if (model === ProjectFile) {
        const content = await readFile(path(row))
        if (content.length !== row.size) throw Error('File size mismatch')
        bytes = content.toString('base64')
      }
      await output({ model: model.modelName, row, bytes })
    }
  }
  process.stdout.write(JSON.stringify({ checksum: digest.digest('hex') }) + '\n')
}
async function restore() {
  await mkdir(config.dir, { recursive: true, mode: 0o700 })
  if ((await readdir(config.dir)).length) throw Error('Non-empty upload directory')
  for (const model of [...models, Session])
    if (await model.exists({})) throw Error('Database must be empty')
  let started = false,
    complete = false
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (complete) throw Error('Trailing data')
    const item = EJSON.parse(line)
    if (item.checksum) {
      if (!started || item.checksum !== digest.digest('hex')) throw Error('Invalid checksum')
      complete = true
      continue
    }
    digest.update(line + '\n')
    if (!started) {
      if (item.format !== 'projectdesk-v2') throw Error('Unsupported snapshot')
      started = true
      continue
    }
    const model = models.find((m) => m.modelName === item.model)
    if (!model || !item.row?._id) throw Error('Invalid record')
    if (model === ProjectFile) {
      const bytes = Buffer.from(item.bytes, 'base64')
      if (bytes.length !== item.row.size) throw Error('Bad file size')
      await writeFile(path(item.row), bytes, { flag: 'wx', mode: 0o600 })
    }
    await model.collection.insertOne(item.row)
  }
  if (!complete || !(await User.exists({ role: 'admin' }))) throw Error('Incomplete backup')
  console.error('Restored records and files. Sessions excluded. Verify before switching traffic.')
}
try {
  await connect(config.MONGO_URI)
  if (process.argv[2] === 'save') await save()
  else if (process.argv[2] === 'restore') await restore()
  else throw Error('Invalid mode')
} catch (e) {
  console.error(
    'Snapshot operation failed. Check database, archive, file permissions and empty restore target.',
    e.name,
    e.code || ''
  )
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
