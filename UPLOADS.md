# ProjectDesk 3.3.3 | Upload setup for Vercel

Version 3.3.2 waits for a private ClamAV daemon. This update adds a second option for Vercel deployments. Use one scanner. A configured private ClamAV daemon takes priority and a failed scan never falls back to the other provider.

## Update your existing site

1. Keep your current Git repository and back up your changes. Extract the update ZIP to a temporary folder. Copy its contents into the repository root beside your existing package.json. Merge matching directories, including server and client. Review changes before overwriting any customized files. Do not delete your other source files or put the ZIP itself in Git.
2. Keep the current Vercel project, domain, Google settings and Atlas database. No administrator setup, database migration or seed command is needed. Local testing with npm run local does not configure the deployed scanner.
3. Decide if the hosted scan is appropriate. It sends the full contents of every manually uploaded document and profile photo to Cloudmersive over HTTPS. The request uses a generic filename. The file itself can contain names, location metadata and private information. Use a non-sensitive test file. For college use, review privacy terms and get the required approval before enabling external processing. If this is unsuitable, leave the key unset and use a private ClamAV service described in VERCEL.md.
4. To try the hosted option, create a key from the [Cloudmersive portal](https://portal.cloudmersive.com/). Choose the free tier for testing. In Vercel open the existing ProjectDesk project, then Settings → Environment Variables → Add Environment Variable. Select Production, use CLOUDMERSIVE_API_KEY as the name and paste just the key as the value. Mark it sensitive. Leave CLAMD_HOST unset for this option. Do not use a VITE_ prefix, put the key in Git or share screenshots of the value.
5. In VS Code, review the changes, commit the updated source and push to your linked production branch. Confirm Vercel deploys that commit after the setting was saved. If you saved the key later, redeploy the new commit. Redeploying 3.3.2 cannot enable this option.
6. Refresh the site with Ctrl+Shift+R. On the proposal form, look for the Cloudmersive notice and a size limit of 3 MB or lower. Choose an ordinary small, non-sensitive PDF and submit from a student test account without a pending or approved proposal. This creates a real proposal on success. Confirm it appears as Pending, then download the document from the account and check that it opens.

## If something goes wrong

- The original paused message means the running deployment lacks a scanner. Check the deployment commit, Production variable name and project. If /health/ready returns database true and uploads false, login can still work.
- For Cloudmersive, /health/ready checks local configuration only. The scanner label configured-unverified means the health request makes no paid or quota-consuming scan. Only a successful test upload confirms the key and service.
- In Vercel runtime logs, SCAN_KEY points to a rejected key or access restriction. SCAN_LIMIT points to a rate or plan limit. SCAN_NETWORK, SCAN_SERVICE and SCAN_RESPONSE mean communication failed or the scanner did not return a valid verdict. Failed scans save no file. Never paste credentials or a student file into support messages.
- The hosted scanner path caps files at 3 MiB to stay under the advertised 3.5 MB free request limit. An existing lower MAX_FILE_MB still applies. The free tier is intended for testing, with limited monthly calls and a single simultaneous request. See [current pricing and limits](https://cloudmersive.com/pricing-small-business) and [scan API](https://api.cloudmersive.com/docs/virus.asp). The private ClamAV path keeps the existing 4 MiB Vercel ceiling.
- If real credentials appeared in screenshots or source control, replace them and update Vercel. Restrict Atlas access before using real college data. A temporary unrestricted IP rule is unsuitable for ongoing use.
- To turn hosted scanning off, remove CLOUDMERSIVE_API_KEY and redeploy. Without a configured private scanner, new uploads will pause. Existing documents remain in Atlas.

## Local verification

With Node 24, run npm ci, npm test and npm run test:ui from the complete project. The new tests use an isolated MongoDB replica set and simulate the external API. They never send a file to a real scanner. A provider key is only required for the live hosted scanner.
