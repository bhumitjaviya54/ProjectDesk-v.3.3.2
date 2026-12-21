import { copyFileSync, constants } from 'node:fs'
copyFileSync('.env.example', '.env', constants.COPYFILE_EXCL)
console.log('Created .env for local development. No users or sample records were added.')
