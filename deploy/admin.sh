#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
args=()
case "${1:-create}" in
  create) read -r -p "Administrator name: " ADMIN_NAME ;;
  recover) args=(--recover); ADMIN_NAME='' ;;
  *) echo 'Use create or recover'; exit 2 ;;
esac
read -r -p "Administrator email: " ADMIN_EMAIL
read -r -s -p "Administrator password (12 or more characters): " ADMIN_PASSWORD
echo
read -r -s -p "Confirm password: " confirmed
echo
[[ "$ADMIN_PASSWORD" = "$confirmed" ]] || { echo "Passwords differ."; exit 1; }
# Pipe credentials over stdin so the password is absent from container metadata and command history.
printf '%s\n' "$ADMIN_NAME" "$ADMIN_EMAIL" "$ADMIN_PASSWORD" | docker compose --env-file deploy.env run --rm --no-deps -T app sh -ec '
 IFS= read -r ADMIN_NAME
 IFS= read -r ADMIN_EMAIL
 IFS= read -r ADMIN_PASSWORD
 export ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD
 exec node scripts/bootstrap.js "$@"
' sh "${args[@]}"
