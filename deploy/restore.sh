#!/usr/bin/env bash
set -euo pipefail
[[ -f "${1:-}" && -f "${2:-}" ]] || { echo "Arguments required: encrypted backup path and age identity path"; exit 2; }
root=$(cd "$(dirname "$0")/.." && pwd)
dc=(docker compose --project-directory "$root" --env-file "$root/deploy.env" -f "$root/compose.yaml")
services=$("${dc[@]}" ps --status running --services)
if grep -qx app <<<"$services"; then echo "Restore only to an offline, empty target."; exit 1; fi
age -d -i "$2" "$1" | gzip -dc | "${dc[@]}" run --rm --no-deps -T app node scripts/snapshot.js restore
