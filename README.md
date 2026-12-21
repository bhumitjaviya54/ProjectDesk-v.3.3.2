# ProjectDesk 3.3.3

**Upgrading from 3.3.2?** See [UPLOADS.md](UPLOADS.md) for the Vercel file scanner setup.

**Using Vercel?** Follow [VERCEL.md](VERCEL.md) first. This package adds two Node functions and separate React routes. The local and Docker instructions below are for their own environments.

A self-hosted MERN application for final year projects. The first screen is the college login page with a **Register** link. A fresh installation has no students, teachers, files or projects. The local launcher creates one private administrator account.

Use the same installation for registration and login. A new installation uses its own MongoDB database. Accounts from a different site do not carry over automatically.

## Profile update for version 3.3

Click your name or avatar in the header to open the profile directly. Use **Sign out** there. There is no extra profile entry in the sidebar. Sign in with Google again to refresh your picture. Uploading a custom photo takes priority over Google and leaves your other profile settings unchanged.

The local installation uses the 3.3 launcher, sign-in forms and reset flow. For local testing open reset links on the computer running ProjectDesk. See [Password recovery](docs/RECOVERY.md) for public domain settings.

## Upgrade an existing 3.2, 3.3 or 3.4 installation

1. Stop the old server with Ctrl+C. Wait for shutdown. Back up the whole old directory, including the hidden .private directory and .env file.
2. Extract ProjectDesk332 into a new folder. For an existing `npm run local` installation, copy the old .env and the whole .private directory into the new folder beside package.json. The local database and uploaded work are inside .private. Keep the backup until you have tested the upgrade. Do not copy node_modules or dist. If coming from 3.4, remove LOCAL_HTTPS_ORIGIN from the copy of .env. This version ignores it.
3. Run `npm ci` and then `npm run local` in the new folder. If the old administrator is present it will skip account setup. If you unexpectedly see the new administrator prompt, stop and check the .private/data copy before continuing.
4. Sign in using your existing password. Password changes are now optional and live in **My profile**. If you still use an old generated password, replace it there and remove the old .private/first-password.txt after verifying the new login. No new password file is generated.
5. **Forgot password?** appears below the login password field. See [Password recovery and profile instructions](docs/RECOVERY.md) for SMTP setup and local testing. Keep your GOOGLE_CLIENT_ID for Google sign-in.

For a production upgrade, use your existing MongoDB database and file volume. Back up both first. Preserve deploy.env and secrets. Follow [Deployment](DEPLOYMENT.md) and configure SMTP for real reset emails.

## Registration and login

- Open **Register** at /register and enter your name, personal, work or college email and a matching password twice. Use at least 12 characters and at most 72 UTF-8 bytes.
- The login page opens after registration. Sign in with the same address and password to see your empty student dashboard. New users cannot choose a staff role. Administrators can create teachers.
- An existing email, including a change in capitalisation, opens /login with **You are already Registered**. Registration never resets a password or starts a session. The old @campus.test domain is reserved for development.
- Google users register once using Google and then log in with Google. To use Google with a password account, connect it after signing in. See [Google setup](docs/GOOGLE.md).
- Email registration does not verify mailbox ownership. The requested duplicate message reveals whether an address exists. Before using this with official college records, add mailbox verification or check enrolment independently. Do not rely on a self-entered email for staff access.

## Windows installation

1. Install Node.js 24 LTS with npm. Extract this ZIP into a new folder such as D:\ProjectDesk332. Keep any previous installation separate. Stop the previous server with Ctrl+C if it uses port 4100 or 27019.
2. Open the folder containing package.json in VS Code. Open Terminal, then New Terminal. Choose Command Prompt on Windows.
3. Run both commands from this folder.

```sh
npm ci
npm run local
```

