# Práctica 10 · Observabilidad con OpenTelemetry y Jaeger

**Integración de Sistemas · PUCE · Semana 10** · Autor: **Anthony Rosero** (`ajrm18`) · trabajo individual

Instrumentación con OpenTelemetry de la API de Productos (copia de la P8) y de los 4 microservicios de la Saga coreografiada (copia de la P7: Pedido, Inventario, Pago y Notificaciones). Las trazas se ven en Jaeger 2.x. El contexto W3C (`traceparent`) viaja en las cabeceras AMQP de RabbitMQ, así que **un pedido completo es una sola traza distribuida**, incluida la compensación (`pago_fallido → inventario_liberado`).

> Las prácticas anteriores no se tocaron: este repositorio tiene **copias** (sin `.git` ni `node_modules`) y su propia infraestructura (contenedores `*-p10`, CloudAMQP `practica-10`, Neon `practica-10`, servicios Render `ajrm18-p10-*`).

## Arquitectura

```mermaid
flowchart LR
  cliente([curl.exe / verificar-trazas]) -->|POST /pedidos| pedido
  cliente -->|GET /api/v1/productos| api

  subgraph saga [Saga coreografiada · RabbitMQ]
    pedido[nestjs-pedido-service] -- "pedido_creado<br/>headers.traceparent" --> inventario[nestjs-inventario-service]
    inventario -- "inventario_reservado<br/>headers.traceparent" --> pago[nestjs-pago-service]
    pago -- "pago_procesado" --> notificaciones[nestjs-notificaciones-service]
    pago -. "pago_fallido (span ERROR)" .-> inventario
    inventario -. "inventario_liberado" .-> pedido
  end

  api[nestjs-productos-api] --> pg[(PostgreSQL / Neon)]

  subgraph jaegerbox [Jaeger 2.23.0 + Caddy · un solo puerto]
    caddy{{Caddy}} -->|/v1/traces + x-otlp-token| otlp[OTLP HTTP :4318]
    caddy -->|"/ y /api/v3"| ui[UI y API de consulta :16686]
    otlp --> mem[(memoria · max_traces 10000)]
    ui --> mem
  end

  pedido & inventario & pago & notificaciones & api -. "OTLP/HTTP (BatchSpanProcessor)" .-> caddy
```

Cada publicación crea un span `PRODUCER` (`publicar <patrón>`) que inyecta `traceparent` en las cabeceras del mensaje (`RmqRecordBuilder`). Cada handler crea un span `CONSUMER` (`procesar <patrón>`) hijo de ese contexto (`src/tracing-rmq.ts`). Atributos: `messaging.system=rabbitmq`, `messaging.destination.name`, `correlation_id`, `pedido.id`, `saga.evento`, `saga.resultado`. Un pago rechazado deja el span de Pago en `ERROR` con `recordException`.

## Enlaces desplegados (Render, plan free)

| Recurso | URL |
|---|---|
| Repositorio | https://github.com/ajrm18/otel-jaeger-practica-10 |
| Jaeger UI | https://ajrm18-p10-jaeger.onrender.com |
| Jaeger: health del colector | https://ajrm18-p10-jaeger.onrender.com/salud |
| Pedido: crear pedido | `POST` https://ajrm18-p10-pedido.onrender.com/pedidos |
| Pedido: despertar a todos | https://ajrm18-p10-pedido.onrender.com/estado-servicios |
| Pedido: health | https://ajrm18-p10-pedido.onrender.com/health |
| productos-api | https://ajrm18-p10-productos-api.onrender.com/api/v1/productos |
| productos-api: health (con la base) | https://ajrm18-p10-productos-api.onrender.com/api/v1/health |
| Inventario: health | https://ajrm18-p10-inventario.onrender.com/health |
| Pago: health | https://ajrm18-p10-pago.onrender.com/health |
| Notificaciones: health | https://ajrm18-p10-notificaciones.onrender.com/health |

Crear un pedido en la nube desde PowerShell:

```powershell
curl.exe -X POST https://ajrm18-p10-pedido.onrender.com/pedidos -H "Content-Type: application/json" -d "{\"productoId\":1,\"cantidad\":2}"
```

Si `curl.exe` falla con un error de TLS (antivirus que intercepta HTTPS), añade `--ssl-no-revoke`. Los scripts del repositorio usan `fetch` de Node y no dependen de curl.

## Antes de la demo

