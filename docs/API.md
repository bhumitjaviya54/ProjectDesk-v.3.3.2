# ProjectDesk API

## Transport and identity

All routes below are relative to `/api`. The client and server share one browser origin through Vite in development or Express after a build. Every POST, PATCH and DELETE requires the header `X-ProjectDesk: 1`. When supplied, Origin must exactly equal APP_ORIGIN. Do not enable wildcard CORS. Send JSON unless a route specifies multipart. Browser clients should allow same-origin cookies. Path identifiers are 24 hexadecimal characters.

Login issues a random opaque session cookie. It is HTTP-only, SameSite Strict and Secure over HTTPS. Production requires HTTPS and uses a host-only cookie with the __Host- prefix. HTTP on the local development machine is supported for testing. The database stores the token digest and expiration. Every authenticated request checks the active account. The role comes from MongoDB. Passwords are hashed with bcrypt at cost 12. Login limits failed attempts to 10 per normalized account and 60 per client address in 15 minutes. Authenticated application requests allow 240 per account per minute. Password changes allow 8 attempts per 15 minutes.

Success responses use `{"data": ...}`. Creation returns 201. Other successes return 200. Logout, deletion and notification read operations return null in data. A file download returns raw bytes with a Content-Disposition attachment header. Errors use `{"error":{"message":"..."}}`.

| Code | Meaning |
| --- | --- |
| 400 | Invalid fields, identifiers, multipart or JSON |
| 401 | Sign-in failed, expired or revoked session |
| 403 | Forbidden role, missing request header or origin mismatch |
| 404 | Missing or inaccessible record |
| 409 | Duplicate email, conflicting assignment, pending request or invalid workflow transition |
| 413 / 415 | Size limit exceeded or unsupported file format |
| 422 | Document blocked by scanner |
| 429 | Too many failed logins |
| 500 / 503 | Internal error or upload queue full |

## Version 3 contract

GET /users, /projects, /requests, /files, /audit, /notifications and /projects/:id/history return data containing items, total, page and limit. Pages start at 1 and default to 12 rows, capped at 50. Pass q for a literal case-insensitive search of up to 80 characters on the directory, projects, files, requests or audit log. Unknown fields return 400. Session identity controls the maximum scope regardless of filters. The browser supplies X-Account with the current account ID to catch stale tabs. A mismatch returns 401.

| Resource | Optional filters |
| --- | --- |
| /users | role student or teacher, active active or inactive. Student sessions always get active teachers |
| /projects | approval and status. Staff list rows are summaries. Open detail for full text |
| /requests | status |
| /files | category and project ID |
| /notifications | Also returns unread for all pages |
| /projects/:id/history | Required kind of updates or feedback. Detail returns only the newest 10 per history and 10 latest files |
| /audit | Admin only. Search actions, record IDs or actors |

| Additional route | Access and behavior |
| --- | --- |
| GET /public/config | College display name and optional Google Web client ID |
| POST /auth/register | Public JSON name, email and password. Only these fields are accepted. Returns 201 with the normalized email for a student. A duplicate returns 409 with “You are already Registered”. Log in separately |
| POST /auth/password | Signed in. JSON current and password. Rotates the password and revokes all sessions. Sign in again |
| GET /teacher-stats | Teacher only. Returns projects, pending, started and completed counts |
| GET /health/live and /health/ready | Public routes at the site root outside /api. Readiness returns 503 for failed dependencies |

All roles open their own dashboard after login. Password changes are available in My profile. Use 12 or more characters and no more than 72 UTF-8 bytes. Admin access is provisioned from the server. The audit collection records actor, event, optional target and timestamps, with actor and time indexes. File request events indicate authorized access attempts, not transfer completion. No raw request bodies or passwords are part of the event model.

## Profile and recovery

