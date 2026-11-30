// Semana 10: funciones puras de tracing.ts (sin efectos al importarlas, para poder probarlas).
import type { DiagLogger, Span } from '@opentelemetry/api';
import type { ClientRequest, IncomingMessage } from 'node:http';

// Peticiones que no se trazan: health checks de Render (cada pocos segundos) = ruido.
const RUTAS_IGNORADAS = new Set(['/health', '/api/v1/health']);

// Atributos con la IP del cliente (semconv estable y el antiguo, por si se activa OTEL_SEMCONV_STABILITY_OPT_IN).
export const ATRIBUTOS_IP_CLIENTE = ['client.address', 'http.client_ip'] as const;
export const IP_REDACTADA = 'redactada';

/**
 * OTEL_EXPORTER_OTLP_HEADERS ("clave=valor,clave=valor") sin espacios ni saltos de línea.
 * El token se pega a mano en Render y Set-Clipboard de PowerShell agrega "\r\n": con eso
 * la cabecera no coincide (401) o Node la rechaza por carácter inválido. Vacío -> undefined.
 */
export function limpiarCabecerasOtlp(valor: string | undefined): string | undefined {
  if (valor === undefined) return undefined;
  const limpio = valor.replace(/\s+/g, '');
  return limpio === '' ? undefined : limpio;
}

export function esRutaIgnorada(url: string | undefined): boolean {
  return RUTAS_IGNORADAS.has((url ?? '').split('?')[0]);
}

/** Primera línea del error, sin pila ni rutas locales (R07, R20). */
export function resumirError(valor: unknown): string {
  if (typeof valor === 'string') {
    // El manejador global de OTel entrega el error ya serializado como JSON.
    if (valor.startsWith('{')) {
      try {
        return resumirError(JSON.parse(valor));
      } catch {
        // no era JSON: se usa la primera línea
      }
    }
    return valor.split('\n')[0];
  }
  const e = valor as { message?: unknown; code?: unknown; errors?: unknown; stack?: unknown } | null;
  if (typeof e?.message === 'string' && e.message) return e.message.split('\n')[0];
  if (typeof e?.code === 'string') {
    return typeof e.errors === 'string' ? `${e.code}: ${e.errors}` : e.code;
  }
  if (typeof e?.stack === 'string') return e.stack.split('\n')[0];
  return JSON.stringify(valor) ?? String(valor);
}

/**
 * Logger de diagnóstico de OTel: si Jaeger no responde, el exportador solo registra
 * una línea con el motivo (como mucho una cada `intervaloMs`) y la app sigue funcionando.
 */
export function crearDiagLogger(
  servicio: string,
  escribir: (linea: string) => void = (linea) => console.error(linea),
  intervaloMs = 60_000,
): DiagLogger {
  let ultimo = Number.NEGATIVE_INFINITY;
  const registrar =
    (nivel: string) =>
    (mensaje: string, ...args: unknown[]) => {
      const ahora = Date.now();
      if (ahora - ultimo < intervaloMs) return;
      ultimo = ahora;
      const detalle = [mensaje, ...args].map(resumirError).filter(Boolean).join(' ');
      escribir(
        JSON.stringify({
          timestamp: new Date(ahora).toISOString(),
          service: servicio,
          componente: 'opentelemetry',
          status: 'error',
          nivel,
          error: detalle.slice(0, 300),
        }),
      );
    };
  const nada = () => undefined;
  return { error: registrar('error'), warn: registrar('warn'), info: nada, debug: nada, verbose: nada };
}

/** Nombre del span HTTP con la ruta de Express ("GET /api/v1/productos/:id" en vez de "GET"). */
export function nombrarSpanHttp(span: Span, req: ClientRequest | IncomingMessage): void {
  // Auditoría P10-01: en Render, client.address es la IP pública de quien llama (X-Forwarded-For)
  // y la UI de Jaeger es pública. Se sobrescribe antes de cerrar el span (también en 404).
  if ('httpVersion' in req) {
    for (const atributo of ATRIBUTOS_IP_CLIENTE) span.setAttribute(atributo, IP_REDACTADA);
  }
  const ruta = (req as IncomingMessage & { route?: { path?: unknown } }).route?.path;
  if ('method' in req && typeof req.method === 'string' && typeof ruta === 'string') {
    span.setAttribute('http.route', ruta);
    span.updateName(`${req.method} ${ruta}`);
  }
}
