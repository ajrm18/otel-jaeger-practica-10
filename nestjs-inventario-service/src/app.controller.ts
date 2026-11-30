import { Controller, Inject } from '@nestjs/common';
import {
  ClientProxy,
  EventPattern,
  MessagePattern,
  Payload,
} from '@nestjs/microservices';
import { emitirEvento, logEvento } from './logger.js';

export interface PedidoCreadoEvent {
  pedidoId: number;
  productoId: number;
  cantidad: number;
  correlationId: string;
  forzarFalloPago?: boolean;
}

export interface PagoFallidoEvent {
  pedidoId: number;
  productoId: number;
  cantidad: number;
  correlationId: string;
  motivo?: string;
}

export type RespuestaPaso = { ok: true } | { ok: false; motivo: string };

interface Reserva {
  productoId: number;
  cantidad: number;
  correlationId: string;
}

@Controller()
export class AppController {
  // Stock y reservas en memoria, como en la guía (se pierden al reiniciar).
  private readonly stock = new Map<number, number>([
    [1, 100],
    [2, 50],
    [3, 10],
  ]);
  private readonly reservas = new Map<string, Reserva>();

  constructor(
    @Inject('PAGO_SERVICE') private readonly pagoClient: ClientProxy,
    @Inject('PEDIDO_SERVICE') private readonly pedidoClient: ClientProxy,
  ) {}

  consultarStock(productoId: number): number {
    return this.stock.get(productoId) ?? 0;
  }

  // ---------- Saga coreografiada ----------

  // Paso 3: PedidoCreado -> reserva -> InventarioReservado
  @EventPattern('pedido_creado')
  reservarInventario(@Payload() data: PedidoCreadoEvent): void {
    const inicio = Date.now();
    const resultado = this.reservar(data);
    if (!resultado.ok) {
      // Sin evento de vuelta (tal como en la guía): el pedido queda en "Creado".
      logEvento({
        event_received: 'pedido_creado',
        correlation_id: data.correlationId,
        status: 'rejected',
        duration_ms: Date.now() - inicio,
        motivo: resultado.motivo,
      });
      return;
    }
    emitirEvento(this.pagoClient, 'inventario_reservado', {
      pedidoId: data.pedidoId,
      productoId: data.productoId,
      cantidad: data.cantidad,
      correlationId: data.correlationId,
      forzarFalloPago: data.forzarFalloPago ?? false,
    });
    logEvento({
      event_received: 'pedido_creado',
      event_emitted: 'inventario_reservado',
      correlation_id: data.correlationId,
      status: 'success',
      duration_ms: Date.now() - inicio,
      stock_restante: this.consultarStock(data.productoId),
    });
  }

  // Paso 6 y 7: compensación. PagoFallido -> revertirReserva -> InventarioLiberado
  @EventPattern('pago_fallido')
  revertirReserva(@Payload() data: PagoFallidoEvent): void {
    const inicio = Date.now();
    const restaurado = this.liberar(data.correlationId);
    logEvento({
      event_received: 'pago_fallido',
      event_emitted: 'inventario_liberado',
      correlation_id: data.correlationId,
      // Sin reserva activa (evento repetido o reinicio): no se suma stock dos veces.
      status: restaurado ? 'compensated' : 'skipped',
      duration_ms: Date.now() - inicio,
      stock_restante: this.consultarStock(data.productoId),
    });
    emitirEvento(this.pedidoClient, 'inventario_liberado', {
      pedidoId: data.pedidoId,
      correlationId: data.correlationId,
      motivo: data.motivo ?? 'Pago fallido',
    });
  }

  // ---------- Reto: versión orquestada (request-response, sin emitir eventos) ----------

  @MessagePattern('reservar_inventario')
  reservarOrquestado(@Payload() data: PedidoCreadoEvent): RespuestaPaso {
    const inicio = Date.now();
    const resultado = this.reservar(data);
    logEvento({
      event_received: 'reservar_inventario',
      correlation_id: data.correlationId,
      status: resultado.ok ? 'success' : 'rejected',
      duration_ms: Date.now() - inicio,
      stock_restante: this.consultarStock(data.productoId),
      ...(resultado.ok ? {} : { motivo: resultado.motivo }),
    });
    return resultado;
  }

  @MessagePattern('liberar_inventario')
  liberarOrquestado(@Payload() data: PagoFallidoEvent): RespuestaPaso {
    const inicio = Date.now();
    const restaurado = this.liberar(data.correlationId);
    logEvento({
      event_received: 'liberar_inventario',
      correlation_id: data.correlationId,
      status: restaurado ? 'compensated' : 'skipped',
      duration_ms: Date.now() - inicio,
      stock_restante: this.consultarStock(data.productoId),
    });
    return { ok: true };
  }

  // ---------- Lógica compartida ----------

  private reservar(data: PedidoCreadoEvent): RespuestaPaso {
    const disponible = this.consultarStock(data.productoId);
    if (disponible < data.cantidad) {
      return {
        ok: false,
        motivo: `Stock insuficiente para el producto ${data.productoId} (disponible ${disponible}, pedido ${data.cantidad})`,
      };
    }
    this.stock.set(data.productoId, disponible - data.cantidad);
    this.reservas.set(data.correlationId, {
      productoId: data.productoId,
      cantidad: data.cantidad,
      correlationId: data.correlationId,
    });
    return { ok: true };
  }

  /** Devuelve el stock de la reserva; false si no había reserva activa. */
  private liberar(correlationId: string): boolean {
    const reserva = this.reservas.get(correlationId);
    if (!reserva) return false;
    this.stock.set(
      reserva.productoId,
      this.consultarStock(reserva.productoId) + reserva.cantidad,
    );
    this.reservas.delete(correlationId);
    return true;
  }
}
