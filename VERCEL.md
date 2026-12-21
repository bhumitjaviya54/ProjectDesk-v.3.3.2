# ProjectDesk 3.3.3 for projectdesk-college.vercel.app

For the upload update on an existing 3.3.2 installation follow [UPLOADS.md](UPLOADS.md). The instructions below also cover new installations.

## 1. Prepare the repository

1. Back up your current project. In the local Git repository already linked to Vercel, copy the contents of ProjectDesk333 beside the old package.json. Merge folders and review your own changes before replacing files. Keep the existing .git folder. The release is based on 3.3.1 with the purple favicon and ProjectDesk title.
2. Open this root folder in VS Code. Check that api/desk.js, api/realtime.js, vercel.json, package.json, package-lock.json, server, client and scripts are together. Do not commit a nested ProjectDesk333 folder, only dist or only client.
3. Keep .env, .private, deploy.env, secrets, uploads and node_modules out of Git. If real credentials were ever committed, revoke and replace them. Removing the current copy alone leaves Git history in place.
4. Use Node 24 for local commands and run `npm ci`. Keep `npm run local` for localhost only. It uses a different database.

## 2. Set up the online database

1. Use [MongoDB Atlas](https://cloud.mongodb.com/) with a replica set that supports transactions. Create a dedicated database user with readWrite on just projectdesk_clean. The database user's password is separate from the Atlas website password.
2. Under Connect, choose Drivers and Node.js. Fill in the database username, percent-encoded password and your cluster host. Include the database name before the question mark. A sample format follows. Replace all placeholders privately.

```text
mongodb+srv://DBUSER:ENCODED_PASSWORD@CLUSTER_HOST/projectdesk_clean?retryWrites=true&w=majority
```

3. In Atlas Network Access allow your computer's current IP for initial administrator creation. Also allow your Vercel deployment's outbound addresses through a restricted network option such as [Vercel Static IPs](https://vercel.com/docs/connectivity/static-ips). Standard dynamic outbound addresses can change. Do not enter a website name as an IP. Do not expose your database to every network.
4. For a fresh database, run `npm run admin:atlas` on your own computer before opening registration. The terminal asks for the administrator email, Atlas URI and a new password twice. The URI and passwords are hidden. The command refuses to create a second admin. Never put the administrator password in frontend code or Vercel settings. Remove the computer's IP entry when it is no longer needed.
5. The new database starts empty. Old accounts and files from .private are not automatically transferred. Use a fresh database for this version's MongoDB file storage. If you require migration, keep the old data and plan a separate migration of both records and file bytes before switching users over.

## 3. Configure the existing Vercel project

Under Settings, use the repository root as Root Directory, the Vite framework preset and Node.js 24.x. Clear overrides that conflict with vercel.json. The configuration installs dependencies, runs npm run build and serves dist. Enable Fluid compute for WebSockets.

In Settings → Environment Variables select **Production** and set each value separately. Do not paste the entire .env as one value. Avoid leading or trailing spaces and quotes.

| Key | Value |
| --- | --- |
| APP_ORIGIN | https://projectdesk-college.vercel.app |
| MONGO_URI | Your complete Atlas SRV connection string from step 2 |
| SUPPORT_EMAIL | A valid support address you control |
| GOOGLE_CLIENT_ID | The complete public Client ID of the Google Web application in your screenshot, ending in .apps.googleusercontent.com |
| COLLEGE_NAME | ProjectDesk or your college name |
| MAX_FILE_MB | 4 |

Remove development-only overrides for NODE_ENV, PORT, MONGO_URI_FILE, SEED_PASSWORD, LOCAL_RESET_PREVIEW, LOCAL_HTTPS_ORIGIN and UPLOAD_DIR. The Vercel entry points select production mode. Do not add a Google client secret. Do not use a VITE_ prefix for credentials. Leave Google Cloud's **Authorized JavaScript origins** entry at https://projectdesk-college.vercel.app with no trailing slash. The entry goes on the Web client matching GOOGLE_CLIENT_ID. Changing the domain later also requires updating the WebSocket address in vercel.json.

For recovery mail add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM using a verified sender. Port 587 uses STARTTLS and 465 uses TLS. If SMTP is unavailable leave the entire group unset. Reset links use APP_ORIGIN. Only active accounts in the online database receive email.

### Uploads and antivirus

**Hosted scanning for Vercel.** See [UPLOADS.md](UPLOADS.md) before enabling. If the college permits this external processing, set CLOUDMERSIVE_API_KEY in Vercel, leave CLAMD_HOST unset and deploy 3.3.3. All uploaded documents and manual profile photos go to Cloudmersive for scanning. The hosted upload cap is 3 MiB. Public health checks only verify that this option is configured. Perform a test upload to verify provider access.

**Private scanning.** Keep CLAMD_HOST unset until a ClamAV daemon is reachable through a private network from your functions. Then set CLAMD_HOST and CLAMD_PORT (normally 3310) and redeploy. Never expose the unauthenticated ClamAV TCP port publicly. The Docker hostname scanner only works inside the original Compose network. Without a scanner the Vercel build permits sign-in but rejects all file uploads, including proposal documents and manual profile photos. Automatic Google pictures still work. If you cannot provide a private scanning service, the included full Docker deployment in DEPLOYMENT.md is an alternative. Do not run a public college workflow without scanning.

Vercel stores document bytes in a separate MongoDB collection within the project transaction. The maximum per file is 4 MiB for the default function request size. Budget for database storage and backups. Existing Docker and local installations keep their disk storage. Never switch between these storage modes on a live database without migrating files.

## 4. Publish the code change

Use VS Code Source Control to review the diff, stage the intended files, commit and push to the linked production branch. In Vercel verify that the new Production deployment uses the **new commit**. Redeploying the old commit will repeat the old 404. Check Functions for desk and realtime. For preview testing use isolated data and configure the exact preview origin separately.

## 5. Verify in order

| URL or check | Expected result |
| --- | --- |
| [/health/live](https://projectdesk-college.vercel.app/health/live) | HTTP 200 and alive true |
| [/api/public/config](https://projectdesk-college.vercel.app/api/public/config) | JSON with name, realtime and google containing your Web client ID |
| [/api/auth/me](https://projectdesk-college.vercel.app/api/auth/me) | HTTP 401 JSON in a signed-out window, 200 while signed in |
| [/health/ready](https://projectdesk-college.vercel.app/health/ready) | HTTP 200 when the database responds and private ClamAV responds or hosted scanning is configured. HTTP 503 with database true and uploads false means the scanner is missing |
| [/login](https://projectdesk-college.vercel.app/login) and [/register](https://projectdesk-college.vercel.app/register) | React page after a hard refresh |
| Google login | First register using Google or link it on the matching password account's profile, then sign in |
| Password reset | Request a fresh email for an active Atlas account and open it on your phone |
| Notifications | Check separate teacher and student sessions. The dedicated WebSocket function uses a MongoDB change stream and the foreground app refreshes every 30 seconds as a fallback |

A Vercel 404 points to the wrong root, route or old commit. An invocation failure signals a startup error. Check Vercel runtime logs for missing variable names. A database 503 warrants checking the Atlas database user, network, cluster status and URI. Keep credentials, tokens and reset links private. Do not paste a full connection string in screenshots.

This package has local automated checks. The actual deployment requires live validation of your Vercel project, MongoDB network access, Google login, SMTP, scanning and WebSockets. Local per-instance rate limits are not a global cap on scaled functions. For public use add platform rate limits, verify email ownership and enrollment, test backups and review access to the teacher directory before adding real college data.
