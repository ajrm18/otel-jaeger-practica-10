# Auditoría · Práctica 10 · OpenTelemetry y Jaeger

## 1. Datos del proyecto

| Campo | Valor |
|---|---|
| Asignatura | Integración de Sistemas · PUCE · Semana 10 |
| Autor | Anthony Rosero (`ajrm18`) · trabajo individual |
| Repositorio | https://github.com/ajrm18/otel-jaeger-practica-10 (público, rama `main`) |
| Commit auditado | `b22ebae` (docs: despliegue en Render verificado…) |
| Proyectos | `nestjs-productos-api` (copia P8, CommonJS), `nestjs-pedido-service`, `nestjs-inventario-service`, `nestjs-pago-service`, `nestjs-notificaciones-service` (copias P7, ESM), `jaeger/` (Jaeger 2.23.0 + Caddy) |
| Nube | Render free (Oregon): 6 servicios `ajrm18-p10-*` desplegados con `d94caa3`; CloudAMQP `practica-10`; Neon `practica-10` |
| Fecha | 2026-11-30 |
| Auditor | Claude Code (Claude Opus 5.5), a pedido del autor |

## 2. Alcance y método

### 2.1 Alcance
Código y configuración de los 5 proyectos, `jaeger/`, `render.yaml`, `.github/workflows/ci.yml`, `scripts/`, README, BITACORA y `docs/`. Comportamiento en local, en un clon limpio, en el CI y en los 6 servicios públicos de Render.

### 2.2 Método
- **Clon limpio** del repositorio público en `%TEMP%\auditoria-p10` (fuera de `Downloads\1`, para que no influya ningún `node_modules` superior, R05). En cada proyecto: `npm ci`, `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e` y `npm audit --omit=dev`. La e2e de productos-api corrió contra una base nueva `productos_auditoria` en `pg-p10`.
- **`verificar-trazas` desde el clon limpio** con la Saga y productos-api arrancadas desde el clon (RabbitMQ `rabbitmq-p10`, Jaeger `jaeger-p10`), y **contra las URLs públicas** de Render.
- **Revisión de las trazas reales** en Jaeger, local y en la nube: atributos de los spans HTTP y de RabbitMQ.
- **Imagen de Jaeger para Render** probada en local con `docker run --cap-drop ALL --security-opt no-new-privileges -m 512m`, que reproduce las restricciones de Render.
- **Logs de Render** reportados por el autor (Jaeger).
- Durante la auditoría no se cambió nada: los hallazgos se corrigen en la sección 12.

### 2.3 Fuera de alcance
Los proyectos originales de las prácticas anteriores (solo lectura) y las auditorías anteriores en `au/` (solo lectura). Rendimiento con carga real: solo se midieron 30 pedidos por entorno.

### 2.4 Severidad
**Crítica:** rompe la entrega o expone secretos. **Alta:** impide desplegar o expone datos personales. **Media:** comportamiento incorrecto o verificación poco fiable. **Baja:** inconsistencias menores o documentación. **Informativa:** limitaciones conocidas o decisiones aceptadas.

## 3. Resumen por severidad

| Severidad | Cantidad | IDs |
|---|---|---|
| Crítica | 0 | — |
| Alta | 3 | P10-01, P10-02, P10-03 |
| Media | 2 | P10-04, P10-05 |
| Baja | 3 | P10-06, P10-07, P10-08 |
| Informativa | 7 | P10-09 … P10-15 |
| **Total** | **15** | P10-02 y P10-03 se corrigieron durante el despliegue, antes de esta auditoría |

**Después de las correcciones (sección 12):** quedan abiertos 0 Críticos, 0 Altos, 0 Medios y 0 Bajos, en el código y en la nube. Las 7 Informativas se mantienen como decisiones aceptadas.

### Resultados de los comandos (clon limpio, `b22ebae`)

