#!/bin/sh
# Arranque del contenedor: Caddy en segundo plano y Jaeger en primer plano (si Jaeger cae,
# el contenedor termina y Render lo reinicia).
set -eu

# El token se pega a mano en Render: Set-Clipboard de PowerShell agrega "\r\n" y es fácil
# arrastrar espacios. Caddy sustituye {$OTLP_TOKEN} ANTES de leer el Caddyfile, así que un
# espacio o salto de línea partía el matcher ("malformed header matcher", deploy fallido).
# Se quita todo el espacio en blanco y luego se valida el contenido.
OTLP_TOKEN=$(printf '%s' "${OTLP_TOKEN:-}" | tr -d '[:space:]')
export OTLP_TOKEN

# Sin token, /v1/traces quedaría abierto (o el matcher compararía con ""): no se arranca.
if [ "${#OTLP_TOKEN}" -lt 24 ]; then
  echo '{"service":"jaeger-p10","status":"error","error":"OTLP_TOKEN no definido o con menos de 24 caracteres"}' >&2
  exit 1
fi
# Solo caracteres seguros para una cabecera HTTP y para el Caddyfile (sin comillas ni llaves).
case "$OTLP_TOKEN" in
  *[!A-Za-z0-9._~-]*)
    echo '{"service":"jaeger-p10","status":"error","error":"OTLP_TOKEN solo admite letras, dígitos y . _ ~ -"}' >&2
    exit 1
    ;;
esac

caddy start --config /etc/caddy/Caddyfile --adapter caddyfile
exec /usr/local/bin/jaeger --config /etc/jaeger/config.yaml
