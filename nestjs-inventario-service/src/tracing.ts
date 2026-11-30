// Semana 10: OpenTelemetry para un servicio ESM ("type": "module").
// Debe ser la PRIMERA importación de main.ts (guía) y, además, en producción se carga con
// `node --import ./dist/tracing.js dist/main.js` (render.yaml y CI). Motivo (corrección a la
// guía): en ESM todas las importaciones estáticas de main.ts se resuelven y cargan ANTES de
// ejecutar cualquier módulo, así que un hook registrado desde aquí llegaría tarde para ellas.
// Con --import, este archivo corre antes de que se cargue main.js y el hook de
// @opentelemetry/instrumentation (import-in-the-middle) alcanza a todo el grafo ESM.
// Evidencia (docs/evidencia-esm.txt): solo con la primera línea, 0 trazas; con --import,
// spans de http y express.
import { diag, DiagLogLevel } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { envDetector, resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import type { IncomingMessage } from 'node:http';
import { register } from 'node:module';
import { OTEL_SERVICE_NAME } from './config.js';
import { crearDiagLogger, esRutaIgnorada, limpiarCabecerasOtlp, nombrarSpanHttp } from './tracing-utils.js';

// Hook de ESM: sin él, los módulos cargados con `import` no se instrumentan.
if (process.env.OTEL_ESM_HOOK !== 'off') {
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
}

const OTLP_URL =
  process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ?? 'http://localhost:4318/v1/traces';

// Cabeceras OTLP (token de Jaeger en la nube) limpias antes de que el exportador las lea.
for (const clave of ['OTEL_EXPORTER_OTLP_HEADERS', 'OTEL_EXPORTER_OTLP_TRACES_HEADERS'] as const) {
  const limpio = limpiarCabecerasOtlp(process.env[clave]);
  if (limpio === undefined) delete process.env[clave];
  else process.env[clave] = limpio;
}

// Solo trazas: Jaeger responde 404 a /v1/metrics (NodeSDK exporta métricas por defecto).
process.env.OTEL_METRICS_EXPORTER ??= 'none';
process.env.OTEL_LOGS_EXPORTER ??= 'none';

// Si Jaeger no responde: una línea con el motivo (máximo una por minuto) y el servicio sigue.
diag.setLogger(crearDiagLogger(OTEL_SERVICE_NAME), DiagLogLevel.WARN);

const sdk = new NodeSDK({
  resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: OTEL_SERVICE_NAME }),
  // Sin host.name, process.owner ni rutas locales: la UI de Jaeger en la nube es pública.
  resourceDetectors: [envDetector],
  traceExporter: new OTLPTraceExporter({ url: OTLP_URL, timeoutMillis: 10_000 }),
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      // Un span por middleware de Nest (jsonParser, urlencodedParser, nosniff...) es ruido:
      // la ruta ya queda en el span HTTP. Express 5 puede crearlos desde "express" o "router".
      '@opentelemetry/instrumentation-router': { enabled: false },
      '@opentelemetry/instrumentation-express': {
        ignoreLayers: [/^middleware - /, /^router - /],
      },
      // Paso 5: la propagación por RabbitMQ la hace tracing-rmq.ts (spans con el evento de la
      // Saga, correlation_id, pedido.id y ERROR en Pago). La automática de amqplib se apaga para
      // que no reescriba el traceparent ni publique messaging.url (usuario y host del broker).
      '@opentelemetry/instrumentation-amqplib': { enabled: false },
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (req: IncomingMessage) => esRutaIgnorada(req.url),
        applyCustomAttributesOnSpan: nombrarSpanHttp,
      },
    }),
  ],
});

sdk.start();

// Cierre ordenado: envía los spans pendientes antes de salir (Render manda SIGTERM).
process.once('SIGTERM', () => {
  sdk
    .shutdown()
    .catch(() => undefined)
    .finally(() => process.exit(0));
});
