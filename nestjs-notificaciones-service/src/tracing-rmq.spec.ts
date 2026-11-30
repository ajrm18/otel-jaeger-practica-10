import { context, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import type { ClientProxy } from '@nestjs/microservices';
import { of, Subject, throwError } from 'rxjs';
import { rmqContextFalso } from '../test/rmq-falso.js';
import { marcarError, procesarConTraza, publicarConTraza } from './tracing-rmq.js';

// Semana 10: prueba la propagación W3C real (inject -> cabeceras AMQP -> extract) con un SDK en memoria.
const exportador = new InMemorySpanExporter();
const gestor = new AsyncLocalStorageContextManager().enable();

beforeAll(() => {
  context.setGlobalContextManager(gestor);
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(
    new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: exportador })] }),
  );
});

afterAll(() => {
  trace.disable();
  propagation.disable();
  context.disable();
});

beforeEach(() => exportador.reset());

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-01$/;
const datos = { pedidoId: 4, correlationId: 'cid-0000abcd', productoId: 1, cantidad: 2 };

function clienteFalso(respuesta = of(undefined)) {
  const emit = vi.fn(() => respuesta);
  return { emit, cliente: { emit } as unknown as ClientProxy };
}

/** Cabeceras que viajaron en el último emit (las que vería RabbitMQ). */
function cabecerasEnviadas(emit: ReturnType<typeof vi.fn>): Record<string, string> {
  const registro = emit.mock.calls.at(-1)?.[1] as { options: { headers: Record<string, string> } };
  return registro.options.headers;
}

describe('tracing-rmq (propagación por RabbitMQ)', () => {
  it('publicar: span PRODUCER y traceparent W3C de ese span en las cabeceras del mensaje', () => {
    const { emit, cliente } = clienteFalso();

    publicarConTraza(cliente, 'pedido_creado', datos, vi.fn());

    const [span] = exportador.getFinishedSpans();
    expect(span.name).toBe('publicar pedido_creado');
    expect(span.kind).toBe(SpanKind.PRODUCER);
    expect(span.attributes).toMatchObject({
      'messaging.system': 'rabbitmq',
      'messaging.destination.name': 'inventario_queue',
      correlation_id: 'cid-0000abcd',
      'pedido.id': 4,
    });
    const [, traceId, spanId] = TRACEPARENT.exec(cabecerasEnviadas(emit).traceparent) ?? [];
    expect(traceId).toBe(span.spanContext().traceId);
    expect(spanId).toBe(span.spanContext().spanId);
    // El handler recibe los mismos datos que antes (RmqRecord.data).
    expect(emit).toHaveBeenCalledWith('pedido_creado', expect.objectContaining({ data: datos }));
  });

  it('consumir: el span CONSUMER continúa la traza del PRODUCER y lo publicado dentro queda como hijo', () => {
    const { emit, cliente } = clienteFalso();
    publicarConTraza(cliente, 'pedido_creado', datos, vi.fn());
    const productor = exportador.getFinishedSpans()[0];

    const ctx = rmqContextFalso(cabecerasEnviadas(emit), 'inventario_queue');
    procesarConTraza(ctx, 'pedido_creado', datos, () => {
      publicarConTraza(cliente, 'inventario_reservado', datos, vi.fn());
    });

    const spans = exportador.getFinishedSpans();
    const consumidor = spans.find((s) => s.name === 'procesar pedido_creado')!;
    const siguiente = spans.find((s) => s.name === 'publicar inventario_reservado')!;
    expect(consumidor.kind).toBe(SpanKind.CONSUMER);
    expect(consumidor.spanContext().traceId).toBe(productor.spanContext().traceId);
    expect(consumidor.parentSpanContext?.spanId).toBe(productor.spanContext().spanId);
    expect(consumidor.attributes['messaging.destination.name']).toBe('inventario_queue');
    expect(siguiente.spanContext().traceId).toBe(productor.spanContext().traceId);
    expect(siguiente.parentSpanContext?.spanId).toBe(consumidor.spanContext().spanId);
  });

  it('sin traceparent en el mensaje empieza una traza nueva (no se cae)', () => {
    const resultado = procesarConTraza(rmqContextFalso(), 'pago_procesado', datos, () => 'ok');

    expect(resultado).toBe('ok');
    const [span] = exportador.getFinishedSpans();
    expect(span.parentSpanContext).toBeUndefined();
  });

  it('si el emit falla, el span PRODUCER queda en ERROR y se avisa al llamador', () => {
    const alFallar = vi.fn();
    const { cliente } = clienteFalso(throwError(() => new Error('Connection lost')));

    publicarConTraza(cliente, 'pago_fallido', datos, alFallar);

    const [span] = exportador.getFinishedSpans();
    expect(span.status).toEqual({ code: SpanStatusCode.ERROR, message: 'Connection lost' });
    expect(alFallar).toHaveBeenCalledWith(expect.objectContaining({ message: 'Connection lost' }));
  });

  it('el span PRODUCER no se cierra hasta que el broker acepta el envío (R27)', () => {
    const envio = new Subject<void>();
    const { cliente } = clienteFalso(envio.asObservable() as never);

    publicarConTraza(cliente, 'pago_procesado', datos, vi.fn());
    expect(exportador.getFinishedSpans()).toHaveLength(0);

    envio.complete();
    expect(exportador.getFinishedSpans()).toHaveLength(1);
  });

  it('marcarError deja ERROR con el motivo y registra la excepción', () => {
    procesarConTraza(rmqContextFalso(), 'inventario_reservado', datos, (span) => {
      marcarError(span, 'Pago rechazado por la pasarela');
    });

    const [span] = exportador.getFinishedSpans();
    expect(span.status).toEqual({ code: SpanStatusCode.ERROR, message: 'Pago rechazado por la pasarela' });
    expect(span.events.map((e) => e.name)).toContain('exception');
  });

  it('handler asíncrono: el span se cierra al terminar la promesa (incluye la espera)', async () => {
    const promesa = procesarConTraza(rmqContextFalso(), 'pedido_creado', datos, async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(exportador.getFinishedSpans()).toHaveLength(0);

    await promesa;
    const [span] = exportador.getFinishedSpans();
    const duracionMs = span.duration[0] * 1000 + span.duration[1] / 1e6;
    expect(duracionMs).toBeGreaterThanOrEqual(25);
  });

  it('un handler que lanza deja el span en ERROR y propaga el error', () => {
    expect(() =>
      procesarConTraza(rmqContextFalso(), 'pago_fallido', datos, () => {
        throw new Error('fallo inesperado');
      }),
    ).toThrow('fallo inesperado');
    expect(exportador.getFinishedSpans()[0].status.code).toBe(SpanStatusCode.ERROR);
  });
});
