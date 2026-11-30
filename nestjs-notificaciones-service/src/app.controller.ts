import { Controller } from '@nestjs/common';
import { Ctx, EventPattern, MessagePattern, Payload, RmqContext } from '@nestjs/microservices';
import { logEvento } from './logger.js';
import { procesarConTraza } from './tracing-rmq.js';

export interface PagoProcesadoEvent {
  pedidoId: number;
  productoId: number;
  cantidad: number;
  correlationId: string;
}

@Controller()
export class AppController {
  // Paso 5: PagoProcesado -> notificación al cliente (fin del camino feliz).
  @EventPattern<string>('pago_procesado') // <string>: con @Ctx() Nest 12 no admite el overload tipado
  notificarPedidoConfirmado(@Payload() data: PagoProcesadoEvent, @Ctx() ctx: RmqContext): void {
    // Semana 10: último span del camino feliz, hijo del PRODUCER de Pago.
    procesarConTraza(ctx, 'pago_procesado', data, (span) => {
      span.setAttribute('saga.resultado', 'notificado');
      this.enviarNotificacion('pago_procesado', data);
    });
  }

  // Reto: versión orquestada (request-response).
  @MessagePattern('notificar')
  notificarOrquestado(@Payload() data: PagoProcesadoEvent): { ok: true } {
    this.enviarNotificacion('notificar', data);
    return { ok: true };
  }

  private enviarNotificacion(evento: string, data: PagoProcesadoEvent): void {
    const inicio = Date.now();
    console.log(
      `✅ Pedido ${data.pedidoId} confirmado: ${data.cantidad} unidad(es) del producto ${data.productoId} [${data.correlationId}]`,
    );
    logEvento({
      event_received: evento,
      correlation_id: data.correlationId,
      status: 'success',
      duration_ms: Date.now() - inicio,
    });
  }
}