1. **Render free duerme los servicios tras 15 min sin tráfico** y el arranque tarda hasta 1 minuto. Abre `https://ajrm18-p10-pedido.onrender.com/estado-servicios`, que despierta a Jaeger, Inventario, Pago y Notificaciones; espera a que todos digan `ok` y abre `https://ajrm18-p10-productos-api.onrender.com/api/v1/health`.
2. **Jaeger guarda las trazas en memoria: al dormirse o reiniciarse se pierden.** Hay que generar tráfico nuevo justo antes de mostrarlo: `node scripts/verificar-trazas.mjs` con las URLs de la nube (ver abajo).
3. En la UI de Jaeger, elige *Service* `nestjs-pedido-service`, *Operation* `POST /pedidos` y *Find Traces*. La traza de compensación es la que tiene el span rojo en `nestjs-pago-service`.

## Ejecución local (Windows, PowerShell)

Requisitos: Docker Desktop y Node 24.9 o superior. La Saga funciona desde Node 22, pero productos-api usa NestJS 12, que es solo ESM, desde CommonJS, y su Jest necesita `require(esm)` nativo. En CI y Render: Node 22 para la Saga y 24 para productos-api. Los contenedores usan nombres y puertos propios para no chocar con los de otras prácticas.

```powershell
docker run -d --name jaeger-p10   -p 16686:16686 -p 4318:4318 jaegertracing/jaeger:2.23.0
docker run -d --name rabbitmq-p10 -p 5673:5672 -p 15673:15672 rabbitmq:3-management
docker run -d --name pg-p10 -p 127.0.0.1:5434:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=productos_p10 postgres:16

foreach ($p in Get-ChildItem -Directory nestjs-*) { Push-Location $p; npm ci; npm run build; Pop-Location }

# productos-api (CommonJS): import './tracing' es la primera línea de main.ts
$env:DATABASE_URL = 'postgresql://postgres:postgres@localhost:5434/productos_p10'; $env:PORT = '3001'
Start-Process node -ArgumentList 'dist/main' -WorkingDirectory nestjs-productos-api

# Saga (ESM): el SDK se carga con --import para registrar el hook de ESM (corrección del Paso 4)
$env:RABBITMQ_URL = 'amqp://localhost:5673'; $env:RABBITMQ_API = 'http://localhost:15673'
bash scripts/levantar-saga.sh       # Git Bash: levanta los 4 servicios y espera a las 4 colas

curl.exe -X POST http://localhost:3000/pedidos -H "Content-Type: application/json" -d "{\"productoId\":1,\"cantidad\":2}"
start http://localhost:16686
```

## Variables de entorno

| Variable | Servicios | Valor por defecto / ejemplo | Secreta |
|---|---|---|---|
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | los 5 Node | `http://localhost:4318/v1/traces` · nube: `https://ajrm18-p10-jaeger.onrender.com/v1/traces` | no |
| `OTEL_EXPORTER_OTLP_HEADERS` | los 5 Node | `x-otlp-token=<token>` (solo en la nube) | **sí** (`sync: false`) |
| `OTEL_SERVICE_NAME` | los 5 Node | `nestjs-<servicio>` | no |
| `OTLP_TOKEN` | Jaeger | 48 caracteres hex; sin él (o con menos de 24) el contenedor no arranca | **sí** |
| `JAEGER_MAX_TRACES` | Jaeger | `10000` | no |
| `RABBITMQ_URL` | Saga | `amqp://localhost:5672` · nube: `amqps://…` de CloudAMQP `practica-10` | **sí** |
| `DATABASE_URL` | productos-api | Neon `practica-10` en la nube | **sí** |
| `NODE_ENV` | productos-api | `production` en Render (SSL, sin `synchronize`) | no |
| `PAGO_TASA_FALLO` | Pago | `0.4` | no |
| `OTEL_ESM_HOOK` | Saga | `off` solo para reproducir el fallo del Paso 4 | no |
| `TOLERANCIA_RELOJ_MS` | scripts | `20` (desfase de reloj admitido entre procesos) | no |

Si Jaeger no está disponible, los servicios siguen respondiendo. El SDK registra **una sola línea JSON por minuto** (`componente: "opentelemetry"`) en lugar de un volcado de pila por cada lote (`docs/evidencia-local.txt`).

## Scripts

