#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$project_dir"
if [[ ! -f deploy/production/production.env ]]; then
  echo "Falta deploy/production/production.env" >&2
  exit 1
fi

exec 9>"$project_dir/.deploy.lock"
flock -n 9 || { echo "Ya hay otro despliegue en ejecución." >&2; exit 1; }

compose=(docker compose --env-file deploy/production/production.env -f compose.production.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" pull --policy always app
"${compose[@]}" up -d --no-build --wait --wait-timeout 150
"${compose[@]}" ps -a
