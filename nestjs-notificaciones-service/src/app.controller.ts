import { Controller } from '@nestjs/common';
import { EventPattern, MessagePattern, Payload } from '@nestjs/microservices';
import { logEvento } from './logger.js';

export interface PagoProcesadoEvent {
  pedidoId: number;
  productoId: number;
  cantidad: number;
  correlationId: string;
}

@Controller()
export class AppController {
  // Paso 5: PagoProcesado -> notificación al cliente (fin del camino feliz).
  @EventPattern('pago_procesado')
  notificarPedidoConfirmado(@Payload() data: PagoProcesadoEvent): void {
    this.enviarNotificacion('pago_procesado', data);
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
