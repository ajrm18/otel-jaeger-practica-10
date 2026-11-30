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
| 9 | 30 pedidos y percentiles (local y nube); `verificar-trazas` | 30/30 trazas completas en cada entorno; PASS 5/5 en local, CI y nube | `docs/mediciones-sli.md`, `docs/verificacion-local.txt`, `docs/evidencia-nube.txt` |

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
| Nube · trace único | `323fcd2a4d0a8b06b4ead19773247515` | `cid-9d14c7cc`, 8 spans de 4 servicios en Render (`verificar-trazas`) |
| Nube · compensación | `187e09ed9505f004c6ed5c97f7068f49` | `cid-8ce7e603`, `forzarFalloPago`, Pago `ERROR`, 10 spans |

Jaeger en la nube guarda las trazas en memoria: los traceIDs de la nube dejan de existir cuando el servicio se reinicia o se duerme (ver "Antes de la demo" en el README).

En el Paso 7 bastaron 10 pedidos: 2 fallaron solos (`cid-03688c7f` y `cid-3951370c`), así que no hizo falta `forzarFalloPago`. `verificar-trazas` sí lo usa, para que su chequeo 4 sea determinista.

En el Paso 8, el primer pedido tras reiniciar (`b9e319e8…`) tuvo todos los spans de publicación lentos (140–180 ms, canales AMQP en frío). Por eso se tomó el segundo, ya en caliente. El delay se escribió solo en el árbol de trabajo y se revirtió con `git checkout`. `git diff`, `grep` sobre `src/` y `dist/` y `git log -S` confirman que no está en ningún commit ni en la nube.

## 5. SLI/SLO de "Crear Pedido"

Datos (detalle y datos crudos en `docs/mediciones-sli.md`). Duración total de la traza "Crear Pedido": desde el span raíz `POST /pedidos` hasta el fin del último span (`procesar pago_procesado` en Notificaciones o `procesar inventario_liberado` en Pedido). 30 pedidos en cada entorno, sin `forzarFalloPago`:

| Entorno | Caso | n | p50 (ms) | p95 (ms) | p99 (ms) | máximo (ms) |
|---|---|---|---|---|---|---|
| Local | Éxito | 20 | 14.4 | 177.3 | 393.3 | 393.3 |
| Local | Compensación | 10 | 15.2 | 184.7 | 184.7 | 184.7 |
| Local | Todas | 30 | 15.2 | 184.7 | 393.3 | 393.3 |
| Nube | Éxito | 17 | 12.2 | 21.1 | 21.1 | 21.1 |
| Nube | Compensación | 13 | 14.1 | 23.1 | 23.1 | 23.1 |
| Nube | Todas | 30 | 13.1 | 21.1 | 23.1 | 23.1 |

En los dos entornos, 30 de 30 pedidos terminaron con una traza completa y una cadena padre-hijo correcta. Visto desde mi PC en Ecuador, `POST /pedidos` a la nube tarda en p50 167 ms; casi todo es latencia de red, porque el procesamiento dentro de Render dura unos 13 ms.

**SLI.** Elijo como indicador el porcentaje de pedidos cuya Saga termina, sea por el camino feliz (Notificaciones) o por la compensación completa (`inventario_liberado` en Pedido), en 100 ms o menos. Lo mido con la duración total de la traza "Crear Pedido" en Jaeger. Cuento la compensación como "terminada" porque es un resultado correcto del negocio: el stock se devuelve y el pedido queda `Cancelado`. Lo que me importa es que la Saga no quede a medias ni tarde demasiado. Mido la traza y no el tiempo HTTP porque `POST /pedidos` responde 201 antes de que pasen Inventario, Pago y Notificaciones. El tiempo HTTP no muestra si la Saga llegó al final; la traza sí.

**SLO.** El 95 % de los pedidos de cada ventana de 7 días debe completar la Saga (éxito o compensación) en 100 ms o menos, medido con la duración de la traza en Jaeger. Lo justifico así:
- En la nube, p95 = 21.1 ms y máximo = 23.1 ms, así que 100 ms deja casi 5 veces de margen. Eso absorbe la variación de CloudAMQP gratis y de Render free sin que el SLO se rompa con cualquier pico.
- En local, el p95 fue de 184.7 ms y el p99 de 393.3 ms. Esos picos son los primeros mensajes después de arrancar (canales AMQP en frío, como el pedido de 140–180 ms por publicación del Paso 8) y Windows con poca memoria. No los tomo como meta: el entorno que importa es la nube, pero esos datos me muestran que el arranque en frío existe y que un SLO por encima del p99 sería demasiado exigente.
- No pongo 99 % porque con 30 pedidos el p99 es en la práctica el máximo, y no tengo datos suficientes para defender ese número. Tampoco cuento los pedidos hechos justo después de que Render despierta un servicio (hasta 1 minuto); ese caso lo cubro con el procedimiento "Antes de la demo" del README.
- Si la duración del Paso 8 (835 ms con el retraso en Inventario) apareciera en producción, el SLO se incumpliría de inmediato y la traza diría qué servicio tiene la culpa. Ese es justamente el valor de medirlo con trazas.

