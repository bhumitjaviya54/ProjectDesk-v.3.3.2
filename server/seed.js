import bcrypt from 'bcrypt'
import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { config } from './config.js'
import { password } from './controllers/accounts.js'
import {
  connect,
  User,
  Project,
  SupervisionRequest,
  Feedback,
  Notification,
  ProjectFile,
  ProgressUpdate,
} from './models/index.js'
if (config.NODE_ENV !== 'development') throw Error('Development only')
const pass = password.parse(process.env.SEED_PASSWORD)
await connect(config.MONGO_URI)
function pdf(title, author) {
  const body =
    'BT /F1 20 Tf 54 720 Td (' +
    title +
    ') Tj /F1 12 Tf 0 -32 Td (Project proposal by ' +
    author +
    ') Tj 0 -32 Td (Objective: build and evaluate a working campus prototype.) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream',
  ]
  let data = '%PDF-1.4\n',
    xref = 'xref\n0 6\n0000000000 65535 f \n'
  objects.forEach((obj, i) => {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n'
    data += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  })
  return Buffer.from(
    data + xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + data.length + '\n%%EOF\n'
  )
}
const ago = (days) => new Date(Date.now() - days * 86400000)
try {
  if (await User.exists({})) throw Error('Seed requires a fresh development database.')
  await mkdir(config.dir, { recursive: true })
  const roles = [
    ['admin', 'Isha Shah', 'admin'],
    ['teacher', 'Dr. Neha Patel', 'teacher'],
    ['teacher', 'Dr. Rahul Mehta', 'rahul'],
    ['teacher', 'Prof. Anika Rao', 'anika'],
    ...[
      'Aarav Shah',
      'Diya Joshi',
      'Rohan Desai',
      'Nisha Kapoor',
      'Kabir Soni',
      'Riya Singh',
      'Aryan Patel',
      'Tara Joshi',
      'Vivan Jain',
      'Meera Shah',
      'Karan Roy',
      'Anaya Rao',
    ].map((name, i) => [
      'student',
      name,
      i === 0 ? 'student' : i === 11 ? 'new' : name.split(' ')[0].toLowerCase(),
    ]),
  ]
  const passwordHash = await bcrypt.hash(pass, 12)
  await mongoose.connection.transaction(async () => {
    const [admin, teacher, second, , ...students] = await User.insertMany(
      roles.map(([role, name, key]) => ({
        role,
        name,
        email: key + '@campus.test',
        department: 'Computer Engineering',
        passwordHash,
      }))
    )
    const titles = [
      'Smart Campus Navigation',
      'Library Seat Reservation',
      'AI Study Planner',
      'Campus Energy Monitor',
      'Accessible Lecture Notes',
      'Campus Ride Sharing',
      'Digital Attendance Portal',
      'Student Research Archive',
      'Smart Waste Sorting',
      'Indoor Air Quality',
      'Lab Inventory System',
    ]
    for (const [i, title] of titles.entries()) {
      const student = students[i],
        percent = [65, 40, 0, 0, 0, 100, 30, 0, 85, 0, 10][i]
      const approval = [3, 4, 9].includes(i) ? 'pending' : 'approved'
      const supervisor = percent ? (i === 6 ? second : teacher) : null
      const project = await Project.create({
        title,
        student,
        supervisor,
        approval,
        description: i
          ? 'A campus application to support students and staff with ' + title.toLowerCase() + '.'
          : 'An interactive campus map that helps students find classrooms, laboratories and accessible routes between buildings.',
        objectives:
          'Build a mobile-friendly prototype, test it with students and report usability findings.',
        technologies: ['React', 'Node.js', 'MongoDB'],
        percent,
        status: percent === 100 ? 'completed' : percent ? 'in_progress' : 'not_started',
        createdAt: ago(40 - i),
        updatedAt: ago(percent ? 2 : 40 - i),
      })
      const data = pdf(title, student.name),
        storageName = randomUUID()
      await writeFile(join(config.dir, storageName), data, { flag: 'wx' })
      await ProjectFile.create({
        project,
        uploader: student,
        storageName,
        size: data.length,
        mime: 'application/pdf',
        name: 'Project proposal.pdf',
        category: 'proposal',
        createdAt: ago(40 - i),
      })
      if (approval === 'pending') {
        await Notification.create({
          recipient: admin,
          project,
          kind: 'proposal',
          message: 'Proposal submitted by ' + student.name + ' • ' + title,
        })
        continue
      }
      await SupervisionRequest.create({
        project,
        student,
        teacher: supervisor || teacher,
        status: supervisor ? 'accepted' : 'pending',
        createdAt: ago(supervisor ? 22 : 1),
      })
      if (!supervisor) {
        await Notification.create({
          recipient: teacher,
          kind: 'request',
          message: student.name + ' requested supervision for ' + title,
        })
        continue
      }
      await ProgressUpdate.create({
        project,
        student,
        percent,
        message: i
          ? 'Finished the next set of prototype screens and documented test results.'
          : 'Integrated the campus map and added accessible route filters. Testing navigation on mobile devices next.',
        createdAt: ago(2),
      })
      if (!i) {
        await ProgressUpdate.create({
          project,
          student,
          percent: 35,
          message: 'Completed building search and initial route selection.',
          createdAt: ago(9),
        })
        await Feedback.create({
          project,
          teacher,
          message:
            'The map filters are easy to use. Please include a test route with step-free access in your next demo.',
          createdAt: ago(0.1),
        })
        await Notification.insertMany(
          [
            ['feedback', 'Dr. Neha Patel left feedback on your project', 0.1],
            ['assignment', 'Dr. Neha Patel accepted your supervision request', 22],
            ['proposal', 'Your project proposal was approved', 25],
          ].map(([kind, message, days]) => ({
            project,
            recipient: student,
            kind,
            message,
            createdAt: ago(days),
            read: days > 22,
          }))
        )
      }
    }
  })
  console.log('Seeded. Use student, new, teacher or admin @campus.test with SEED_PASSWORD.')
} finally {
  await mongoose.disconnect()
}