| Proyecto | `npm ci` | lint | build | Unitarias | e2e | `npm audit --omit=dev` |
|---|---|---|---|---|---|---|
| nestjs-productos-api | OK | OK | OK | 33/33 | 13/13 (PostgreSQL real) | 0 vulnerabilidades |
| nestjs-pedido-service | OK | OK | OK | 22/22 | 10/10 | 0 |
| nestjs-inventario-service | OK | OK | OK | 21/21 | 2/2 | 0 |
| nestjs-pago-service | OK | OK | OK | 22/22 | 2/2 | 0 |
| nestjs-notificaciones-service | OK | OK | OK | 18/18 | 2/2 | 0 |

| Verificación | Resultado |
|---|---|
| `verificar-trazas` local (repo de trabajo) | PASS 5/5 |
| `verificar-trazas` desde el clon limpio | PASS 5/5 (trace único `e08c605f…`, compensación `f7834a17…`) |
| `verificar-trazas` en el CI (`b22ebae`, run 46357827466) | PASS 5/5 |
| `verificar-trazas` contra Render | PASS 5/5 (trace único `323fcd2a…`, compensación `187e09ed…`) |
| SLI local / nube (30 pedidos cada uno) | 30/30 trazas completas en ambos; p95 de la traza: 184.7 ms local, 21.1 ms nube |

## 4. CI/CD

### 4.1 CI (GitHub Actions, `.github/workflows/ci.yml`)

| Job | Qué hace | Estado en `b22ebae` |
|---|---|---|
| `nestjs-productos-api` (Node 24) | `npm ci`, lint, build, test, e2e con `postgres:16`, `npm audit`, compatibilidad de esquemas (P8) | success |
| 4 × servicios de la Saga (Node 22) | `npm ci`, lint, build, test, e2e, `npm audit` | success |
| `imagen de Jaeger para Render` | build; no arranca sin token; Caddy sin capabilities; arranque con token `" \r\n"`, `--cap-drop ALL`; 401/200/404 de las rutas | success |
| `verificar-trazas (E2E)` | RabbitMQ + Jaeger + Postgres reales, 5 servicios arrancados, `verificar-trazas` | success, PASS 5/5 |

Historial: `9349903` falló (productos-api con Node 22, ver la sección 12 del CI); `0e53728`, `d8e2997`, `d94caa3` y `b22ebae` en verde.

### 4.2 CD (Render, `render.yaml`)

| Servicio | Tipo | Health check | Estado | Observación |
|---|---|---|---|---|
| `ajrm18-p10-jaeger` | Docker | `/salud` | Live con `d94caa3` | 2 deploys fallidos antes (P10-02, P10-03); necesitó Manual Deploy (P10-11) |
| `ajrm18-p10-productos-api` | Node 24 | `/api/v1/health` | Live | Neon `practica-10` conectada |
| `ajrm18-p10-pedido` | Node 22 | `/health` | Live | CloudAMQP `practica-10` |
| `ajrm18-p10-inventario` / `-pago` / `-notificaciones` | Node 22 | `/health` | Live | CloudAMQP `practica-10` |

Los 6 servicios tienen `autoDeployTrigger: checksPass`, y los secretos (`OTLP_TOKEN`, `OTEL_EXPORTER_OTLP_HEADERS`, `RABBITMQ_URL`, `DATABASE_URL`) usan `sync: false`.

```mermaid
flowchart LR
  push[git push main] --> ci{CI: 7 jobs}
  ci -- verde --> render[Render: checksPass]
  ci -- rojo --> stop[sin despliegue]
  render --> j[ajrm18-p10-jaeger]
  render --> n[5 servicios Node]
  n -- "OTLP + x-otlp-token" --> j
```

## 5. Hallazgos

### Alta

