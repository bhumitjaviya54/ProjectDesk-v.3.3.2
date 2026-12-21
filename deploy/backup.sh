#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
command -v age >/dev/null
mkdir -p backups
exec 9>backups/backup.lock
flock -n 9 || exit 2
recipient=$(sed -n 's/^BACKUP_RECIPIENT=//p' deploy.env)
[[ "$recipient" == age1* ]] || { echo "Set a public age recipient in deploy.env"; exit 2; }
dc=(docker compose --env-file deploy.env)
"${dc[@]}" ps --status running --services | grep -qx app || { echo "App must be running"; exit 1; }
target="backups/projectdesk-$(date -u +%Y%m%dT%H%M%SZ).gz.age"
trap '"${dc[@]}" start app' EXIT
"${dc[@]}" stop app
"${dc[@]}" run --rm --no-deps -T app node scripts/snapshot.js save | gzip -1 | age -r "$recipient" -o "$target.partial"
mv "$target.partial" "$target"
echo "Saved $target. Copy it to the college's private off-site storage."
