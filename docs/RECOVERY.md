# Password recovery and account settings

## Lost password

1. Open **Forgot password?** on the login page and enter the account email.
2. Open the latest reset link. It is valid for 15 minutes. An older link stops working when a newer one is issued. If you reload the password form, open the full link again.
3. Enter the new password twice. Use at least 12 characters and at most 72 UTF-8 bytes. Capital letters and spaces matter.
4. Log in with the new password. A successful reset ends all sessions, including other devices. The linked Google account stays connected.

A reset never changes the role, deletes work or signs you in automatically. Someone with access to the registered mailbox can reset the password. Verify each user's email independently before approving official work. Review admin addresses especially carefully.

## Local testing without an email provider

When you run `npm run local` without SMTP, the newest valid local request writes the complete link to **.private/reset-link.txt**. In VS Code, open the file, copy the entire line including the # and following characters, and open it in a browser. Wait for the file to update before copying. A request for an unknown email does not create a link. Delete the file after use. Keep this folder private. Anyone with local access to the file could use an unexpired link.

This option only works for the development launcher on localhost:4100. It is unavailable on a production server. The API never returns a token.

## Opening a reset link on another device

The 3.3 local launcher always builds links using http://localhost:4100. On a phone, localhost means that phone. Open a local link on the computer running the app.

For a public installation, serve the frontend and API at the same reachable HTTPS domain. With the included Compose setup, use a hostname like `DOMAIN=projects.example.edu` in deploy.env. For a standalone production Node server use `APP_ORIGIN=https://projects.example.edu`. Substitute your own hostname and restart the server. Add your HTTPS origin to the Google Web client if using Google sign-in.

Request a fresh link for an active account in the deployed database. The new link should start with the public HTTPS domain and include /reset-password followed by a private fragment. Keep the entire link private. Old messages still point to the original site.

## Send real emails

Use your own SMTP provider. In a local installation, edit .env. In Docker Compose, edit deploy.env on the server. For another Node host, set these variables in its private server settings. Replace the example values with the host, login and verified sender from your provider.

```dotenv
SMTP_HOST=smtp.example.org
SMTP_PORT=587
SMTP_USER=account@example.org
SMTP_PASS=
SMTP_FROM=account@example.org
```

Set SMTP_PASS privately to the credential issued by your provider. Port 587 requires STARTTLS. Port 465 uses TLS from the start. Protect your settings file and keep it out of Git. Avoid putting the password in a variable beginning with VITE_. Set APP_ORIGIN to the exact public HTTPS address with no trailing slash. Compose builds this address from DOMAIN. Restart the application after changing the settings. Use the following command for Compose.

```sh
docker compose --env-file deploy.env up -d --build --wait
```

Test recovery with a mailbox you own before offering it to users. If mail is missing, check spam, provider logs, sender verification, credentials and outbound network access. The browser shows the same acknowledgement for an unknown, inactive or active address. It cannot confirm inbox delivery. Missing SMTP configuration on a hosted server leaves the other sign-in methods available and reports that email recovery is unavailable. For an administrator who cannot receive email, see [Operations](OPERATIONS.md).

## My profile

Click your name or avatar in the header to open **My profile** directly. The page includes **Sign out**. Edit your display name and save. Your role, email and department are read-only here.

- Choose up to four JPG or PNG files at once. Each must fit MAX_FILE_MB and contain no more than 25 megapixels. Photos are cropped to squares and saved as 640 × 640 JPEG images in MongoDB. The originals are discarded. Your gallery is private and included in database backups.
- Click a thumbnail to use it beside your name. Click the bin icon and confirm to delete a photo. If you remove the active photo, the next one becomes active. When there are no uploads, the profile uses the linked Google photo if available and falls back to initials. A custom upload stays selected on later Google logins.
- Under **Google sign-in**, connect the Google account matching your ProjectDesk email. You can disconnect it after setting a password. See [Google setup](GOOGLE.md).
- Under **Change password**, enter your current password, new password and confirmation. You will sign in again on all devices. For a Google-only account, use **Set a password** to request a link at your registered email.