| Endpoint | Behaviour |
| --- | --- |
| POST /auth/forgot-password | Public JSON email. 202 with preview boolean regardless of account existence when delivery is configured. 409 if unavailable. Limits of 15 per IP and 4 per email per 15 minutes |
| POST /auth/reset-password | Public JSON token and password. A 15-minute single-use link authorizes the reset. Returns 200, invalidates sessions and consumes the digest. Limit of 20 per IP per 15 minutes |
| GET /profile | Signed-in owner. Returns name, creation date, googleLinked, googleOnly, optional googlePicture and ordered photo IDs. The first uploaded photo takes priority over the linked Google picture |
| PATCH /profile | Signed-in owner. JSON name only, 1 to 90 characters |
| POST /profile/photos | Owner. One multipart file field per request, JPEG or PNG. Returns 201 with the updated profile. Maximum four private photos |
| GET /profile/photos/:id | Owner only. Returns private JPEG bytes. Inaccessible photos return 404 |
| PATCH /profile/photos/:id | Owner only. Empty JSON object. Moves the selected photo to the first position |
| DELETE /profile/photos/:id | Owner only. Removes that photo and returns the updated profile |

The Gallery collection has a unique owner reference. A User stores a hidden resetHash and resetUntil. The application checks expiry explicitly. Reset secrets and sessions are excluded from the backup export.

## Google access

| Route | Purpose |
| --- | --- |
| POST /auth/nonce | Creates a five-minute single-use challenge. Send an empty JSON object |
| POST /auth/google/register | JSON credential and the challenge cookie. Returns 201 for a new student or 409 for an existing account. No session is issued |
| POST /auth/google | JSON credential and a fresh challenge cookie. Returns a session for an active, previously registered or linked account |
| POST /auth/google/link | Active college session after password setup. Same credential flow. Email must match the college account |
| DELETE /auth/google/link | Password account only. Removes the link and revokes other sessions |

Google subject identifiers have a sparse unique index on User. A matching email alone does not link two identities. Each Google attempt requires a new challenge.

## Accounts

| Method and route | Caller | Input and result |
| --- | --- | --- |
| POST /auth/login | Public | email, password. The server verifies the exact password using bcrypt. On success the browser confirms its cookie using GET /auth/me before opening the dashboard |
| GET /auth/me | Signed in | Current user, maxFileMB and externalScan |
| POST /auth/logout | Signed in | Invalidates this session, clears the cookie and disconnects its sockets |
| GET /users | Admin or student | Admin gets student and teacher accounts including inactive records. Students get active teachers only |
| POST /users | Admin | name, email, password, role (student or teacher), optional department. Returns new account |
| PATCH /users/:id | Admin | Any of name, email, department, password or active (boolean). No role changes or admin targets. Returns updated account |
| GET /stats | Admin | Counts named students, teachers, projects and pending |

Name accepts 1 to 90 characters. Email is normalized to lowercase and unique. Department accepts up to 100 characters. Account passwords must have at least 12 characters and at most 72 UTF-8 bytes. Password and email changes and deactivation revoke sessions. Deactivating a teacher requires first clearing current assignments and cancels any pending requests to that teacher.

## Projects

Project scope means the owner for student sessions, the current supervisor for teacher sessions and all projects for admins. Assignment always uses the project's current supervisor field.

| Method and route | Caller | Input and result |
| --- | --- | --- |
| GET /projects | Signed in | Scoped list ordered by last update with student and supervisor |
| GET /projects/:id | Project scope | Object containing project, updates, feedback and files. Histories are newest first |
| POST /projects | Student | Multipart title, description, objectives, technologies and file. Creates or resubmits a rejected proposal |
| PATCH /projects/:id/decision | Admin | approval (approved or rejected), note (required on rejection, up to 2000 characters). Only pending proposals |
| PATCH /projects/:id/supervisor | Admin | teacher as an active teacher ID or null to unassign. Only approved projects |
| POST /projects/:id/requests | Owner | teacher ID. Requires approval, no supervisor and no pending request |
| GET /requests | Signed in | Own sent or received requests, or all for admins. Includes title and participant names and departments |
| PATCH /requests/:id | Recipient teacher | status (accepted or rejected), optional rejection note up to 500 characters. Only pending requests |
| POST /projects/:id/progress | Owner | message and integer percent from current percentage to 100. Approved, supervised, incomplete projects only |
| POST /projects/:id/feedback | Current teacher | message. Returns the new feedback record |