#### P10-01 · La IP pública de quien llama queda publicada en el Jaeger público
- **Archivo y línea:** `nestjs-*/src/tracing.ts` (configuración de `@opentelemetry/instrumentation-http`) y `nestjs-*/src/tracing-utils.ts` (`nombrarSpanHttp`).
- **Tipo de verificación:** dinámica, en la nube (API v3 de Jaeger).
- **Evidencia:** en las trazas `323fcd2a…` (Pedido) y `b2a568e0…` (productos-api), el span `SERVER` tiene `client.address = 157.100.202.x`, la IP pública real del autor (en este informe se oculta el último octeto). Render pasa la IP original en `X-Forwarded-For` y la instrumentación HTTP la copia a `client.address`. La UI y `/api/v3` de Jaeger son públicas.
- **Causa:** la auto-instrumentación HTTP registra por defecto la dirección del cliente, y nadie revisó qué atributos se publican.
- **Impacto:** cualquiera que abra el enlace de Jaeger ve la IP de cada persona que usó la API o la Saga (el docente, el autor, terceros). Es un dato personal expuesto sin necesidad.
- **Recomendación:** en `applyCustomAttributesOnSpan`, sobrescribir `client.address` (y `http.client_ip` del semconv antiguo) con un valor redactado; agregar una prueba y reiniciar Jaeger para borrar las trazas que ya tienen la IP.
- **Estado:** **Corregido** en `0363129`. Verificado en local, en el CI y en la nube: tras el Manual Deploy de productos-api y el reinicio de Jaeger (2026-12-01), el chequeo 6 da PASS y ninguno de los spans SERVER guardados en Jaeger tiene la IP.

#### P10-02 · El deploy de Jaeger en Render fallaba: Caddy con `cap_net_bind_service`
- **Archivo y línea:** `jaeger/Dockerfile` (antes de `d8e2997`).
- **Tipo de verificación:** log de Render (reportado por el autor) + reproducción local con `--cap-drop ALL`.
- **Evidencia:** `/usr/local/bin/arrancar.sh: line 13: caddy: Operation not permitted` y `Exited with status 126`. `getcap /usr/bin/caddy` → `cap_net_bind_service=ep` en `caddy:2.10.2-alpine`.
- **Causa:** la imagen oficial le da al binario una *file capability* para abrir :80/:443 sin root. Render no la concede y `execve` se rechaza. La prueba local inicial (`docker run` con las capabilities por defecto de Docker) no lo detectó.
- **Impacto:** Jaeger no quedaba desplegado; sin colector en la nube.
- **Recomendación:** `setcap -r /usr/bin/caddy` en el build (no hace falta: escucha en `$PORT=10000`) y probar la imagen con `--cap-drop ALL` en el CI.
- **Estado:** corregido antes de la auditoría en `d8e2997`. Comprobado en la nube: Jaeger Live.

#### P10-03 · El deploy de Jaeger fallaba si el token pegado traía espacio o salto de línea
- **Archivo y línea:** `jaeger/arrancar.sh` y `jaeger/Caddyfile:18` (antes de `d94caa3`).
- **Tipo de verificación:** log de Render + reproducción local con `OTLP_TOKEN="<hex> \r\n"`.
- **Evidencia:** `Error: adapting config using caddyfile: parsing caddyfile tokens for 'handle': malformed header matcher: expected both field and value, at /etc/caddy/Caddyfile:18`. En local se reproduce con `" \r\n"` al final y con un espacio interno.
- **Causa:** Caddy sustituye `{$OTLP_TOKEN}` antes de tokenizar el Caddyfile, y el token se pegó desde `Set-Clipboard` (que agrega `\r\n`). La validación solo miraba el largo.
- **Impacto:** segundo deploy fallido de Jaeger.
- **Recomendación:** limpiar el espacio en blanco del token, validar sus caracteres, poner el valor entre comillas y añadir el caso al CI.
- **Estado:** corregido antes de la auditoría en `d94caa3`. En los servicios Node se agregó `limpiarCabecerasOtlp()` como defensa (ver P10-14).

### Media