4. The first start downloads MongoDB 7.0.24. When asked, enter your own administrator email and choose your password twice. Password input stays hidden. Use the email connected to your Google account if you plan to link Google. No email is sent.
5. Leave the terminal running. Open [ProjectDesk](http://localhost:4100) after the API starts. Log in with the administrator email and password you just chose. Your dashboard opens directly.
6. Use **Users** to create teacher accounts. Sign out. Choose **Register** and use a different email to create a student account. The student password is the one you choose during registration.

For later starts run only npm run local. Use Ctrl+C to stop. Local records and uploads stay under .private. Keep this directory private and out of Git. The launcher uses localhost:4100, a dedicated single-node replica set on port 27019 and a local data directory regardless of MONGO_URI. Internet access is required for installation. An installed compatible MongoDB binary can be selected with MONGOMS_SYSTEM_BINARY. Never expose this local process to the public internet. It omits production TLS and file scanning.

## Google and self-hosting

- Follow [Google setup](docs/GOOGLE.md) to enable Continue with Google. The password login works immediately. Google access requires your Web client ID.
- To host this yourself, use [DEPLOYMENT.md](DEPLOYMENT.md). It includes DNS, Docker, HTTPS, MongoDB Atlas, private administrator provisioning and file scanning. Run a separate installation per college.
- Keep the frontend, API and Socket.IO on the same origin. Uploading only the dist directory to a static host will not run the database, API or login.
- Review [operations](docs/OPERATIONS.md), [college handoff](docs/HANDOFF.md), [verification](docs/VERIFICATION.md) and [API documentation](docs/API.md).

## Architecture

React, Vite and Tailwind provide the forms and protected dashboards. Express exposes REST endpoints and Socket.IO events. MongoDB with Mongoose stores accounts, session digests, project history, file metadata, audit events and notifications. Files stay outside the public web directory.

## Login troubleshooting

- **Google 401 invalid_client / no registered origin**. Follow the checklist in [Google setup](docs/GOOGLE.md). Confirm the client ID and allowed JavaScript origins in Google Cloud.

- **Incorrect email or password** means the credentials did not authenticate an active account. Passwords preserve case and spaces. Registering a second time does not replace a password. Check which database you registered on.
- **Your browser did not save the session** means the login response succeeded but the session could not be restored. Open http://localhost:4100 directly for local use. Allow cookies for this site. Use the same address throughout. In production match APP_ORIGIN exactly, including HTTPS and port if used. Forward cookies and Set-Cookie through your reverse proxy.
- **Your session ended** can appear after a real session expires, a password is changed or an administrator deactivates the account. Sign in again. If necessary close stale tabs and check the server logs.
- For existing self-hosted installations, back up the old database and files before upgrading. Use the same MongoDB database and private upload directory to keep existing accounts. Keep secrets out of the ZIP and Git.

## Optional hot reload for developers

Use a separate working directory. Run npm ci, then npm run setup if .env does not already exist. Start npm run db in one terminal. This uses a separate development database on port 27017. A transaction-capable external MongoDB URI can be configured instead. In another terminal supply ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD privately via the environment, run npm run bootstrap once and remove the bootstrap values. Start npm run dev and visit http://localhost:5173.

The optional npm run seed command is only for an isolated, empty test database in development. It requires explicitly setting SEED_PASSWORD first. It is excluded from the Docker image. Skip it for a clean installation. Never run it against a customer database.

## Try a complete review

Use separate browser profiles for different roles or sign out on your profile page between steps. Tabs in one profile share the same cookie.

1. As the new student, submit a proposal with objectives, comma-separated technologies and a supporting file.
2. As admin, open Proposals, select the title, download the document and approve it. To try revisions, reject it with a reason, then resubmit from the student dashboard.
3. As the student, open Supervisor and send a request to the teacher you created. The teacher gets a notification.
4. As the teacher, open Requests and accept. The project now appears under Projects. Rejection leaves the student free to request again.
5. Post a progress percentage and upload a report as the student. Open the project as the teacher, inspect the report and add feedback. Check the student's dashboard and mark notifications read.
6. As admin, change the supervisor under Projects. The previous teacher loses project and file access. Remove or transfer assignments before deactivating a teacher.

## Structure

| Path | Responsibility |
| --- | --- |
| client/src/main.jsx, api.js | Role routes, session, menu, notifications, requests and upload progress |
| client/src/Pages.jsx, Lists.jsx, Actions.jsx | Dashboards, project details, searchable lists and action forms |
| client/src/Auth.jsx, Profile.jsx, security.jsx | Registration, login, Google linking, photos and password recovery |
| client/src/ui.jsx, Campus.jsx, style.css | Accessible fields, native dialogs, shared components and responsive layout |
| server/index.js, app.js | Startup, HTTP server, security headers, authenticated Socket.IO and SPA hosting |
| server/routes, controllers | Endpoint mapping and account, project and file operations |
| server/models, services | Schemas, indexes, project access rules, transactional changes and notification delivery |
| server/middleware, utils | Authentication, origin checks, file validation, request validation and error handling |
| server/tests | HTTP, database and live-event integration tests |
| scripts | Local setup, persistent development database and first administrator provisioning |
| docs/API.md | REST contract, Socket.IO and data relationships |

## Rules and design choices

- A student owns one project. A rejected proposal can be revised on the same record. Earlier proposal files remain available until an admin removes them. The latest review note is cleared on resubmission.
- Approval and progress are separate fields. Approval enables requests. Progress and additional files require an assigned supervisor. Students can post at the same or a higher percentage. The first update starts work. Posting 100% marks it completed and closes progress updates. Feedback and final file uploads remain available.
- One pending request per project is enforced by a partial unique index. The project has a single current supervisor. Requests preserve historical decisions. Admin reassignment resolves any pending request, and all permissions use the current assignment. Assigned teachers can advise many students.
- Students may delete their own non-proposal files. Admins may delete any file. Teachers have download access only to assigned work. Deactivation preserves records and invalidates sessions. The admin can reset a student or teacher password via Edit.
- Counts include inactive accounts. MongoDB filters and paginates authorized lists. The dashboard requests only five recent projects and three recent notifications. Teacher totals are calculated across all assigned records.

## Verification

```sh
npm test
npm run test:ui
```

Tests use an isolated temporary replica set on a separate port and an isolated upload directory. They never seed or clear your configured database. They cover sessions and logout, role escalation attempts, cross-student access, rejection and resubmission, duplicate concurrent requests, teacher decisions, reassignment, progress, feedback, read state, Socket.IO delivery, spoofed and oversized uploads, download and delete permissions and account deactivation. The build writes the frontend to dist/.

To run the compiled app locally on one port, stop the dev servers, leave the database running, set APP_ORIGIN to http://127.0.0.1:4000 in .env and run `npm start`. Open that origin. Restore APP_ORIGIN before returning to Vite.

## Configuration and deployment

| Variable | Meaning |
| --- | --- |
| NODE_ENV | development, test or production |
| PORT | Express port, default 4000 |
| APP_ORIGIN | Exact browser origin, no trailing slash. HTTPS is required in production |
| MONGO_URI | MongoDB database URI with replica set support |
| UPLOAD_DIR | Private writable path relative to the project root or absolute, default ./uploads |
| MAX_FILE_MB | Integer 1 to 20, default 10 MiB per file |
| SESSION_HOURS | Absolute session lifetime, 1 to 168 hours, default 12 |
| GOOGLE_CLIENT_ID | Optional Google OAuth Web client ID |
| SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM | Server-side reset mail delivery, see docs/RECOVERY.md |
| SEED_PASSWORD | Manual, isolated test seed only |


List responses use pagination. Existing integrations should follow docs/API.md. For production follow DEPLOYMENT.md, including the private first-admin procedure and scanner. Never copy the demonstration database or its shared password into a client environment. For migration from an earlier live installation, take an offline backup, rehearse on an isolated clone, compare accounts, indexes and private file counts, and rotate credentials before cutover.
