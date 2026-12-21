import nodemailer from 'nodemailer'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { config } from '../config.js'

export function resetDelivery(settings = config) {
  if (settings.SMTP_HOST) {
    const transport = nodemailer.createTransport({
      host: settings.SMTP_HOST,
      port: settings.SMTP_PORT,
      secure: settings.SMTP_PORT === 465,
      requireTLS: true,
      auth: { user: settings.SMTP_USER, pass: settings.SMTP_PASS },
      connectionTimeout: 10000,
      socketTimeout: 20000,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
    return {
      async send(to, url) {
        await transport.sendMail({
          from: settings.SMTP_FROM,
          to,
          subject: 'Reset your ProjectDesk password',
          text: [
            'Use this link to choose your new ProjectDesk password.',
            url,
            'It expires in 15 minutes and can be used once. If you did not request a password reset, ignore this email.',
          ].join('\n\n'),
        })
      },
    }
  }
  // This fallback is enabled only by the loopback-only local launcher.
  if (
    settings.NODE_ENV === 'development' &&
    settings.LOCAL_RESET_PREVIEW === '1' &&
    settings.BIND_HOST === '127.0.0.1' &&
    settings.APP_ORIGIN === 'http://localhost:4100'
  ) {
    return {
      preview: true,
      async send(to, url) {
        const folder = resolve('.private')
        await mkdir(folder, { recursive: true, mode: 0o700 })
        await writeFile(resolve(folder, 'reset-link.txt'), url + '\n', { mode: 0o600 })
      },
    }
  }
  return null
}