| Script | Qué hace |
|---|---|
| `node scripts/verificar-trazas.mjs --jaeger <url> --pedido <url> [--productos <url>]` | 6 chequeos PASS/FAIL sobre el **contenido** de las trazas, solo de esta corrida (genera su propio tráfico; `--productos` por defecto `http://localhost:3001`) |
| `node scripts/medir-sli.mjs --n 30 [--jaeger …] [--pedido …] [--salida docs/mediciones-sli.md]` | p50/p95/p99/máximo de la traza "Crear Pedido", separando éxito y compensación |
| `node scripts/enviar-pedidos.mjs --n 10 [--forzar-fallo]` | envía pedidos y muestra su estado final |
| `node scripts/inspeccionar-trazas.mjs --servicio <s> \| --traza <id>` | árbol de spans de una traza desde la API v3 |
| `bash scripts/levantar-saga.sh` | levanta la Saga con `--import ./dist/tracing.js` y espera a sus colas |

## Correcciones a la guía

| # | La guía dice | Qué pasa | Corrección |
|---|---|---|---|
| 1 | `jaegertracing/all-in-one:latest` | es Jaeger v1, sin soporte (aviso *End-of-life* al arrancar) | `jaegertracing/jaeger:2.23.0` (versión fija) |
| 2 | consultar `/api/services` | 404 en Jaeger 2.x | API v3: `/api/v3/services`, `/api/v3/traces?query.service_name=…` |
| 3 | `NodeSDK` con solo `traceExporter` | el SDK también exporta métricas a `/v1/metrics` → 404 cada minuto | `OTEL_METRICS_EXPORTER=none` y `OTEL_LOGS_EXPORTER=none` |
| 4 | `import './tracing'` en la primera línea basta | en los servicios ESM de la Saga da **0 trazas** (`docs/evidencia-esm.txt`) | `node --import ./dist/tracing.js dist/main.js` + `module.register('@opentelemetry/instrumentation/hook.mjs')` |
| 5 | la propagación por RabbitMQ requiere código manual | `instrumentation-amqplib` 0.72 soporta amqplib 2.x y **ya** producía una sola traza (PAUSA 1) | propagación manual igualmente (nombres por evento, `correlation_id`, ERROR en Pago) y amqplib desactivada: exponía usuario y host del broker en `messaging.url` |
| 6 | instrumentación automática completa | spans de `fs`, de cada middleware y de `pg` sin padre; health checks de Render cada pocos segundos; raíz llamada solo `GET` | `fs`/`dns`/`net`/`router` desactivados, `ignoreLayers` de Express, `requireParentSpan` en pg, `/health` ignorado, nombre `MÉTODO /ruta` |
| 7 | comparar el orden por `startTime` | entre procesos hay ~1 ms de desfase y la resolución es de 1 ms: Notificaciones puede "empezar" antes que Pago | el orden se valida por la cadena padre-hijo y el `startTime` con 20 ms de tolerancia solo entre servicios distintos |

## Resultados de la verificación

| Entorno | `verificar-trazas` | Evidencia |
|---|---|---|
| Local (Windows, Docker) | **PASS 6/6** (tras la auditoría; antes 5/5) | `docs/verificacion-local.txt` |
| Clon limpio en `%TEMP%` | **PASS 5/5** (`b22ebae`, antes del chequeo 6) | `docs/AUDITORIA_PRACTICA_10.md` |
| CI (GitHub Actions) | **PASS 6/6** (`8c04cf2`) | job `verificar-trazas` |
| Nube (Render) | **PASS 5/5** con `d94caa3`; **5/6** con `8c04cf2` hasta el Manual Deploy de productos-api (chequeo 6, IP) | `docs/evidencia-nube.txt` |

Trazas de referencia (local): trace único `21e4811f55eff6934423522063e19924`, compensación natural `351065be56477bf210e5f41f7ab8b97e` y cuello de botella `c2dc9a7789931a7bddc24e3199a7e68b` (Inventario, 806 ms de 835 ms). El detalle está en `BITACORA.md`.

## Pruebas

| Proyecto | Unitarias | e2e |
|---|---|---|
| nestjs-productos-api | 30 (Jest) | 13 contra PostgreSQL real |
| nestjs-pedido-service | 19 (Vitest) | 10 |
| nestjs-inventario-service | 18 | 2 |
| nestjs-pago-service | 19 | 2 |
| nestjs-notificaciones-service | 15 | 2 |

`src/tracing-rmq.spec.ts` comprueba con un `InMemorySpanExporter` que el `traceparent` viaja y que el CONSUMER es hijo del PRODUCER. También verifica que un fallo marca `ERROR` y que el PRODUCER no se cierra antes de que el broker acepte el mensaje.

## Documentación

- `BITACORA.md`: evidencia por paso, PAUSA 1, traceIDs, SLI/SLO y declaración de uso de IA.
- `docs/`: evidencias en texto plano y `prevencion-auditorias-anteriores.md` (R01–R30).