## 6. Reflexión: qué sería imposible sin trazas distribuidas

Sin trazas distribuidas cada servicio solo puede contar su parte, y en esta práctica casi todo lo importante estaba entre servicios.

Lo primero fue la propagación. La guía esperaba 4 trazas sueltas y Jaeger me mostró 1 traza con 4 servicios, 8 spans y 434 ms, sin código manual. Sin trazas no habría podido saber que `instrumentation-amqplib` ya inyectaba el `traceparent` en RabbitMQ. Con logs solo habría visto cuatro líneas con el mismo `correlationId`, sin padre-hijo y sin tiempos comparables. Tampoco habría visto que esos spans automáticos publicaban `messaging.url` con el usuario y el host del broker, ni que exponían la IP del cliente en `client.address`. Esas dos cosas las encontré mirando los atributos de la traza.

Lo segundo fue la compensación. En la traza `351065be…` se ve en una sola pantalla que Pago marcó `ERROR` ("Pago rechazado por la pasarela"), que eso disparó `pago_fallido`, que Inventario devolvió el stock y que Pedido quedó `Cancelado`, en orden y con duraciones. Sin trazas tendría que juntar a mano los logs de tres procesos y adivinar el orden por la hora. Eso no funciona: entre procesos hay alrededor de 1 ms de desfase de reloj y vi que Notificaciones a veces "empieza" antes que Pago. Solo la relación padre-hijo da el orden causal real.

Lo tercero fue el cuello de botella. Con el retraso de 800 ms, el cliente solo habría notado que "el pedido tarda". En la traza `c2dc9a77…`, el span `procesar pedido_creado` de Inventario ocupa 806 ms de 835 ms (96 %) y el siguiente dura 6 ms. Sin trazas tendría que medir servicio por servicio o poner temporizadores a mano en cada uno.

Por último, el problema de ESM. Con `import './tracing'` como primera línea la aplicación arrancaba sin errores y Jaeger mostraba 0 trazas. Que no llegue nada a Jaeger fue la señal de que la instrumentación no se estaba cargando. Lo comprobé ejecutando el mismo `dist` con y sin `--import`.

En resumen, lo imposible sin trazas es ver la causa y el tiempo de algo que cruza varios procesos y una cola: quién llamó a quién, en qué orden, cuál falló y cuál tardó.

## 7. Declaración de uso de IA

- **Herramienta:** Claude Code
- **Nivel de uso:** Alto. Asistente de implementación y verificación de punta a punta.
- **Qué se le pidió:** copiar productos-api (P8) y los 4 servicios de la Saga (P7) sin tocar los originales; levantar Jaeger 2.x y RabbitMQ propios en Docker; instrumentar los 5 servicios con OpenTelemetry (endpoint, token y `service.name` por entorno, health checks ignorados, sin caída si falta el colector); diagnosticar y corregir los errores de la guía (Jaeger v1, API `/api/services`, exportador de métricas, carga en ESM); comprobar si la propagación por RabbitMQ era automática antes de escribir código e implementar la propagación manual con spans PRODUCER/CONSUMER y ERROR en Pago; obtener por la API de Jaeger el trace único, la compensación y el cuello de botella temporal (y revertirlo); medir percentiles para el SLI/SLO sin redactarlos; escribir `verificar-trazas`, el CI, la imagen de Jaeger con proxy y token para Render, el Blueprint, el README y esta bitácora; desplegar y auditar la práctica.
- **Qué se modificó/verificó manualmente:**
  - Creé la instancia de CloudAMQP `practica-10` (Little Lemur) y el proyecto de Neon `practica-10`, ambos nuevos y sin reutilizar los de prácticas anteriores ni los de RentaFácil.
  - Generé yo el token OTLP en mi PowerShell y lo cargué, junto con las demás variables secretas (`RABBITMQ_URL`, `DATABASE_URL`, `OTLP_TOKEN` y `OTEL_EXPORTER_OTLP_HEADERS`), directamente en Render al conectar el Blueprint. Ningún secreto pasó por el chat ni por el repositorio.
  - Conecté el Blueprint `ajrm18-p10` en Render e hice los Manual Deploy de Jaeger y de los 5 servicios cuando hizo falta.
  - En la PAUSA 1 revisé yo mismo Jaeger antes de que se escribiera la propagación manual: vi 1 traza con 4 servicios, 8 spans y 434 ms, y comprobé que la propagación había sido automática.
  - Reporté los dos fallos de Jaeger en Render con sus logs: `caddy: Operation not permitted` (salida 126, por la capability de Caddy) y `malformed header matcher` (por el salto de línea del token pegado). También reporté las advertencias de la telemetría interna de Jaeger hacia `:4317`.
