// Semana 10: OpenTelemetry. Este archivo debe ser la PRIMERA importación de main.ts:
// la auto-instrumentación parchea http y pg cuando se cargan, así que el SDK tiene que
// arrancar antes que NestJS (error número 1 de la guía).
import { diag, DiagLogLevel } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { envDetector, resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import type { IncomingMessage } from 'node:http';
import { crearDiagLogger, esRutaIgnorada, limpiarCabecerasOtlp, nombrarSpanHttp } from './tracing-utils';

const SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? 'nestjs-productos-api';

// Endpoint configurable (en la nube apunta al Jaeger de Render). El token se pasa con
// OTEL_EXPORTER_OTLP_HEADERS="x-otlp-token=...", que el exportador lee solo.
const OTLP_URL =
  process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ?? 'http://localhost:4318/v1/traces';

// Cabeceras OTLP (token de Jaeger en la nube) limpias antes de que el exportador las lea.
for (const clave of ['OTEL_EXPORTER_OTLP_HEADERS', 'OTEL_EXPORTER_OTLP_TRACES_HEADERS'] as const) {
  const limpio = limpiarCabecerasOtlp(process.env[clave]);
  if (limpio === undefined) delete process.env[clave];
  else process.env[clave] = limpio;
}

// Solo trazas: NodeSDK activa por defecto también métricas y logs por OTLP, y Jaeger
// responde 404 a /v1/metrics (se vio en la primera prueba). Se pueden reactivar por entorno.
process.env.OTEL_METRICS_EXPORTER ??= 'none';
process.env.OTEL_LOGS_EXPORTER ??= 'none';

// Si Jaeger no responde: una línea con el motivo (máximo una por minuto) y la app sigue.
diag.setLogger(crearDiagLogger(SERVICE_NAME), DiagLogLevel.WARN);

const sdk = new NodeSDK({
  resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: SERVICE_NAME }),
  // Solo service.name y OTEL_RESOURCE_ATTRIBUTES: sin host.name, process.owner ni rutas
  // locales, porque la UI de Jaeger en la nube es pública.
  resourceDetectors: [envDetector],
  traceExporter: new OTLPTraceExporter({ url: OTLP_URL, timeoutMillis: 10_000 }),
  instrumentations: [
    getNodeAutoInstrumentations({
      // Ruido: fs genera un span por cada lectura de archivo; dns y net, uno por conexión.
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      // Express 5 enruta con el paquete "router": su instrumentación crea un span por cada
      // middleware de Nest (jsonParser, urlencodedParser, nosniff...). Es ruido: la ruta ya
      // queda en el nombre y en http.route del span HTTP (nombrarSpanHttp).
      '@opentelemetry/instrumentation-router': { enabled: false },
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (req: IncomingMessage) => esRutaIgnorada(req.url),
        applyCustomAttributesOnSpan: nombrarSpanHttp,
      },
      // Sin petición padre (arranque, migraciones, SELECT 1 del health ignorado) no se traza:
      // si no, cada consulta suelta aparece como una traza huérfana.
      '@opentelemetry/instrumentation-pg': { requireParentSpan: true },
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
