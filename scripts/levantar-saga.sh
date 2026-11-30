#!/usr/bin/env bash
# Levanta los 4 servicios de la Saga (ya compilados con `npm run build`) con OpenTelemetry.
# Cada servicio arranca con `node --import ./dist/tracing.js` (hook de ESM, ver docs/evidencia-esm.txt).
# Variables: RABBITMQ_URL (por defecto amqp://localhost:5672), OTEL_EXPORTER_OTLP_TRACES_ENDPOINT,
#            RABBITMQ_API (API de administración para comprobar consumidores, opcional).
# Uso: bash scripts/levantar-saga.sh     (los logs quedan en logs/<servicio>.log)
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$RAIZ/logs"
export RABBITMQ_URL="${RABBITMQ_URL:-amqp://localhost:5672}"
# Sin PORT, los workers no abren /health (igual que en la P7); Pedido escucha en el 3000.
unset PORT

# Orden de la guía de la P7: primero los consumidores del final de la cadena.
for s in notificaciones pago inventario pedido; do
  (cd "$RAIZ/nestjs-$s-service" && nohup node --import ./dist/tracing.js dist/main.js >"$RAIZ/logs/$s.log" 2>&1 &)
done

for _ in $(seq 1 90); do
  if curl -sf -o /dev/null http://localhost:3000/health; then break; fi
  sleep 2
done
curl -sf -o /dev/null http://localhost:3000/health || { echo "Pedido no respondió en :3000" >&2; tail -n 20 "$RAIZ"/logs/*.log >&2; exit 1; }

# Espera a que las 4 colas tengan consumidor (si hay API de administración de RabbitMQ).
if [ -n "${RABBITMQ_API:-}" ]; then
  for _ in $(seq 1 60); do
    listas=0
    for q in pedido_queue inventario_queue pago_queue notificaciones_queue; do
      c=$(curl -s -u guest:guest "$RABBITMQ_API/api/queues/%2F/$q" | sed -n 's/.*"consumers":\([0-9]*\).*/\1/p' | head -1)
      [ "${c:-0}" -ge 1 ] && listas=$((listas + 1))
    done
    [ "$listas" -eq 4 ] && { echo "Saga lista: 4 colas con consumidor"; exit 0; }
    sleep 2
  done
  echo "No todas las colas tienen consumidor" >&2
  exit 1
fi
echo "Saga lista (Pedido responde en :3000)"
