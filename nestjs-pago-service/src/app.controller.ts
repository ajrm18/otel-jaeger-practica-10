import { Controller, Inject } from '@nestjs/common';
import {
  ClientProxy,
  EventPattern,
  MessagePattern,
  Payload,
} from '@nestjs/microservices';
import { tasaFalloPago } from './config.js';
import { emitirEvento, logEvento } from './logger.js';

export interface InventarioReservadoEvent {
  pedidoId: number;
  productoId: number;
  cantidad: number;
  correlationId: string;
  forzarFalloPago?: boolean;
}

export type RespuestaPaso = { ok: true } | { ok: false; motivo: string };

const MOTIVO_RECHAZO = 'Pago rechazado por la pasarela';

@Controller()
export class AppController {
  constructor(
    @Inject('NOTIFICACIONES_SERVICE')
    private readonly notificacionesClient: ClientProxy,
    @Inject('INVENTARIO_SERVICE')
    private readonly inventarioClient: ClientProxy,
  ) {}

  // Paso 4 y 6: InventarioReservado -> PagoProcesado | PagoFallido
  @EventPattern('inventario_reservado')
  procesarPago(@Payload() data: InventarioReservadoEvent): void {
    const inicio = Date.now();
    const evento = {
      pedidoId: data.pedidoId,
      productoId: data.productoId,
      cantidad: data.cantidad,
      correlationId: data.correlationId,
    };

    if (this.pagoExitoso(data.forzarFalloPago)) {
      emitirEvento(this.notificacionesClient, 'pago_procesado', evento);
      logEvento({
        event_received: 'inventario_reservado',
        event_emitted: 'pago_procesado',
        correlation_id: data.correlationId,
        status: 'success',
        duration_ms: Date.now() - inicio,
      });
      return;
    }

    // Paso 6: compensación -> Inventario libera la reserva.
    emitirEvento(this.inventarioClient, 'pago_fallido', {
      ...evento,
      motivo: MOTIVO_RECHAZO,
    });
    logEvento({
      event_received: 'inventario_reservado',
      event_emitted: 'pago_fallido',
      correlation_id: data.correlationId,
      status: 'error',
      duration_ms: Date.now() - inicio,
      motivo: MOTIVO_RECHAZO,
    });
  }

  // Reto: versión orquestada (request-response, no emite eventos).
  @MessagePattern('procesar_pago')
  procesarPagoOrquestado(@Payload() data: InventarioReservadoEvent): RespuestaPaso {
    const inicio = Date.now();
    const exito = this.pagoExitoso(data.forzarFalloPago);
    logEvento({
      event_received: 'procesar_pago',
      correlation_id: data.correlationId,
      status: exito ? 'success' : 'error',
      duration_ms: Date.now() - inicio,
      ...(exito ? {} : { motivo: MOTIVO_RECHAZO }),
    });
    return exito ? { ok: true } : { ok: false, motivo: MOTIVO_RECHAZO };
  }

  /** Lógica de la guía: Math.random() > 0.4 (tasa configurable; fallo forzable para pruebas). */
  private pagoExitoso(forzarFallo = false): boolean {
    if (forzarFallo) return false;
    return Math.random() > tasaFalloPago();
  }
}
