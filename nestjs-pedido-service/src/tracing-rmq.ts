// Semana 10, Paso 5: propagación manual del contexto W3C (traceparent) por RabbitMQ.
// Mismo archivo en los 4 servicios de la Saga.
//  - Al publicar: span PRODUCER "publicar <patron>" + propagation.inject() en las cabeceras AMQP.
//  - Al consumir: propagation.extract() de las cabeceras + span CONSUMER "procesar <patron>"
//    y el handler se ejecuta dentro de context.with(), así lo que publique queda como hijo.
// La instrumentación automática de amqplib se desactiva en tracing.ts para que no reescriba
// el traceparent ni publique messaging.url (ver docs/evidencia-propagacion-antes.txt).
import {
  context,
  propagation,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Span,
} from '@opentelemetry/api';
import { RmqRecordBuilder, type ClientProxy, type RmqContext } from '@nestjs/microservices';

const tracer = trace.getTracer('saga-pedidos-rmq');

/** Cola a la que va cada evento de la Saga (los nombres de cola son los de src/config.ts). */
export const COLA_DESTINO: Record<string, string> = {
  pedido_creado: 'inventario_queue',
  inventario_reservado: 'pago_queue',
  pago_procesado: 'notificaciones_queue',
  pago_fallido: 'inventario_queue',
  inventario_liberado: 'pedido_queue',
};

export interface DatosEvento {
  correlationId: string;
  pedidoId?: number;
}

function atributos(patron: string, cola: string, datos: DatosEvento, operacion: string): Attributes {
  return {
    'messaging.system': 'rabbitmq',
    'messaging.destination.name': cola,
    'messaging.operation.type': operacion,
    'messaging.message.conversation_id': datos.correlationId,
    'saga.evento': patron,
    correlation_id: datos.correlationId,
    ...(typeof datos.pedidoId === 'number' ? { 'pedido.id': datos.pedidoId } : {}),
  };
}

/** Marca un span como fallido con el motivo (sin pila: solo el mensaje). */
export function marcarError(span: Span, motivo: unknown): void {
  const mensaje = motivo instanceof Error ? motivo.message : String(motivo);
  span.setStatus({ code: SpanStatusCode.ERROR, message: mensaje });
  span.recordException(motivo instanceof Error ? motivo : new Error(mensaje));
}

/**
 * emit() con traza: abre el span PRODUCER, inyecta traceparent en las cabeceras del mensaje
 * y lo cierra cuando el broker acepta el envío (o con ERROR si falla; R27).
 */
export function publicarConTraza<D extends DatosEvento>(
  cliente: ClientProxy,
  patron: string,
  datos: D,
  alFallar: (error: unknown) => void,
): void {
  const cola = COLA_DESTINO[patron] ?? 'desconocida';
  const span = tracer.startSpan(`publicar ${patron}`, {
    kind: SpanKind.PRODUCER,
    attributes: atributos(patron, cola, datos, 'send'),
  });
  const headers: Record<string, string> = {};
  propagation.inject(trace.setSpan(context.active(), span), headers);
  const mensaje = new RmqRecordBuilder(datos).setOptions({ headers }).build();

  cliente.emit(patron, mensaje).subscribe({
    error: (error: unknown) => {
      marcarError(span, error);
      span.end();
      alFallar(error);
    },
    complete: () => span.end(),
  });
}

/** Cabeceras AMQP del mensaje recibido (vacío si no hay contexto de RabbitMQ, p. ej. en pruebas). */
function cabecerasDe(ctx: RmqContext | undefined): Record<string, unknown> {
  const mensaje = ctx?.getMessage() as { properties?: { headers?: Record<string, unknown> } } | undefined;
  return mensaje?.properties?.headers ?? {};
}

function colaDe(ctx: RmqContext | undefined): string {
  const mensaje = ctx?.getMessage() as { fields?: { routingKey?: string } } | undefined;
  return mensaje?.fields?.routingKey ?? 'desconocida';
}

/**
 * Ejecuta un handler de @EventPattern dentro del contexto que vino en el mensaje,
 * con un span CONSUMER "procesar <patron>". Admite handlers síncronos y asíncronos.
 */
export function procesarConTraza<T, D extends DatosEvento = DatosEvento>(
  ctx: RmqContext | undefined,
  patron: string,
  datos: D,
  manejar: (span: Span) => T,
): T {
  const padre = propagation.extract(ROOT_CONTEXT, cabecerasDe(ctx));
  const span = tracer.startSpan(
    `procesar ${patron}`,
    { kind: SpanKind.CONSUMER, attributes: atributos(patron, colaDe(ctx), datos, 'process') },
    padre,
  );
  return context.with(trace.setSpan(padre, span), () => {
    try {
      const resultado = manejar(span);
      if (resultado instanceof Promise) {
        return resultado.then(
          (valor: unknown) => {
            span.end();
            return valor;
          },
          (error: unknown) => {
            marcarError(span, error);
            span.end();
            throw error;
          },
        ) as T;
      }
      span.end();
      return resultado;
    } catch (error) {
      marcarError(span, error);
      span.end();
      throw error;
    }
  });
}