Title accepts up to 140 characters, description 6000 and objectives 3000. Technologies is a comma-separated string with 1 to 20 distinct entries up to 60 characters each. Progress and feedback messages accept 1 to 3000 characters. Proposal details are available to a teacher only once assigned. Request summaries grant no file or project access.

## Files and notifications

| Method and route | Caller | Input and result |
| --- | --- | --- |
| POST /projects/:id/files | Owner | Multipart file and category (report, presentation or other). Approved, supervised projects only |
| GET /files | Signed in | All metadata in project scope with project title and uploader |
| GET /files/:id | Project scope | Download by file ID using the original filename |
| DELETE /files/:id | Admin or uploader | Uploader can remove their non-proposal files. Admin can remove any file |
| GET /notifications | Signed in | items newest first and unread count for the current recipient |
| PATCH /notifications/:id/read | Recipient | Mark one read. Use all instead of the ID to mark every notification read |

Files must be nonempty and within MAX_FILE_MB. PDF, DOCX, PPTX, PNG, JPG and JPEG extensions require matching content types and signatures. Office documents need the expected package entries. The package check rejects encrypted ZIP entries and VBA project entries. Production scans uploads through private ClamAV or the optional Cloudmersive service on Vercel and refuses unverified files. When /auth/me returns externalScan true, tell the user that Cloudmersive receives the file and include the multipart field scanProvider=cloudmersive on proposal, file and profile photo uploads. Missing notice information returns 409 before any scan. This mode caps file size at 3 MiB and limits uploads per account per function instance to 12 attempts per 15 minutes. In this mode /health/ready reports scanner configured-unverified to indicate configuration only. The per-project storage quota includes all proposal versions. Multipart field names are case-sensitive. Allow the HTTP client to construct the multipart boundary.

Socket.IO uses the default /socket.io/ path and the session cookie. The server joins only the authenticated recipient's rooms. A `notification` event with no sensitive payload tells clients to refresh after a committed update. Subscribe on connect and refetch on reconnect to catch missed events. The browser also refreshes on focus and every two minutes while visible. Notification history survives restarts.

## Example from a browser on the app origin

After signing in as a student, this reads the current project and posts progress if a supervisor has been assigned. The example deliberately checks the existing percentage first.

```js
const response = await fetch('/api/projects')
const { data } = await response.json()
const projects = data?.items
const project = projects?.[0]
if (project?.supervisor && project.percent < 100) {
  const result = await fetch('/api/projects/' + project._id + '/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ProjectDesk': '1' },
    body: JSON.stringify({
      message: 'Finished the first round of usability tests.',
      percent: Math.min(100, project.percent + 5)
    })
  })
  console.log(await result.json())
}
```

## Data model

All schemas have createdAt and updatedAt. MongoDB ObjectIds link related records.

| Model | Key relationships and indexes |
| --- | --- |
| User | Unique normalized email, role, active and name index. Password hash excluded from normal queries |
| Session | User reference, unique digest, expiry TTL index. Expiry also checked during lookup |
| Project | Unique student, nullable supervisor, reviewer, proposal fields, approval, decisionNote, reviewedAt, status and percent. Indexes for supervisor, approval, title and status |
| SupervisionRequest | Project, student and teacher. Partial unique project index for pending rows. Indexes for recipient and sender histories |
| ProgressUpdate | Project and student, percent and message. Indexed by project and creation time |
| Feedback | Project and teacher, message. Indexed by project and creation time |
| ProjectFile | Project, uploader, original name, category, MIME type, byte size and private unique storageName. Indexed by project and creation time |
| Notification | Recipient, optional project, kind, message and read flag. Indexes for history and unread lookup |

Proposal approval uses pending, approved and rejected. Progress uses not_started, in_progress and completed. Request status uses pending, accepted, rejected and cancelled. Transactions couple each workflow change to its notification writes. Touching the affected project and user records serializes competing assignments and deactivations. Only after commit does the server emit live events.
