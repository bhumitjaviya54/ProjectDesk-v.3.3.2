# Release verification

The server suite uses a temporary MongoDB replica set. It covers concurrent and duplicate registration, exact passwords including spaces and UTF-8 byte limits, role enforcement, project decisions, protected files, the scanner, password changes, recovery link expiry and concurrent use, session revocation, private photo access and the four-photo limit. The tests check the public domain used for reset links, profile navigation across all roles, Google photo persistence and upload priority. The Google tests use temporary signing keys and a simulated Google public key endpoint.

The UI tests run the compiled React app in jsdom with a real Express server and a separate MongoDB replica set. They cover registration, the duplicate message and redirect, incorrect credentials, dashboard load, cookie persistence, logout, blocked cookies, profile edits, photo upload, selection and deletion, password recovery and changing passwords. Mail delivery is simulated for automated tests. The provider button is simulated for the Google option. Live Google sign-in must be tested on your own authorised domain.

## Reproduce

Run `npm ci`, `npm test` and `npm run test:ui` in the extracted folder. The last command builds the frontend and runs the UI tests. Use `npm run benchmark` separately for a local performance sample.

## Required checks for a commercial installation

Check real Google credentials, domain approval, production TLS, mail handling, file scanning, restore drills, privacy controls, load and monitoring on the target infrastructure. This release has not been through a client acceptance test or independent security review. No paid server, client DNS or Atlas account was provisioned.
