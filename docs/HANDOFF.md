# College handoff checklist

## Before onboarding

Open the login page in a private window and register a new student in staging. Check duplicate registration, login, reload and logout. Provision a separate database and first administrator for each college. Keep staff access limited to authorised accounts.

## College acceptance record

| Item | Responsible person or decision |
| --- | --- |
| College, academic department and release version | |
| Production domain, hosting region and infrastructure owner | |
| College IT administrator and support contact | |
| Expected user count, concurrent sessions and peak submission dates | |
| Upload limit, storage quota and planned disk capacity | |
| Data retention, deletion requests and audit log access | |
| Approved outage window and backup frequency | |
| Maximum tolerable data loss and restoration time | |
| Incident escalation contacts and support hours | |
| Maintenance, renewals, handover and exit process | |
| Final acceptance date and sign-off | |

## Pre-launch acceptance

- [ ] Agree that one project per student, one active supervisor, admin proposal decisions and student-reported completion fit the course. There is no separate teacher grading or final approval step.
- [ ] College confirms whether teams, academic cohorts, multiple administrators, exports, SSO, MFA or other integrations are needed before rollout.
- [ ] Client owns or has documented access to billing, domain, cloud accounts and recovery keys. All accounts are individual. No demo accounts or shared passwords are present.
- [ ] Review any applicable contracts, privacy requirements and third-party license notices with the client. Agree on student data handling, export and deletion procedures.
- [ ] Check production HTTPS, DNS, secure cookies, origin validation, access restrictions, live notifications and scanner updates.
- [ ] Test each role on college devices. Verify cross-student, unassigned teacher and former supervisor access restrictions, file downloads and password resets.
- [ ] Test at expected peak load, including large documents, sign-in bursts, simultaneous submissions and mobile connections. Record errors, response times and capacity.
- [ ] Rehearse recovery, confirm off-site backup access and record an incident contact and monitoring owner.
- [ ] Have college IT approve the deployment and security review. Record any accepted exceptions and a rollback owner.

The college should receive the release package, agreed operating instructions and a private transfer of the necessary access credentials. Keep the credentials out of this checklist.
