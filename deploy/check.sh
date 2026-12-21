#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dc=(docker compose --env-file deploy.env)
"${dc[@]}" config -q
"${dc[@]}" ps
domain=$(sed -n 's/^DOMAIN=//p' deploy.env)
base="https://$domain"
for path in /health/live /health/ready /api/public/config; do
 curl --connect-timeout 10 --max-time 20 -fsS "$base$path"
 echo
done
for path in /api/users /api/projects /api/files /api/stats /api/audit; do
 code=$(curl --connect-timeout 10 --max-time 20 -sS -o /dev/null -w '%{http_code}' "$base$path")
 [[ $code == 401 ]] || { echo "Unexpected $code at $path"; exit 1; }
done
echo 'HTTPS and anonymous access checks passed. Complete the signed-in and restore checks before handoff.'
