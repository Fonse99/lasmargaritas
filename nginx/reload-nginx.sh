#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="$project_dir/deploy/production/production.env"
mode="${1:-tls}"
if [[ "$mode" != bootstrap && "$mode" != tls ]]; then
  echo "Uso: $0 bootstrap|tls" >&2
  exit 1
fi
if [[ ! -f "$env_file" ]]; then
  echo "Falta $env_file" >&2
  exit 1
fi

PUBLIC_HOST="$(sed -n 's/^PUBLIC_HOST=//p' "$env_file")"
APP_PORT="$(sed -n 's/^APP_PORT=//p' "$env_file")"
APP_PORT="${APP_PORT:-10000}"
export PUBLIC_HOST APP_PORT
if [[ ! "$PUBLIC_HOST" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,63}$ ]] ||
   [[ ! "$APP_PORT" =~ ^[1-9][0-9]{0,4}$ ]] || (( APP_PORT > 65535 )); then
  echo "Revisa PUBLIC_HOST y APP_PORT en production.env." >&2
  exit 1
fi

template="lasmargaritas-public.conf.template"
if [[ "$mode" == bootstrap ]]; then
  template="lasmargaritas-http.conf.template"
else
  sudo test -s "/etc/letsencrypt/live/$PUBLIC_HOST/fullchain.pem"
fi

rendered="$(mktemp)"
previous="$(mktemp)"
trap 'rm -f "$rendered" "$previous"' EXIT
target=/etc/nginx/sites-available/lasmargaritas.conf
link=/etc/nginx/sites-enabled/lasmargaritas.conf
had_previous=false
if sudo test -f "$target"; then
  sudo cat "$target" > "$previous"
  had_previous=true
fi

envsubst '${PUBLIC_HOST} ${APP_PORT}' < "$project_dir/nginx/$template" > "$rendered"
sudo install -m 644 "$rendered" "$target"
sudo ln -sfn "$target" "$link"
if ! sudo nginx -t; then
  if "$had_previous"; then sudo install -m 644 "$previous" "$target"; else sudo rm -f "$link" "$target"; fi
  exit 1
fi
sudo systemctl reload nginx
