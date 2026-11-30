# Bitácora · Práctica 10 · OpenTelemetry y Jaeger

**Autor:** Anthony Rosero (`ajrm18`) · trabajo individual · Integración de Sistemas, PUCE · Semana 10

Entorno local: Windows 10, Docker Desktop, Node 26.1 (CI y Render usan Node 22), Jaeger `jaegertracing/jaeger:2.23.0` (`jaeger-p10`), RabbitMQ 3 (`rabbitmq-p10`, :5673) y PostgreSQL 16 (`pg-p10`, :5434). Los contenedores de las otras prácticas no se tocaron.

## 1. Evidencia por paso

| Paso | Qué se hizo | Resultado | Evidencia |
|---|---|---|---|
| 0 | Copia de `nestjs-productos-api` (P8) y de los 4 servicios de la Saga (P7), sin `.git`/`node_modules`; sin el orquestador | Prácticas anteriores intactas | `docs/prevencion-auditorias-anteriores.md` |
| 1 | Jaeger 2.23.0 en Docker | UI 200; `/api/services` 404 → API v3 | `docs/evidencia-local.txt` |
| 2 | `src/tracing.ts` en productos-api (endpoint y `service.name` por entorno, `fs` desactivado, health ignorado, `shutdown` en SIGTERM) | Arranca sin errores del exportador | `docs/evidencia-local.txt` |
| 3 | Tráfico a productos-api | Trazas `GET /api/v1/productos[/:id]` con spans de pg; con Jaeger caído la API responde igual (5 × 200, ~10 ms) y registra una sola línea de error | `docs/evidencia-local.txt` |
| 4 | Saga (ESM) | Solo con `import` en la primera línea: **0 trazas**. Con `--import` + hook: trazas HTTP y Express | `docs/evidencia-esm.txt` |
| 5 | Propagación por RabbitMQ (antes y después del código manual) | Ver §2 y §3 | `docs/evidencia-propagacion-antes.txt`, `docs/evidencia-propagacion-despues.txt` |
| 6 | Trace único distribuido | 1 traza, 4 servicios, orden correcto | `docs/evidencia-pasos-6-7.txt` |
| 7 | Compensación | Fallo **natural** (`PAGO_TASA_FALLO=0.4`), Pago en ERROR | `docs/evidencia-pasos-6-7.txt` |
| 8 | Cuello de botella artificial (800 ms en Inventario, temporal) | Span más largo identificado; delay revertido sin commit | `docs/evidencia-cuello-botella.txt` |
| 9 | 30 pedidos y percentiles; `verificar-trazas` | 30/30 trazas completas; PASS 5/5 | `docs/mediciones-sli.md`, `docs/verificacion-local.txt` |

## 2. PAUSA 1: lo que vio Anthony en Jaeger (Paso 5)

Respuesta textual de Anthony tras abrir la UI de Jaeger con el primer pedido, antes de escribir código de propagación:

> "Vi una sola traza (1 trace) con 4 servicios: nestjs-pedido-service, nestjs-inventario-service, nestjs-pago-service y nestjs-notificaciones-service. Tiene 8 spans y dura 434 ms. La propagación fue automática, sin código manual."

Coincide con la API: traceID `18b1fa38c97eb09ec16b9edcbd08b976`, 8 spans, 433.7 ms (`docs/evidencia-propagacion-antes.txt`).

## 3. Caso de propagación que ocurrió

**Caso: la propagación automática funcionó.** La guía anticipaba 4 trazas separadas, pero `@opentelemetry/instrumentation-amqplib` 0.72.0 soporta `amqplib >=0.5.5 <3`. La Saga usa amqplib 2.3.1 a través de `amqp-connection-manager` 5.0.1, así que `publish` y `consume` quedaron parcheados y el `traceparent` viajó solo. Esto funcionó **solo** porque el hook de ESM del Paso 4 estaba activo; sin él no se instrumenta nada.

Aun así se implementó la propagación manual (`src/tracing-rmq.ts`, igual en los 4 servicios) y se desactivó la instrumentación de amqplib, por tres motivos comprobados:

1. **Nombres sin significado:** `publish <default>` y `inventario_queue process` no dicen qué evento de la Saga es. Ahora son `publicar pedido_creado`, `procesar pago_fallido`, etc.
2. **Sin datos de negocio ni de error:** no había `correlation_id`, `pedido.id` ni estado ERROR cuando el pago falla. Ahora el span de Pago queda en `ERROR` con `recordException("Pago rechazado por la pasarela")`.
3. **Seguridad:** los spans automáticos incluían `messaging.url` con usuario y host del broker. La contraseña salía enmascarada, pero en la nube eso sería la URL de CloudAMQP publicada en un Jaeger de acceso público.

