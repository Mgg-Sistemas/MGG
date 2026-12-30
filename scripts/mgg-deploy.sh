#!/usr/bin/env bash
# Instalar como mgg-deploy. El enlace mgg-autodeploy activa el modo del timer.
set -euo pipefail

REPO=/var/www/mgg
RELEASES=/var/www/mgg-releases
CURRENT=/var/www/mgg-current
STATE=/var/lib/mgg-deploy
DOMINIO=sistema.mineralgroupguayana.com
CONSERVAR=5
MAX_INTENTOS=3
GRACIA_CI=480

log() { printf '%s · %s\n' "$(date '+%d-%m %H:%M:%S')" "$*"; }
fallar() { log "ABORTADO: $*" >&2; exit 1; }
activa() { readlink "$CURRENT" 2>/dev/null || true; }

sha_publicado() {
  local release=$1
  [ -n "$release" ] || return 0
  cat "$STATE/releases/$(basename "$release").sha" 2>/dev/null || true
}

apuntar() {
  ln -sfn "$1" "$CURRENT.tmp"
  mv -Tf "$CURRENT.tmp" "$CURRENT"
}

comprobar() {
  curl -sk -o /dev/null -w '%{http_code}' --max-time 10 \
    -H "Host: $DOMINIO" "https://127.0.0.1/${1:-}" || true
}

bundle() {
  grep -m1 -o 'assets/index-[A-Za-z0-9_-]*\.js' "$1/index.html" | sed -n '1p'
}

comprobar_publicacion() {
  local http_root http_bundle
  http_root=$(comprobar)
  http_bundle=$(comprobar "$1")
  log "HTTP inicio ${http_root:-000} · archivo principal ${http_bundle:-000}"
  [ "$http_root" = 200 ] && [ "$http_bundle" = 200 ]
}

MODO=${1:-}
if [ "${0##*/}" = mgg-autodeploy ]; then
  MODO=--auto
fi

case "$MODO" in
  --auto) exec >> /var/log/mgg-autodeploy.log 2>&1 ;;
  --artifact)
    [ "$#" -eq 3 ] || fallar 'Uso: mgg-deploy --artifact <commit> <directorio dist>'
    [[ "$2" =~ ^[0-9a-f]{40}$ ]] || fallar 'Se requiere un SHA completo'
    ARTEFACTO=$(realpath -e -- "$3") || fallar 'Ruta de artefacto inexistente'
    [ -d "$ARTEFACTO" ] || fallar 'El artefacto debe ser un directorio'
    ;;
  ''|--list|--rollback) ;;
  *) fallar "opción desconocida: $MODO" ;;
esac

exec 9>/run/lock/mgg-deploy.lock
if [ "$MODO" = --artifact ]; then
  flock -w 900 9 || fallar 'Otro despliegue retuvo el candado'
else
  flock -n 9 || { log 'Otro despliegue en curso'; exit 0; }
fi
umask 022
install -d -m 0700 "$STATE" "$STATE/releases"
mkdir -p "$RELEASES"
ANTERIOR=$(activa)
PUBLICADO=$(sha_publicado "$ANTERIOR")

if [ "$MODO" = --list ]; then
  for release in "$RELEASES"/*/; do
    [ -d "$release" ] || continue
    release=${release%/}
    if [ "$release" = "$ANTERIOR" ]; then marca=' (activa)'; else marca=''; fi
    printf '%s %s%s\n' "$(basename "$release")" "$(sha_publicado "$release")" "$marca"
  done
  exit 0
fi

cd "$REPO"
if [ "$MODO" = --rollback ]; then
  [ -n "$ANTERIOR" ] || fallar 'No hay versión activa'
  PREVIA=''
  for release in "$RELEASES"/*/; do
    [ -d "$release" ] || continue
    release=${release%/}
    if [[ "$release" < "$ANTERIOR" ]]; then PREVIA=$release; fi
  done
  [ -n "$PREVIA" ] || fallar 'No hay versión anterior'
  JS=$(bundle "$PREVIA") || fallar 'La versión anterior carece de archivo principal'
  apuntar "$PREVIA"
  if ! comprobar_publicacion "$JS"; then
    apuntar "$ANTERIOR"
    fallar 'La versión anterior no respondió'
  fi
  # El timer esperará otro commit después de una reversión deliberada.
  printf '%s\n' "${PUBLICADO:-$(git rev-parse HEAD)}" > "$STATE/rollback.sha"
  log "Versión activa: $(basename "$PREVIA")"
  exit 0
fi

git fetch --quiet origin refs/heads/main
OBJETIVO=$(git rev-parse FETCH_HEAD)
REVERTIDO=$(cat "$STATE/rollback.sha" 2>/dev/null || true)

