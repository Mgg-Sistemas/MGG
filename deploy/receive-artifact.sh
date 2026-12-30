#!/usr/bin/env bash
set -euo pipefail

# Entrada del usuario de despliegue de GitHub Actions. El producto selecciona
# el publicador local, y solo se admite el formato «publish <SHA de main>».
publisher="${1:?Falta el publicador del producto}"
if [[ "${SSH_ORIGINAL_COMMAND:-}" =~ ^publish\ ([0-9a-f]{40})$ ]]; then
  commit="${BASH_REMATCH[1]}"
else
  echo 'Se esperaba publish seguido del SHA completo' >&2
  exit 2
fi

staging="$(mktemp -d)"
trap 'rm -rf -- "$staging"' EXIT
timeout 180 python3 -c '
import pathlib, shutil, sys, tarfile

root = pathlib.Path(sys.argv[1])
remaining = 300 * 1024 * 1024
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|gz") as archive:
    for count, entry in enumerate(archive, 1):
        relative = pathlib.PurePosixPath(entry.name)
        if not relative.parts or relative.parts[0] not in {"dist", "commit.txt"} or ".." in relative.parts:
            raise SystemExit("Ruta inesperada en el artefacto")
        if count > 20_000 or entry.size > remaining:
            raise SystemExit("Artefacto demasiado grande")
        dest = root.joinpath(*relative.parts)
        if entry.isdir() and relative.parts[0] == "dist":
            dest.mkdir(parents=True, exist_ok=True)
        elif entry.isfile() and (len(relative.parts) > 1 or relative.name == "commit.txt"):
            remaining -= entry.size
            dest.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(entry) as reader, dest.open("xb") as writer:
                shutil.copyfileobj(reader, writer)
        else:
            raise SystemExit("Tipo de archivo inesperado")
' "$staging"
test -s "$staging/dist/index.html"
test "$(cat "$staging/commit.txt")" = "$commit"
timeout 600 "$publisher" --artifact "$commit" "$staging/dist"
