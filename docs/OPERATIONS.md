# Operating ProjectDesk

## Day-to-day checks

From the deployment directory, run `bash deploy/check.sh` after any release. Monitor /health/ready from a separate host and alert on repeated failures. /health/live tests the process alone. Readiness checks MongoDB connectivity, disk access, space for two maximum-size uploads and a scanner ping. A successful ping cannot establish the age of signatures. Inspect scanner update logs and monitor free disk space, certificate expiry, backup age, login throttling, HTTP 5xx responses and slow requests independently.

Production API logs contain method, route pattern, status, duration and request ID. Match the browser response header X-Request-Id to the logs. Application users can see only their own notifications. Admins can search Activity log for sign-ins, account operations, proposal decisions, supervision, uploads, file requests and deletions. The log is an operational record within MongoDB. It is editable by database administrators. Define an approved retention and export policy before use.

```sh
docker compose --env-file deploy.env ps
docker compose --env-file deploy.env logs --since 30m app scanner
docker stats --no-stream
df -h
```

To change branding or quotas, edit deploy.env, run the Compose config check, then run the start command in DEPLOYMENT.md again. Changing the domain also requires DNS and certificate checks.

## Accounts and recovery

Create individual accounts using Users. Communicate each unique password privately. The dashboard opens immediately. My profile lets users change their password. See [Password recovery](RECOVERY.md) for reset links and SMTP. Verify identity through the college's approved channel before resetting an account via Users → Edit. Deactivation revokes sessions and preserves records. Move a teacher's current projects first. Individual teachers should never share a login.

For loss of the sole admin credential, the authorized server operator can run the following command. It requires the existing administrator's email. This operation revokes that administrator's sessions and generates an audit entry.

```sh
bash deploy/admin.sh recover
```

## Encrypted backups

The included backup is an **offline** export. It stops the only application instance while streaming the records and document bytes, then starts it again. Schedule a maintenance window and test duration with representative data. Do not run parallel database writers during backup. Keep database provider backups enabled independently.

1. On a separate, trusted recovery workstation, use `age-keygen -o college-recovery.key`. Protect the private key and a recovery copy outside the production server. Retrieve the public recipient with `age-keygen -y college-recovery.key`.
2. Set BACKUP_RECIPIENT in deploy.env to the public value beginning with age1, without quotes. Keep the private key off the deployment host.
3. With the app running, execute `bash deploy/backup.sh`. The script uses flock to prevent overlapping jobs. It compresses the snapshot and pipes it through age into backups/. A .partial file indicates an unfinished job. An encrypted archive includes account hashes, the audit collection and private files. Session records are excluded.
4. Confirm that the application restarted, run `bash deploy/check.sh`, then transfer the encrypted archive to approved private off-site storage. Record its timestamp, size and location. Apply the agreed retention rules. Local copies can fill the disk.
5. Once a manual run and restore drill pass, use the host scheduler with an agreed frequency and alert on a nonzero exit status or a missing recent off-site copy. Neither scheduling nor off-site transfer is enabled automatically.

## Restore drill

1. Provision a separate offline recovery host and a new empty Atlas database. Use a new Compose project and document volume, with no live domain traffic. Copy the release, create private configuration for the recovery database and build the app. Skip admin creation.
2. Use a controlled recovery environment to access the encrypted archive and the age private key. Run the command below with absolute paths.

```sh
bash deploy/restore.sh /private/backups/college.gz.age /private/keys/college-recovery.key
```

3. The importer requires empty records and storage. It validates format, file sizes and a final stream checksum. It writes while reading. If any stage fails, discard the incomplete recovery target and retry on a fresh empty target. Never start an incomplete restore.
4. After successful verification, start the isolated installation with its own DNS and restricted access. Compare counts, audit events, permissions, sample files and checksums with the source. Confirm old cookies no longer work. Document elapsed time and any missing data. Remove temporary access to the private key.
5. For an approved recovery, freeze writes on the old deployment, confirm the recovery point and agree on any data loss before directing traffic to the verified replacement.

## Release and rollback

- Rehearse the release in staging using matching images and test data. Keep the previous package, image digests, configuration and encrypted backup available. Record the deployment version and maintenance window.
- Build app and pull approved image versions. Run Compose up with the wait flags, the HTTPS check and a signed-in workflow. Check database indexes and disk usage after upgrades.
- For a compatible rollback, redeploy the previous known-good application image and configuration. If the data model is incompatible, use a separate recovery environment and verified pre-upgrade backup. Reconcile writes after the backup before switching traffic. Do not use docker compose down with volume removal.
- If files are missing after a crash, compare private filenames against ProjectFile.storageName and the verified archive. Investigate before deleting any unreferenced bytes. Database transactions do not include disk operations.

## Limits to plan for

One process, one host and one persistent file volume create a single point of failure. The login and request rate counters are in memory. Horizontal scaling requires shared rate limits, a Socket.IO adapter, shared document storage and a different backup strategy. Literal searches across names or titles can scan many records. Load test the largest anticipated college before selling a capacity commitment. Password recovery is handled by college IT. The package has no email delivery, SSO, MFA, payment collection or shared SaaS tenant provisioning.
