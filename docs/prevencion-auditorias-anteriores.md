# Prevención de fallos de auditorías anteriores (Prácticas 1 a 9)

Fuente: `C:\Users\HP\Downloads\1\au\Auditoria_Practica1.md` a `Auditoria_Practica9.md` y `saga-pedidos-practica-7/docs/prevencion-auditorias-anteriores.md` (solo lectura).
Criterio: hallazgos que aparecen en dos o más auditorías, o con severidad Media o mayor. R01 a R21 son la lista consolidada de las Prácticas 7 a 9; R22 a R30 se agregan a partir de los hallazgos de las Prácticas 7, 8 y 9.

| # | Fallo | Auditorías donde apareció | Cómo se previene en la Práctica 10 |
|---|---|---|---|
| R01 | `npm run lint` falla (promesa sin manejar de `bootstrap()`) | P1-04, P2, P3-03, P4-09 | `bootstrap().catch(...)` + `process.exit(1)` en los 5 `main.ts`; `sdk.start()` y `sdk.shutdown()` también con `.catch`; `npm run lint` (`--deny-warnings`) en el CI |
| R02 | Sin pruebas, pruebas de plantilla o `--passWithNoTests` | P1-08, P2-06, P3-03, P4-02, P5-05 | Se conservan las pruebas reales de la P7 y la P8, adaptadas al parámetro `RmqContext`; pruebas nuevas de `tracing-rmq.ts` (inject/extract de `traceparent`, span CONSUMER, ERROR en Pago); sin `--passWithNoTests` |
| R03 | CI inexistente o sin lint ni pruebas | P3-03, P4-03, P5-05 | `.github/workflows/ci.yml`: matriz de 5 proyectos (`npm ci`, lint, build, test, e2e) + job E2E con RabbitMQ y Jaeger reales que ejecuta `scripts/verificar-trazas.js` |
| R04 | Render despliega aunque el CI falle; `main` sin protección | P3-07, P5-05, P6-04, P7-10, P8-07, P9-13 | `autoDeployTrigger: checksPass` en los 6 servicios de `render.yaml`; protección de rama recomendada (opcional en trabajo individual) |
| R05 | Dependencias ocultas por el `node_modules` de `Downloads\1` | P2-09, P8-17 | `npm ci` en un clon limpio en `%TEMP%` (fuera de `Downloads\1`) y en `ubuntu-24.04`; cada proyecto declara los paquetes `@opentelemetry/*` que importa |
| R06 | Entradas inválidas que provocan 500 | P1-01, P2-01..03, P3-01/02, P4-04/05, P5-07 | Se mantienen `CrearPedidoDto` + `ValidationPipe` (Saga) y el pipe JSON Schema + filtro de base (productos-api); la instrumentación no cambia la validación |
| R07 | Errores que filtran detalles internos (pila, rutas) | P5-01, P3-17, P6-01, P8-04 | Filtros de Nest sin pila; en los spans se guarda `exception.message` del motivo del pago, no datos sensibles |
| R08 | Sin timeout hacia una dependencia | P5-02 | Exportador OTLP con `timeoutMillis` (10 s) y `BatchSpanProcessor`: un Jaeger lento no bloquea las peticiones; `/estado-servicios` mantiene `AbortSignal.timeout` |
| R09 | Un fallo del backend tumba el servicio | P3-06, P4-01 | **Jaeger caído no tumba la app**: el exportador solo registra el error (se prueba con el collector apagado); RabbitMQ sigue con reconexión automática |
| R10 | Sin endpoint de salud ni `healthCheckPath` | P3-06, P4-11, P5-08 | `healthCheckPath` en los 6 servicios (`/api/v1/health`, `/health`, `/` de Jaeger vía Caddy) |
| R11 | `X-Powered-By` y sin cabeceras de seguridad | P3-15, P4-14, P5-10 | Se conservan `disable('x-powered-by')` y `nosniff`; en el proxy de Jaeger, Caddy quita la cabecera `Server` y añade `nosniff` |
| R12 | Endpoint de plantilla "Hello World!" | P1-06, P5-10 | Ningún proyecto lo tiene (se eliminó en P7/P8 y se comprueba con `git ls-files`) |
| R13 | Puerto ocupado: rechazo sin manejar o pila completa | P4-09, P5-15 | `bootstrap().catch` con una línea; puertos propios documentados (Jaeger 16686/4318, RabbitMQ 5673/15673, Postgres 5434) |
| R14 | Versiones de Node desalineadas, sin `engines`, `npm install` en el build | P3-08, P5-09, P8-06 | `engines: node >=22`, `NODE_VERSION=22` en Render, Node 22 en el CI; `npm ci` en todos los `buildCommand` |
| R15 | Acciones de GitHub deprecadas / `ubuntu-latest` | P3-16, P4-13 | `ubuntu-24.04`, `actions/checkout@v5`, `actions/setup-node@v5` |
| R16 | Vulnerabilidades por dependencias sin uso | P4-18, P5-14, P6-03, P8-11, P9-14 | Solo los paquetes de OTel que pide la guía (+ `@opentelemetry/api`, `@opentelemetry/instrumentation` para el hook ESM y `semantic-conventions`); `npm audit --omit=dev --audit-level=high` en el CI |
| R17 | Secretos o URLs fijas | P5-06, P9-03 (y P1-10…P9-18 como control) | `RABBITMQ_URL`, `DATABASE_URL`, `OTLP_TOKEN` y el endpoint OTLP solo por variable de entorno (`sync: false`); `git log -p --all` revisado antes de cada push |
| R18 | Configuración insegura en producción | P3-04, P5-04, P8-09, P9-05/10 | OTLP de Jaeger protegido con token (Caddy responde 401 sin cabecera); Jaeger sin la API de administración expuesta; `synchronize: !produccion` se mantiene |
| R19 | Documentación desactualizada o con marcadores | P1-07, P3-09, P4-06, P5-11 | README con links reales, correcciones a la guía y resultados de la verificación; solo quedan en blanco, a propósito, el SLI/SLO, la reflexión y el campo manual de la declaración de IA |
| R20 | Logs de error ruidosos o sin motivo | P3-17, P5-08, P6-02, P7-09, P8-08 | Errores del exportador OTLP en una línea con motivo (`diag` en nivel `ERROR` y logger propio), no la pila por cada lote |
| R21 | Accesibilidad / favicon | P1-03, P4-08, P4-14 | No aplica: la única interfaz web es la UI oficial de Jaeger |
| R22 | Script de verificación que da falso positivo (solo mira el código HTTP) | P9-02 | `verificar-trazas.js` comprueba el contenido real de las trazas (`serviceName` de cada span, padres, `startTime`, etiqueta `otel.status_code=ERROR`), no solo que la API de Jaeger responda 200 |
| R23 | Procesos `node` huérfanos y datos de prueba en una base compartida | P9 sección 2.2, P9-20 | Base propia `pg-p10` (5434) para la copia de productos-api; nunca se usa `pg-productos`; `netstat` antes de levantar servicios |
| R24 | Servicios de Render dormidos que no despiertan con mensajes | P7-08, P8-10, P9-08 | Sección "Antes de la demo" en el README y `/estado-servicios` de Pedido, que despierta a los workers y a Jaeger |
| R25 | `curl` de Git Bash / `curl.exe` sin TLS en este equipo (Kaspersky) | P6, P7, P8, P9-20 | `verificar-trazas.js` usa `fetch` de Node; en PowerShell se documenta `curl.exe --ssl-no-revoke` |
| R26 | Datos que no existen en la nube (id 1 en Neon) | P9-12 | La base nueva de Neon se carga con los mismos productos que la local; los links públicos usan ids comprobados |
| R27 | Log `success` antes de confirmar el envío | P7-05 | El span PRODUCER se cierra cuando termina el `emit` (o con ERROR si falla), no antes |
| R28 | Pérdida de mensajes por colas no durables | P7-01 | Se mantiene `durable: false` de la guía de la P7 (no se cambia la Saga); en la nube se usa una instancia de CloudAMQP propia o un `QUEUE_PREFIX` para no mezclar colas con la P7 |
| R29 | Dependencia encadenada a un despliegue ajeno | P5-16, P9-03 | La P10 tiene su propio Jaeger, su propio RabbitMQ y su propia base; no llama a servicios de otras prácticas |
| R30 | Cobertura sin umbral / pruebas solo con broker simulado | P7-15, P8-12, P9-14 | Además de las unitarias, el job E2E del CI usa RabbitMQ y Jaeger reales y valida la traza distribuida de punta a punta |