#### P10-04 · La telemetría interna de Jaeger intenta exportar a `localhost:4317` y llena el log
- **Archivo y línea:** `jaeger/config.yaml` (bloque `jaeger_query` y comentario de `service.telemetry.traces`).
- **Tipo de verificación:** log de Render (reportado por el autor) + reproducción local.
- **Evidencia:** en Render, `grpc: addrConn.createTransport failed to connect to 127.0.0.1:4317 / [::1]:4317: connection refused` y `OpenTelemetry internal telemetry error ... traces export: exporter export timeout`. En local: 0 avisos al arrancar y 17 avisos tras 6 consultas a `/api/v3` y 45 s. `OTEL_TRACES_EXPORTER=none` no los elimina (15 avisos). `jaeger_query.enable_tracing: false` los deja en 0, sin errores.
- **Causa:** el servicio de consulta de Jaeger traza sus propias peticiones con un exportador OTLP gRPC por defecto. `service.telemetry.traces.level: none` solo apaga la telemetría del colector, y el comentario del archivo afirma lo contrario.
- **Impacto:** el log de Render se vuelve inútil para diagnosticar (R20); conexiones y reintentos inútiles dentro de un contenedor de 512 MB.
- **Recomendación:** `enable_tracing: false` en `jaeger_query`, corregir el comentario y comprobar en el CI que el log no contenga `4317` después de consultar la API.
- **Estado:** **Corregido** en `d073056`. Local: de 17 a 0 avisos con las mismas consultas; el CI lo comprueba (`avisos: 0`). Jaeger se redesplegó solo en Render con este commit.

#### P10-05 · `verificar-trazas` puede aprobar el chequeo 1 con trazas viejas (falso positivo, R22)
- **Archivo y línea:** `scripts/verificar-trazas.mjs`, bloque `// 1. productos-api`.
- **Tipo de verificación:** estática.
- **Evidencia:** el chequeo acepta cualquier traza `GET /api/v1/productos` de los últimos 60 minutos. Sin `--productos` no genera tráfico ni espera. En la nube o en local, si productos-api se cae después de una corrida, la siguiente corrida sigue dando PASS durante una hora.
- **Causa:** el chequeo valida "hay trazas", no "hay trazas de esta corrida". Los chequeos 2 a 4 no tienen el problema porque buscan por el `correlation_id` del pedido recién creado.
- **Impacto:** un servicio sin trazar o caído puede pasar la verificación. Es justo lo que R22 pretendía evitar.
- **Recomendación:** generar siempre tráfico (URL por defecto `http://localhost:3001`) y aceptar solo trazas cuyo span empiece después del inicio de la corrida.
- **Estado:** **Corregido** en `a570fd7`. Local PASS 6/6; con productos-api detenida y trazas suyas de hace 1 minuto en Jaeger, el chequeo 1 ahora da FAIL (antes PASS).

### Baja

#### P10-06 · `/estado-servicios` no despierta a Jaeger, aunque la documentación dice que sí
- **Archivo y línea:** `nestjs-pedido-service/src/estado.controller.ts:7-12`; `docs/prevencion-auditorias-anteriores.md` R24.
- **Tipo de verificación:** estática + nube (`{"pedido":"ok","inventario":"ok","pago":"ok","notificaciones":"ok","orquestador":"no configurado"}`, sin Jaeger).
- **Causa:** la lista `DESTINOS` es la de la P7; no se agregó Jaeger.
- **Impacto:** antes de la demo hay que despertar Jaeger a mano. Si no, las primeras trazas se pierden mientras arranca (ver P10-12).
- **Recomendación:** agregar `jaeger: 'JAEGER_HEALTH_URL'` (en `render.yaml`, `https://ajrm18-p10-jaeger.onrender.com/salud`) y una prueba.
- **Estado:** **Corregido** en `776b4c8`. En la nube, `/estado-servicios` responde `"jaeger":"ok"`; +2 pruebas.

#### P10-07 · `docs/prevencion-auditorias-anteriores.md` quedó desactualizado
- **Tipo de verificación:** estática, comparando el documento con el código.
- **Evidencia:**
  - R03, R22 y R25 hablan de `verificar-trazas.js`, pero el archivo es `verificar-trazas.mjs`.
  - R10 dice que el health check de Jaeger es `/`, pero es `/salud`.
  - R14 dice Node 22 en todo, pero productos-api usa Node 24.
  - R22 menciona la etiqueta `otel.status_code=ERROR`, pero se usa el `status.code` de OTLP.
  - R24 afirma que `/estado-servicios` despierta a Jaeger (P10-06).
  - R25 dice que se documenta `curl.exe --ssl-no-revoke`, pero el README no lo menciona.
  - R28 menciona `QUEUE_PREFIX`, que no existe; se usó una instancia propia.
  - R19 habla de secciones en blanco que ya están redactadas.