if [ "$MODO" = --artifact ]; then
  if [ "$2" != "$OBJETIVO" ]; then log "Omitido: $2 ya no es el commit de main"; exit 0; fi
  if [ "$OBJETIVO" = "$PUBLICADO" ] || [ "$OBJETIVO" = "$REVERTIDO" ]; then exit 0; fi
fi

if [ "$MODO" = --auto ]; then
  if [ "$OBJETIVO" = "$PUBLICADO" ] || [ "$OBJETIVO" = "$REVERTIDO" ]; then exit 0; fi
  if [ -f "$STATE/esperar-ci" ]; then
    AHORA=$(date +%s)
    SHA_OBSERVADO=''
    OBSERVADO=$AHORA
    if [ -f "$STATE/observado" ]; then read -r SHA_OBSERVADO OBSERVADO < "$STATE/observado"; fi
    if [ "$SHA_OBSERVADO" != "$OBJETIVO" ]; then
      printf '%s %s\n' "$OBJETIVO" "$AHORA" > "$STATE/observado"
      log "Espero al artefacto de CI para $OBJETIVO"
      exit 0
    fi
    if [ "$((AHORA - OBSERVADO))" -lt "$GRACIA_CI" ]; then exit 0; fi
  fi
  SHA_INTENTADO=''
  INTENTOS=0
  if [ -f "$STATE/intentos" ]; then
    read -r SHA_INTENTADO INTENTOS < "$STATE/intentos"
  fi
  if [ "$SHA_INTENTADO" != "$OBJETIVO" ]; then INTENTOS=0; fi
  if [ "$INTENTOS" -ge "$MAX_INTENTOS" ]; then exit 0; fi
  printf '%s %s\n' "$OBJETIVO" "$((INTENTOS + 1))" > "$STATE/intentos"
  log "Intento automático $((INTENTOS + 1))/$MAX_INTENTOS para $OBJETIVO"
fi

log "Despliego ${PUBLICADO:-sin SHA registrado} → $OBJETIVO"
if [ "$MODO" = --artifact ]; then
  NUEVO=$ARTEFACTO
else
  git reset --hard "$OBJETIVO" --quiet
  LOCK_SHA=$(sha256sum package-lock.json | cut -d ' ' -f1)
  LOCK_INSTALADO=$(cat "$STATE/package-lock.sha" 2>/dev/null || true)
  if [ "$LOCK_SHA" != "$LOCK_INSTALADO" ] || [ ! -f node_modules/.package-lock.json ]; then
    log 'Instalo dependencias'
    npm ci
    printf '%s\n' "$LOCK_SHA" > "$STATE/package-lock.sha"
  else
    log 'Dependencias sin cambios'
  fi

  log 'Compilo'
  VITE_BASE_PATH=/ npm run build
  NUEVO="$REPO/dist"
fi

JS=$(bundle "$NUEVO") || fallar 'El index no referencia el archivo principal'
[ -f "$NUEVO/$JS" ] || fallar "Falta el archivo $JS"
if grep -q 'VITE_BASE_PATH\|/proyecto/' "$NUEVO/index.html"; then fallar 'Base de rutas incorrecta'; fi
[ "$(du -sm "$NUEVO" | cut -f1)" -ge 3 ] || fallar 'El build parece incompleto'

REL=$(mktemp -d "$RELEASES/$(date +%Y%m%d-%H%M%S.%N).XXXXXX")
SHA_FILE="$STATE/releases/$(basename "$REL").sha"

log 'Precomprimo los archivos'
if ! cp -a "$NUEVO/." "$REL/" || ! chmod 0755 "$REL" ||
  ! find "$REL" -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.json' -o -name '*.html' \) \
    -size +1k -exec gzip -9 -k -f {} + ||
  ! printf '%s\n' "$OBJETIVO" > "$SHA_FILE"; then
  rm -rf -- "$REL"
  rm -f -- "$SHA_FILE"
  fallar 'La versión no se pudo preparar'
fi
# El SHA acompaña a la release en el estado privado, fuera del sitio web.
apuntar "$REL"
if ! comprobar_publicacion "$JS"; then
  if [ -n "$ANTERIOR" ]; then apuntar "$ANTERIOR"; else rm -f -- "$CURRENT"; fi
  rm -rf -- "$REL"
  rm -f -- "$SHA_FILE"
  fallar 'El build nuevo no respondió'
fi
rm -f "$STATE/intentos" "$STATE/rollback.sha" "$STATE/observado"
log "Publicado $OBJETIVO"

find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -printf '%p\n' | sort -r | tail -n +$((CONSERVAR + 1)) | while read -r vieja; do
  [ "$vieja" != "$(activa)" ] || continue
  rm -rf -- "$vieja"
  rm -f -- "$STATE/releases/$(basename "$vieja").sha"
done
