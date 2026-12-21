# Deploy a college installation

This guide assumes one Internet-facing Linux host with ordinary rootful Docker Engine and Docker Compose v2, a dedicated public subdomain, and an authenticated MongoDB Atlas replica set. Run the commands on the Linux host, from the extracted ProjectDesk directory. No Node installation on the host is needed. Local installations on Windows are covered by README.md.

Public registration creates student accounts with unverified email addresses. Verify student identity separately before approving official work. Review the duplicate-email disclosure, support process and retention policy with each college before launch.

## 1. Agree on the college environment

- Use a separate host or isolated VM, domain, Atlas database, database login, document volume, backup recipient and administrator for every college. Use one running application instance. This release does not implement shared-database multi-tenancy.
- Decide who owns DNS, cloud billing, support, backups, data retention and incident response. Record these in docs/HANDOFF.md. Choose an approved hosting region. Use synthetic data until the college signs off.
- A starting point for staging is 4 vCPU and 8 GB RAM with encrypted persistent disk. Leave room for antivirus database reloads, all project uploads, local backup staging and growth. Confirm actual sizing under the college's workload. ClamAV downloads signatures and periodically refreshes them.
- Have Docker, Compose, bash, curl, gzip, flock and age installed. Ensure admin access to the host is restricted. Publish TCP 80 and 443 for Caddy, optionally UDP 443 for HTTP/3. Keep 4000, 3310 and MongoDB ports closed to the public. Only the proxy has published ports.
- Point a DNS A record to the host. Publish AAAA only if IPv6 reaches this host. Use direct DNS for the provided single-proxy design. An additional load balancer or CDN requires a separate review of trusted client IP handling.
- In Atlas, create a dedicated database user restricted to readWrite on this college's database. Allow the host's static egress IP and needed outbound network connections. Use a TLS SRV connection string with the database name immediately before the query string. Percent-encode credentials with special characters. Never send credentials in chat, screenshots or tickets.

Example format with placeholders only

```text
mongodb+srv://USERNAME:ENCODED_PASSWORD@CLUSTER_HOST/college_projects?retryWrites=true&w=majority
```

Do not use the database names admin, local, config or test. Production refuses demo addresses ending in @campus.test, seed passwords, plaintext database connections, insecure TLS settings and HTTP browser origins.

## 2. Configure and build once

```sh
bash deploy/configure.sh
docker compose --env-file deploy.env build --pull app
docker compose --env-file deploy.env pull edge scanner
```

The wizard prompts for the hostname, college name, support email and private URI. It creates deploy.env and secrets/mongo-uri. The URI is a private file mounted into the app. Compose file secrets use host file permissions. The app runs as UID 1000 and the file must be readable by that UID. Use a dedicated service account, and check the host's UID mapping. A failed permission check will prevent startup. The wizard assumes a rootful Linux installation. For a manual setup, copy deploy.env.example to deploy.env, replace every sample field, and store the URI alone in secrets/mongo-uri with mode 600, owner UID 1000, parent directory mode 700. Do not commit either file.

Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in deploy.env to enable recovery emails. Verify the public domain and mail delivery with a test account. See [Password recovery](docs/RECOVERY.md). Production never saves local reset links.

The college name is used for branding. The support address is private. For optional Google sign-in set GOOGLE_CLIENT_ID in deploy.env and follow docs/GOOGLE.md. File size can be 1 to 20 MiB. The project quota defaults to 250 MiB across retained files. Sessions expire after eight hours in Compose. Keep the default network layout. Only Caddy should reach the HTTP port from outside the private network.

## 3. Create the first administrator

```sh
bash deploy/admin.sh create
```

Enter the college administrator's name, actual email and a unique password. Use at least 12 characters and at most 72 UTF-8 bytes. Share it privately. The script runs once per fresh database. Sign-in opens the dashboard. Users can change a password in My profile. The public build excludes the development seed script. No setup screen on the public site can create an admin.

## 4. Start and verify

```sh
docker compose --env-file deploy.env up -d --wait --wait-timeout 900
docker compose --env-file deploy.env ps
bash deploy/check.sh
```

The initial ClamAV signature download may take several minutes. The proxy waits for app readiness, including a scanner ping, database ping and upload-directory check. Caddy requests certificates for the configured hostname. If the check runs before the certificate is ready, review the logs and rerun it.

```sh
docker compose --env-file deploy.env logs --tail 100 app scanner edge
```

Open the configured HTTPS domain. Sign in and verify the profile and recovery links. Create one teacher and one student with unique passwords. Confirm they can change passwords. Test a complete proposal, approval, supervisor assignment, report upload, download, feedback and role isolation using separate browser profiles. Confirm the audit log and check another teacher cannot open the project. Complete a backup and restore rehearsal before accepting real records.

## 5. Before the first paid rollout

Review client access and operational requirements with the college. Test at peak expected traffic, using the target hardware and database region. Require passing CI, container image scans, a confirmed backup and restore, monitoring alerts and an independent security review for the live environment. Record accepted software versions and image digests. Schedule image and signature updates. Make an explicit support and service agreement. The code does not establish an uptime guarantee.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Database startup failure | Database name, user permissions, host egress IP, DNS, verified TLS and secret file mode |
| App remains unhealthy | Inspect scanner startup and signature download logs, disk free space and database connectivity |
| Domain or certificate failure | DNS, firewall, occupied host ports, stale AAAA records and certificate issuance logs |
| Login returns 403 | Use the exact configured HTTPS origin and allow the same-origin session cookie |
| Forgotten admin password | Use the host-only recovery procedure in docs/OPERATIONS.md |
| Upload rejected | Inspect the extension, content type, size, project quota and scanner readiness. Never disable scanning to allow a file through |
| Login throttled across many users | Check direct Caddy routing, rate-limit logs and campus NAT behavior before adapting limits |

## Technical references

- [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)
- [Express reverse proxy configuration](https://expressjs.com/en/guide/behind-proxies/)
- [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/)
- [ClamAV container setup](https://docs.clamav.net/manual/Installing/Docker.html)
- [ClamD stream protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html)
