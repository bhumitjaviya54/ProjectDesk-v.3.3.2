#!/usr/bin/env bash
# One-time provisioning for a fresh, rootful Linux Docker host.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
if [[ -e deploy.env || -e secrets/mongo-uri ]]; then
 echo "Configuration already exists. Edit it privately instead of overwriting it."
 exit 1
fi
command -v docker >/dev/null
docker compose version
read -r -p 'Public hostname (no https:// or slash): ' domain
read -r -p 'College name: ' college
read -r -p 'College support email: ' support
read -r -s -p 'MongoDB Atlas connection string with database name: ' database
echo
[[ $domain =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ ]] || { echo 'Use a lowercase hostname.'; exit 1; }
[[ $support =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo 'Check support email.'; exit 1; }
[[ -n $college && ${#college} -le 90 && $college != *"'"* && $college != *'\'* ]] || { echo "Use 1-90 characters and avoid single quotes and backslashes."; exit 1; }
[[ $database =~ ^mongodb\+srv://[^/]+@[^/]+/[a-zA-Z0-9_-]+(\?.*)?$ ]] || { echo 'Include the database name between / and ? in the Atlas URI.'; exit 1; }
mkdir -p secrets
chmod 700 secrets
printf '%s\n' "$database" > secrets/mongo-uri
unset database
if [[ $(id -u) != 1000 ]]; then
 if [[ $(id -u) == 0 ]]; then chown 1000:1000 secrets/mongo-uri
 else sudo chown 1000:1000 secrets/mongo-uri; fi
fi
printf "DOMAIN=%s\nCOLLEGE_NAME='%s'\nSUPPORT_EMAIL=%s\nMAX_FILE_MB=10\nPROJECT_QUOTA_MB=250\nSESSION_HOURS=8\nBACKUP_RECIPIENT=\nGOOGLE_CLIENT_ID=\nSMTP_HOST=\nSMTP_PORT=587\nSMTP_USER=\nSMTP_PASS=\nSMTP_FROM=\n" "$domain" "$college" "$support" > deploy.env
docker compose --env-file deploy.env config -q
echo 'Configuration saved. Follow DEPLOYMENT.md for the first build and admin setup.'