- **Impacto:** el documento que justifica la prevención de fallos recurrentes no coincide con la entrega (R19).
- **Recomendación:** actualizarlo.
- **Estado:** **Corregido** en `8c04cf2`.

#### P10-08 · Imágenes del CI sin versión fija
- **Archivo y línea:** `.github/workflows/ci.yml` (`postgres:16` ×2, `rabbitmq:3-management`).
- **Evidencia:** las etiquetas flotantes cambian sin aviso. En local se usaron PostgreSQL 16.15 y RabbitMQ 3.13.7. Jaeger (`2.23.0`) y Caddy (`2.10.2-alpine`) sí tienen versión fija.
- **Impacto:** el CI puede romperse o cambiar de comportamiento sin cambios en el repositorio.
- **Recomendación:** `postgres:16.15` y `rabbitmq:3.13.7-management`.
- **Estado:** **Corregido** en `d073056` (`postgres:16.15`, `rabbitmq:3.13.7-management`).

### Informativa

| ID | Hallazgo | Decisión |
|---|---|---|
| P10-09 | La UI y la API de consulta de Jaeger son públicas y sin autenticación; las trazas muestran rutas, `correlation_id` y `pedido.id`. | Aceptado: la práctica pide un enlace público para el docente. OTLP sí está protegido con token, y `/api/ai/mcp/` y `/v1/metrics` están bloqueados. Con P10-01 corregido no quedan datos personales. |
| P10-10 | El almacenamiento de Jaeger es en memoria: al dormirse o redesplegarse se pierden las trazas y los traceIDs de la nube dejan de existir. | Aceptado y documentado (README "Antes de la demo", BITACORA §4). `max_traces: 10000` con `GOMEMLIMIT=380MiB`; en reposo, 24 MB. |
| P10-11 | Render no redesplegó solo a `ajrm18-p10-jaeger` después de que el CI pasara: un servicio cuyo primer deploy falló necesitó Manual Deploy. | Documentado; no depende del repositorio. |
| P10-12 | Al despertar todo a la vez, las primeras trazas pueden perderse: el exportador espera 10 s y Jaeger tarda hasta 1 min en arrancar. | Aceptado; se mitiga con P10-06 y con el orden de "Antes de la demo". |
| P10-13 | Las duraciones de la nube combinan relojes de hosts distintos de Render; con trazas de ~13 ms, un desfase de pocos ms pesa. | Documentado en `docs/mediciones-sli.md`; el orden se valida por padre-hijo. |
| P10-14 | `limpiarCabecerasOtlp()` es defensiva: el SDK ya recorta los extremos de cada valor (con `" \r\n"` la exportación funcionaba igual). | Se mantiene: cubre los espacios internos y lo pidió el autor. |
| P10-15 | En esta PC, `curl` de Git Bash y `curl.exe` fallan contra HTTPS (código 000, Kaspersky, R25). | Las verificaciones usan `fetch` de Node; no afecta a la entrega. |

## 6. Qué se comprobó sin problemas

