import type { ClientProxy } from '@nestjs/microservices';
import { SERVICE_NAME } from './config.js';
import { publicarConTraza, type DatosEvento } from './tracing-rmq.js';

export interface EntradaLog {
  event_received?: string | null;
  event_emitted?: string | null;
  correlation_id: string;
  status: string;
  duration_ms?: number;
  [extra: string]: unknown;
}

/** Log estructurado en JSON (una línea por evento) con los campos de la guía. */
export function logEvento(entrada: EntradaLog): void {
  const {
    event_received = null,
    event_emitted = null,
    correlation_id,
    status,
    duration_ms = 0,
    ...extra
  } = entrada;
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      service: SERVICE_NAME,
      event_received,
      event_emitted,
      correlation_id,
      status,
      duration_ms,
      ...extra,
    }),
  );
}

/** Motivo legible de un error, también para AggregateError (message vacío). */
export function motivoError(error: unknown): string {
  if (error instanceof Error) {
    const detalle = error as Error & {
      code?: string;
      errors?: { code?: string }[];
    };
    return (
      error.message ||
      detalle.code ||
      detalle.errors?.map((e) => e.code).join(', ') ||
      error.name
    );
  }
  return String(error);
}

/**
 * emit() con manejo de error: un fallo del broker se registra y no tumba el proceso.
 * Semana 10: publica con un span PRODUCER y el traceparent en las cabeceras (tracing-rmq.ts).
 */
export function emitirEvento<D extends DatosEvento>(cliente: ClientProxy, patron: string, datos: D): void {
  publicarConTraza(cliente, patron, datos, (error: unknown) =>
    logEvento({
      event_emitted: patron,
      correlation_id: datos.correlationId,
      status: 'error',
      error: motivoError(error),
    }),
  );
}
