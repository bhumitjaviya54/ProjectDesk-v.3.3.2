# Enable Google sign-in

ProjectDesk uses the official Google Identity Services button. Google returns an ID token to the browser callback. The server validates the signature using Google's HTTPS public keys and checks the issuer, audience, time, verified email and single-use nonce. This uses a **Web client ID**. Leave client secrets, API keys, access tokens and passwords out of the frontend and chat.

## Set up your project

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/). Create or select a project you own.
2. Go to Google Auth Platform. Complete Branding with your application name and support contact. Under Audience use External for visitors outside your organisation. While testing, add the accounts you will test with as test users if required. Use an address suitable for Google's public consent screen.
3. Go to [Clients](https://console.cloud.google.com/auth/clients). Choose Create client and select Web application. Use a descriptive name such as ProjectDesk local.
4. Under Authorized JavaScript origins add each browser origin you will actually use. Each is a separate entry. Do not include /login, a trailing slash, a hash or a path.

| Where you are using it | Origin |
| --- | --- |
| Local launcher | http://localhost and http://localhost:4100 |
| Optional Vite development | http://localhost:5173 |
| College server | https://projects.your-college-domain.edu replaced by your exact domain |

5. This integration uses a JavaScript popup callback. It needs no OAuth redirect URI. Create the client. Copy the public client ID ending in .apps.googleusercontent.com. Keep test and production clients separate.
6. For public access complete any audience publishing, branding, policy or domain verification required by Google. Use the domain where you will host ProjectDesk.

## Activate Google

For local use, run `npm run local` once to create .env. Stop with Ctrl+C. Enter the public ID after `GOOGLE_CLIENT_ID=` in .env and restart with `npm run local`. Open http://localhost:4100/login. The Google button is visible but disabled on both forms until an ID is configured.

For a Docker deployment set GOOGLE_CLIENT_ID in deploy.env and run docker compose --env-file deploy.env up -d --wait. Check the public origin exactly matches the registered domain. Server access to https://www.googleapis.com/oauth2/v3/certs is required.

If you use another host, set GOOGLE_CLIENT_ID in its server environment and restart the Node application. Test both pages at your own domain in a signed-out window. The browser reads the public client ID from /api/public/config.

## Fix Google 401 invalid_client with “no registered origin”

1. For npm run local open http://localhost:4100/api/public/config. The google field shows the public client ID the server is actually using. It must match the Web application client you edit in Google Cloud. If you changed .env, restart the server.
2. Under Authorized JavaScript origins, save http://localhost and http://localhost:4100 as separate entries. Do not include /login or /register. For npm run dev add http://localhost:5173. For a public site add the exact HTTPS origin.
3. Open http://localhost:4100/register directly in a new window. Allow time for Google to apply changes. Register with Google once or link Google from an existing password account.
4. ProjectDesk sets the HTML Referrer-Policy to no-referrer-when-downgrade for local HTTP and strict-origin-when-cross-origin for HTTPS. Check that a reverse proxy does not override the HTML response header. A browser privacy setting can also suppress the referrer.

## Profile photo

Google registration, sign-in and account linking can supply a profile picture. ProjectDesk saves the verified Google image address privately for the account. The browser requests the image directly from Google without a referrer. Signing in again refreshes the saved address if Google provides a valid one. A missing picture claim leaves the previous address in place. Disconnecting Google removes the address.

Click your name or avatar to access the profile. You can still upload four photos. Your selected upload takes priority. Removing every upload shows your linked Google picture again when available.

## Sign-in behaviour

- New users select Register and choose **Continue with Google**. This creates a student account. On the login page choose **Continue with Google** again. An existing registration redirects to login with “You are already Registered”.
- If you already have a password account, sign in with it. Open My profile, choose Google sign-in and select the matching Google account. Sign out and test Continue with Google. Your role stays the same.
- Google links use the verified subject identifier. An administrator password reset or change of account email in the MERN app removes the link. Reconnect after the change. A Google-only account cannot remove its only sign-in method.
- For origin errors, compare the scheme, domain and port to the entry in Google Cloud. For an expired challenge click Retry. If the Google script cannot load, check browser protections and the network. Never disable token checks.

Official instructions are available for [setting up a web client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) and [validating ID tokens](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).
