#!/usr/bin/env bash
set -euo pipefail

repository="${GITLAB_REGISTRY_IMAGE#registry.gitlab.com/}"
[[ "$GITLAB_REGISTRY_IMAGE" =~ ^registry\.gitlab\.com/[a-z0-9._/-]+$ ]]
[[ "$RELEASE_TAG" =~ ^catalog-[a-zA-Z0-9][a-zA-Z0-9_.-]{0,110}$ ]]
[[ -n "$GITLAB_REGISTRY_USERNAME" && -n "$GITLAB_REGISTRY_PASSWORD" ]]

token="$(
  curl --silent --show-error --fail --max-time 25 --user "$GITLAB_REGISTRY_USERNAME:$GITLAB_REGISTRY_PASSWORD" \
    --get --data-urlencode "service=container_registry" \
    --data-urlencode "scope=repository:$repository:pull" \
    https://gitlab.com/jwt/auth | jq -er '(.token // .access_token) | select(type == "string" and length > 0)'
)"

status="$(curl --silent --show-error --max-time 25 -o /dev/null -w '%{http_code}' --head \
  -H "Authorization: Bearer $token" \
  -H "Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json" \
  "https://registry.gitlab.com/v2/$repository/manifests/$RELEASE_TAG")"

case "$status" in
  404) echo "Etiqueta disponible: $RELEASE_TAG" ;;
  200) echo "::error::La etiqueta $RELEASE_TAG ya existe. Incrementa la versión o elige otra etiqueta."; exit 1 ;;
  *) echo "::error::No se pudo verificar la etiqueta (HTTP $status). Publicación cancelada."; exit 1 ;;
esac
