#!/bin/sh
# Arranque del contenedor: Caddy en segundo plano y Jaeger en primer plano (si Jaeger cae,
# el contenedor termina y Render lo reinicia).
set -eu

# Sin token, /v1/traces quedaría abierto (o el matcher de Caddy compararía con ""): no se arranca.
OTLP_TOKEN="${OTLP_TOKEN:-}"
if [ "${#OTLP_TOKEN}" -lt 24 ]; then
  echo '{"service":"jaeger-p10","status":"error","error":"OTLP_TOKEN no definido o con menos de 24 caracteres"}' >&2
  exit 1
fi

caddy start --config /etc/caddy/Caddyfile --adapter caddyfile
exec /usr/local/bin/jaeger --config /etc/jaeger/config.yaml
