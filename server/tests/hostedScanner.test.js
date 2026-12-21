import test from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import mongoose from 'mongoose'
import sharp from 'sharp'

const origin = 'https://example.edu'
Object.assign(process.env, {
    NODE_ENV: 'test',
    PROJECTDESK_VERCEL: '1',
    VERCEL: '',
    MONGO_URI_FILE: '',
    MONGO_URI: 'mongodb://127.0.0.1/test',
    APP_ORIGIN: origin,
    CLAMD_HOST: '',
    CLOUDMERSIVE_API_KEY: 'unit-test-key',
    MAX_FILE_MB: '4',
    DOTENV_CONFIG_PATH: 'missing',
})
const { scanHosted } = await import('../services/hostedScanner.js')
const { config } = await import('../config.js')
const pdf = Buffer.from('%PDF-1.4\n% Example submission\n%%EOF')
const upload = { buffer: pdf, originalname: 'private-student-name.pdf', mimetype: 'application/pdf' }
const clean = () => Response.json({ CleanResult: true, FoundViruses: [] })

test('scanner accepts only an explicit clean verdict and strips the sender and filename', async (t) => {
    const fake = t.mock.method(globalThis, 'fetch', async () => clean())
    await scanHosted(upload)
    const [endpoint, opts] = fake.mock.calls[0].arguments
    assert.equal(endpoint, 'https://api.cloudmersive.com/virus/scan/file')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.method, 'POST')
    assert.deepEqual(opts.headers, { Apikey: 'unit-test-key', Accept: 'application/json' })
    assert.deepEqual([...opts.body.keys()], ['inputFile'])
    const part = opts.body.get('inputFile')
    assert.equal(part.name, 'upload.pdf')
    assert.equal(part.type, 'application/pdf')
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), pdf)
    for (const [reply, expected] of [
        [Response.json({ CleanResult: false }), { status: 422 }],
        [Response.json({ CleanResult: true, FoundViruses: [{}] }), { status: 422 }],
        [Response.json({ CleanResult: 'true' }), { status: 503, code: 'SCAN_RESPONSE' }],
        [new Response('invalid JSON'), { status: 503, code: 'SCAN_RESPONSE' }],
        [new Response('', { status: 403 }), { status: 503, code: 'SCAN_KEY' }],
        [new Response('', { status: 429 }), { status: 503, code: 'SCAN_LIMIT' }],
        [new Response('', { status: 413 }), { status: 413 }],
        [new Response('', { status: 502 }), { status: 503, code: 'SCAN_SERVICE' }],
    ]) {
        fake.mock.mockImplementationOnce(async () => reply)
        await assert.rejects(scanHosted(upload), expected)
    }
    fake.mock.mockImplementationOnce(async () => {
        throw Error('timeout')
    })
    await assert.rejects(scanHosted(upload), { status: 503, code: 'SCAN_NETWORK' })
})

test(
    'Vercel submission saves a scanned PDF only, with private retrieval and profile scanning',
    { timeout: 90000 },
    async (t) => {
        const db = await MongoMemoryReplSet.create({
            binary: { version: '7.0.24' },
            replSet: { count: 1, storageEngine: 'wiredTiger' },
            instanceOpts: [{ args: process.platform === 'win32' ? [] : ['--nounixsocket'] }],
        })
        t.after(async () => {
            await mongoose.disconnect()
            await db.stop()
        })
        config.MONGO_URI = db.getUri('scantest')
        const { default: app } = await import('../../api/desk.js')
        const { DocumentBytes, ProjectFile, Project } = await import('../models/index.js')
        const fake = t.mock.method(globalThis, 'fetch', async () => clean())
        const call = request(app)
        const post = (path) => call.post(path).set('Origin', origin).set('X-ProjectDesk', '1')
        const ready = await call.get('/health/ready').expect(200)
        assert.equal(ready.body.scanner, 'configured-unverified')
        const creds = { email: 'student@example.edu', password: 'ordinary sample password' }
        await post('/api/auth/register')
            .send({ name: 'Student', ...creds })
            .expect(201)
        const login = await post('/api/auth/login').send(creds).expect(200)
        const cookie = login.headers['set-cookie'][0].split(';')[0]
        const me = await call.get('/api/auth/me').set('Cookie', cookie).expect(200)
        assert.equal(me.body.data.maxFileMB, 3)
        assert.equal(me.body.data.externalScan, true)
        assert.ok(!me.text.includes(config.CLOUDMERSIVE_API_KEY))
        const propose = (bytes = pdf, notice = true) => {
            const req = post('/api/projects')
                .set('Cookie', cookie)
                .field({
                    title: 'PDS',
                    description: 'Only',
                    objectives: 'Question bank',
                    technologies: 'Python',
                })
            if (notice) req.field('scanProvider', 'cloudmersive')
            return req.attach('file', bytes, 'Question Bank.pdf')
        }
        await propose(pdf, false).expect(409)
        await propose(Buffer.from('invalid')).expect(415)
        await propose(Buffer.alloc(3 * 1048576 + 1)).expect(413)
        assert.equal(fake.mock.callCount(), 0)
        fake.mock.mockImplementationOnce(async () => Response.json({ CleanResult: false }))
        await propose().expect(422)
        fake.mock.mockImplementationOnce(async () => new Response('private error', { status: 401 }))
        const refused = await propose().expect(503)
        assert.ok(!refused.text.includes('private error'))
        assert.match(refused.body.error.message, /scanning/)
        for (const model of [Project, ProjectFile, DocumentBytes])
            assert.equal(await model.countDocuments(), 0)
        const saved = await propose().expect(201)
        assert.equal(saved.body.data.approval, 'pending')
        await propose().expect(409)
        assert.equal(fake.mock.callCount(), 3)
        assert.equal(await DocumentBytes.countDocuments(), 1)
        const file = await ProjectFile.findOne()
        const path = '/api/files/' + file.id
        await call.get(path).expect(401)
        assert.deepEqual((await call.get(path).set('Cookie', cookie).expect(200)).body, pdf)
        const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'blue' } })
            .png()
            .toBuffer()
        await post('/api/profile/photos')
            .set('Cookie', cookie)
            .field('scanProvider', 'cloudmersive')
            .attach('file', png, 'me.png')
            .expect(201)
        assert.equal(fake.mock.callCount(), 4)
    }
)