Tras el cambio, la traza `e9a4cdf84fa574f22bfed4739d619b7d` conserva la relación padre-hijo, tiene los atributos nuevos y no tiene spans de amqplib (`docs/evidencia-propagacion-despues.txt`). Las pruebas unitarias usan un `RmqContext` falso (`test/rmq-falso.ts`) y `src/tracing-rmq.spec.ts` comprueba la inyección y extracción con un exportador en memoria.

## 4. TraceIDs de referencia

| Paso | traceID | Detalle |
|---|---|---|
| 5 (antes, automática) | `18b1fa38c97eb09ec16b9edcbd08b976` | 8 spans, 4 servicios, 433.7 ms |
| 5 (después, manual) | `e9a4cdf84fa574f22bfed4739d619b7d` | primer pedido tras el cambio |
| 6 · trace único | `21e4811f55eff6934423522063e19924` | `cid-e008204b`, 8 spans, Pedido → Inventario → Pago → Notificaciones por padre-hijo y por startTime, 14.1 ms |
| 7 · compensación | `351065be56477bf210e5f41f7ab8b97e` | `cid-03688c7f`, fallo natural (sin `forzarFalloPago`), Pago `ERROR`, 10 spans hasta `procesar inventario_liberado`, pedido `Cancelado` |
| 8 · cuello de botella | `c2dc9a7789931a7bddc24e3199a7e68b` | `procesar pedido_creado` (Inventario) = 806.0 ms de 835.5 ms (96 %); el siguiente span dura 6.1 ms |

En el Paso 7 bastaron 10 pedidos: 2 fallaron solos (`cid-03688c7f` y `cid-3951370c`), así que no hizo falta `forzarFalloPago`. `verificar-trazas` sí lo usa, para que su chequeo 4 sea determinista.

En el Paso 8, el primer pedido tras reiniciar (`b9e319e8…`) tuvo todos los spans de publicación lentos (140–180 ms, canales AMQP en frío). Por eso se tomó el segundo, ya en caliente. El delay se escribió solo en el árbol de trabajo y se revirtió con `git checkout`. `git diff`, `grep` sobre `src/` y `dist/` y `git log -S` confirman que no está en ningún commit ni en la nube.

## 5. SLI/SLO (lo redacta Anthony)

Datos recopilados (detalle y datos crudos en `docs/mediciones-sli.md`). Duración total de la traza "Crear Pedido", local, 30 pedidos:

| Caso | n | p50 (ms) | p95 (ms) | p99 (ms) | máximo (ms) |
|---|---|---|---|---|---|
| Éxito (hasta Notificaciones) | 20 | 14.4 | 177.3 | 393.3 | 393.3 |
| Compensación (hasta `inventario_liberado`) | 10 | 15.2 | 184.7 | 184.7 | 184.7 |
| Todas | 30 | 15.2 | 184.7 | 393.3 | 393.3 |

Nube: _pendiente; se completa tras el despliegue_.

**SLI (en mis palabras):**

&nbsp;

**SLO (en mis palabras):**

&nbsp;

## 6. Reflexión: qué sería imposible sin trazas distribuidas (lo redacta Anthony)

&nbsp;

&nbsp;

## 7. Declaración de uso de IA

- **Herramienta:** Claude Code
- **Nivel de uso:** Alto. Asistente de implementación y verificación de punta a punta.
- **Qué se le pidió:** copiar productos-api (P8) y los 4 servicios de la Saga (P7) sin tocar los originales; levantar Jaeger 2.x y RabbitMQ propios en Docker; instrumentar los 5 servicios con OpenTelemetry (endpoint, token y `service.name` por entorno, health checks ignorados, sin caída si falta el colector); diagnosticar y corregir los errores de la guía (Jaeger v1, API `/api/services`, exportador de métricas, carga en ESM); comprobar si la propagación por RabbitMQ era automática antes de escribir código e implementar la propagación manual con spans PRODUCER/CONSUMER y ERROR en Pago; obtener por la API de Jaeger el trace único, la compensación y el cuello de botella temporal (y revertirlo); medir percentiles para el SLI/SLO sin redactarlos; escribir `verificar-trazas`, el CI, la imagen de Jaeger con proxy y token para Render, el Blueprint, el README y esta bitácora; desplegar y auditar la práctica.
- **Qué se modificó/verificó manualmente:**
  -
  -
