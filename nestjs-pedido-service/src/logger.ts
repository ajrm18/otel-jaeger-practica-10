import { SERVICE_NAME } from './config.js';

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