- **Trace único:** la propagación del contexto W3C por RabbitMQ produce una sola traza Pedido → Inventario → Pago → Notificaciones, con spans PRODUCER y CONSUMER y padre-hijo correcto, en local, en el CI y en la nube.
- **Compensación:** Pago queda en `ERROR` con el evento `exception`, seguido de `pago_fallido` → `inventario_liberado` → pedido `Cancelado`. Ocurrió tanto de forma natural (`PAGO_TASA_FALLO=0.4`) como forzada.
- **Cuello de botella (Paso 8):** el delay nunca entró a un commit (`git log -S "setTimeout(resolve, 800)"` vacío) y no está en `src/` ni en `dist/`.
- **Sin colector:** con Jaeger caído los servicios siguen respondiendo y registran una línea por minuto. Un token incorrecto produce una línea `Unauthorized` y la API sigue respondiendo 200.
- **Secretos:** ninguno en el historial (`git log -p --all`: sin `amqps://` con credenciales, sin hosts de Neon, sin el token de prueba, sin correo personal); los 4 secretos de Render usan `sync: false`.
- **Proxy de Jaeger en la nube:** 401 sin token o con token incorrecto, 404 en `/v1/metrics` y `/api/ai/mcp/`, sin cabecera `Server`; Caddy y Jaeger corren como el usuario `jaeger`.
- **Health checks:** no generan trazas, y `pg` no produce spans huérfanos.
- **Aislamiento:** las prácticas anteriores y sus contenedores no se tocaron. Se usaron contenedores propios (`jaeger-p10`, `rabbitmq-p10`, `pg-p10`) y la infraestructura de nube es propia.

```mermaid
sequenceDiagram
  participant C as Cliente
  participant P as Pedido
  participant Q as RabbitMQ
  participant I as Inventario
  participant G as Pago
  participant J as Jaeger
  C->>P: POST /pedidos (span SERVER, raíz)
  P->>Q: publicar pedido_creado (PRODUCER, traceparent)
  Q->>I: procesar pedido_creado (CONSUMER, hijo)
  I->>Q: publicar inventario_reservado
  Q->>G: procesar inventario_reservado (ERROR si falla)
  G->>Q: publicar pago_fallido
  Q->>I: procesar pago_fallido → publicar inventario_liberado
  Q->>P: procesar inventario_liberado (Cancelado)
  P-->>J: OTLP + x-otlp-token (los 4 servicios igual)
```

## 7. Checklist de salida de la guía

| Ítem | Estado |
|---|---|
| Jaeger corriendo y accesible | ✔ local y nube |
| productos-api instrumentada, trazas visibles | ✔ |
| 4 servicios de la Saga instrumentados (ESM corregido) | ✔ |
| Traza única a través de RabbitMQ | ✔ (automática primero, manual después) |
| Compensación visible con ERROR | ✔ |
| Cuello de botella detectado y revertido | ✔ |
| SLI/SLO con datos reales | ✔ local y nube; redactado en BITACORA §5 |
| Reflexión | ✔ BITACORA §6 |
| Declaración de IA completa | ✔ BITACORA §7 |
| Repositorio público, CI, despliegue con enlaces | ✔ |

## 8. Pruebas a repetir tras las correcciones

1. lint, build, unitarias y e2e de los 5 proyectos.
2. CI completo en verde.
3. Imagen de Jaeger en local: sin avisos de `4317` tras consultar la API.
4. `verificar-trazas` en local y en la nube; en la nube, comprobar que `client.address` ya no tiene la IP.
5. `/estado-servicios` incluye Jaeger.

## 9. Fallos recurrentes

| # | Fallo | Estado en la P10 | Comentario |
|---|---|---|---|
| R01 | `bootstrap()` sin `.catch` | prevenido | `.catch` en los 5 `main.ts`; lint con `--deny-warnings` |
| R02 | Sin pruebas reales | prevenido | +`tracing-rmq.spec` y `tracing-utils.spec` en cada proyecto |
| R03 | CI sin lint ni pruebas | prevenido | 7 jobs |
| R04 | Render despliega aunque el CI falle | prevenido | `checksPass` en los 6 |
| R05 | Dependencias ocultas | prevenido | Clon limpio en `%TEMP%` y CI en Ubuntu |
| R06 | 500 por entradas inválidas | prevenido | Validación de la P7 y la P8 intacta |
| R07 | Errores con detalles internos | prevenido | `exception.message` sin pila |
| R08 | Sin timeout | prevenido | Exportador con 10 s; `AbortSignal.timeout` |
| R09 | Un backend caído tumba el servicio | prevenido | Probado con Jaeger caído y con token incorrecto |
| R10 | Sin health check | prevenido | 6 `healthCheckPath` (doc desactualizada: P10-07) |
| R11 | `X-Powered-By` y cabeceras de seguridad | prevenido | Caddy quita `Server` |
| R12 | "Hello World!" | no aplica | — |
| R13 | Puerto ocupado | prevenido | Puertos propios |
| R14 | Versiones de Node desalineadas | prevenido | 22 en la Saga y 24 en la API, alineado entre `engines`, CI y Render (doc: P10-07) |
| R15 | Acciones deprecadas | prevenido | `@v5`, `ubuntu-24.04` |
| R16 | Vulnerabilidades por dependencias | prevenido | `override` de rimraf; 0 vulnerabilidades |
| R17 | Secretos o URLs fijas | prevenido | `sync: false`; historial limpio |
| R18 | Configuración insegura en producción | **persiste** | P10-01 (IP publicada) |
| R19 | Documentación desactualizada | **persiste** | P10-07 |
| R20 | Logs ruidosos | **persiste** | P10-04 (Jaeger); los servicios Node están bien |
| R21 | Accesibilidad | no aplica | UI oficial de Jaeger |
| R22 | Script de verificación con falso positivo | **persiste** | P10-05 (chequeo 1) |
| R23 | Procesos huérfanos / base compartida | prevenido | Procesos detenidos por PID tras cada prueba; `pg-p10` propio |
| R24 | Servicios dormidos | **persiste** | P10-06 (Jaeger no se despierta) |
| R25 | `curl` sin TLS en esta PC | prevenido | `fetch` de Node (P10-15) |
| R26 | Datos que no existen en la nube | prevenido | Neon cargada con los 3 productos |
| R27 | Log de éxito antes del envío | prevenido | PRODUCER se cierra en `complete` |
| R28 | Colas no durables | no aplica | Se mantiene la Saga de la P7; instancia propia |
| R29 | Dependencia de un despliegue ajeno | prevenido | Infraestructura propia |
| R30 | Pruebas solo con broker simulado | prevenido | E2E con RabbitMQ y Jaeger reales en el CI |

Nuevo patrón para las próximas prácticas: **R31, imagen Docker probada solo con los privilegios por defecto de Docker** (P10-02, P10-03). Hay que probar con `--cap-drop ALL` y con variables pegadas tal como llegan desde el portapapeles.

## 10. Cumplimiento paso a paso

| Paso | Estado | Evidencia |
|---|---|---|
| 0–3 | Cumple | `docs/evidencia-local.txt` |
| 4 (ESM) | Cumple, con corrección documentada | `docs/evidencia-esm.txt` |
| 5 (propagación) | Cumple; PAUSA 1 registrada | `docs/evidencia-propagacion-*.txt`, BITACORA §2–3 |
| 6 | Cumple | `21e4811f…` |
| 7 | Cumple (fallo natural) | `351065be…` |
| 8 | Cumple; revertido | `c2dc9a77…`, `docs/evidencia-cuello-botella.txt` |
| 9 | Cumple | `docs/mediciones-sli.md`, `verificar-trazas` PASS 5/5 en 4 entornos |

## 11. Conclusiones

La práctica cumple todos los pasos, y la traza distribuida funciona igual en local, en el CI y en la nube. Los problemas graves aparecieron al desplegar la imagen propia de Jaeger (P10-02 y P10-03, ya corregidos) y en un aspecto que la guía no menciona: **qué datos publica un Jaeger accesible a todos** (P10-01). Los demás hallazgos son de calidad de la verificación (P10-05), de ruido en los logs (P10-04) y de documentación.

## 12. Correcciones aplicadas tras la auditoría

Por indicación del autor, se corrigieron todos los hallazgos de Crítica a Baja sin esperar confirmación. Los hallazgos originales de la sección 5 no se borraron; cada uno tiene ahora su línea **Estado**.

| ID | Severidad | Estado | Commit | Verificación |
|---|---|---|---|---|
| P10-01 | Alta | Corregido | `0363129` | Prueba unitaria y chequeo 6 PASS en local, en el CI y en la nube (tras el Manual Deploy de productos-api y Jaeger) |
| P10-02 | Alta | Corregido antes de la auditoría | `d8e2997` | Jaeger Live en Render; el CI arranca la imagen con `--cap-drop ALL` |
| P10-03 | Alta | Corregido antes de la auditoría | `d94caa3` | Jaeger Live con el token pegado; el CI usa un token terminado en `" \r\n"` |
| P10-04 | Media | Corregido | `d073056` | 0 avisos en local y en el CI |
| P10-05 | Media | Corregido | `a570fd7` | PASS 6/6 y prueba negativa FAIL 5/6 |
| P10-06 | Baja | Corregido | `776b4c8` | `"jaeger":"ok"` en la nube |
| P10-07 | Baja | Corregido | `8c04cf2` | Revisión del documento contra el código |
| P10-08 | Baja | Corregido | `d073056` | CI verde con las versiones fijas |

### Informativas que no se corrigen

- **P10-09 (Jaeger público sin autenticación):** la práctica exige un enlace público para el docente. Poner autenticación básica obligaría a repartir credenciales. Con P10-01 corregido, las trazas ya no contienen datos personales, y OTLP sigue protegido con token.
- **P10-10 (almacenamiento en memoria):** el plan free de Render no tiene disco persistente y la guía no pide persistencia. Está documentado.
- **P10-11 (Render no redespliega solo un servicio cuyo primer deploy falló):** es comportamiento de la plataforma y no se arregla desde el repositorio. En esta auditoría se repitió con productos-api, que no se redesplegó sola tras `8c04cf2`, mientras que Pedido, los workers y Jaeger sí.
- **P10-12 (trazas perdidas al despertar):** se mitiga con P10-06. Subir el timeout del exportador retendría memoria en cada servicio sin garantizar nada. Además, mientras los workers despiertan, `/estado-servicios` recibe 502 de Render durante casi un minuto: hay que repetirlo hasta ver todo `ok`.
- **P10-13 (relojes de distintos hosts):** no depende del código; el orden se valida por padre-hijo.
- **P10-14 (limpieza defensiva de cabeceras):** se mantiene a pedido del autor.
- **P10-15 (curl en esta PC):** es del entorno local; los scripts usan `fetch`.

### Pruebas repetidas tras las correcciones (`8c04cf2`)

| Prueba | Resultado |
|---|---|
| lint + build de los 5 proyectos | OK |
| Unitarias | productos-api 35, Pedido 26, Inventario 23, Pago 24, Notificaciones 20: todas pasan |
| e2e | 13 + 10 + 2 + 2 + 2: todas pasan |
| Imagen de Jaeger (`--cap-drop ALL`, token con CRLF) | salud 200; 0 avisos de `4317`; 0 warn/error |
| CI run 46362075483 | 7/7 jobs en verde; `verificar-trazas` PASS 6/6; `avisos: 0` |
| `verificar-trazas` local | PASS 6/6 (trace único `8cc0029d…`, compensación `8e1aefeb…`) |
| `verificar-trazas` nube (antes del Manual Deploy) | FAIL 5/6: el chequeo 6 falla solo por productos-api, que seguía con el código anterior. Trace único `ebaab436…`, compensación `beb1e484…` |
| `verificar-trazas` nube (después del Manual Deploy, 2026-12-01) | **PASS 6/6**. Trace único `bf6189195b68a95fd0579068781953e6`, compensación `51e5848616f0394889ce6f9d717c63dc`; 0 spans SERVER con la IP |

**Cierre (2026-12-01):** el autor hizo el Manual Deploy de `ajrm18-p10-productos-api` y de `ajrm18-p10-jaeger`, y comprobó que los demás servicios estuvieran en `8c04cf2` o posterior. Tras despertar todo con `/estado-servicios`, `verificar-trazas` contra la nube dio **PASS 6/6**.
