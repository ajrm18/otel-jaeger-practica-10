import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ClientProxy, EventPattern, Payload } from '@nestjs/microservices';
import { randomUUID } from 'node:crypto';
import { PEDIDO_QUEUE, SERVICE_NAME } from './config.js';
import { CrearPedidoDto } from './crear-pedido.dto.js';
import { logEvento, motivoError } from './logger.js';

export type EstadoPedido = 'Creado' | 'Cancelado';

export interface Pedido {
  id: number;
  productoId: number;
  cantidad: number;
  estado: EstadoPedido;
  correlationId: string;
  forzarFalloPago: boolean;
}

export interface InventarioLiberadoEvent {
  pedidoId: number;
  correlationId: string;
  motivo?: string;
}

@Controller()
export class AppController {
  // Estado en memoria, como en la guía (se pierde al reiniciar el proceso).
  private readonly pedidos: Pedido[] = [];

  constructor(
    @Inject('INVENTARIO_SERVICE')
    private readonly inventarioClient: ClientProxy,
  ) {}

  @Post('pedidos')
  crearPedido(@Body() dto: CrearPedidoDto): Pedido {
    const inicio = Date.now();
    const pedido: Pedido = {
      id: this.pedidos.length + 1,
      productoId: dto.productoId,
      cantidad: dto.cantidad,
      estado: 'Creado',
      correlationId: `cid-${randomUUID().slice(0, 8)}`,
      forzarFalloPago: dto.forzarFalloPago ?? false,
    };
    this.pedidos.push(pedido);

    // PedidoCreado -> inventario_queue
    this.inventarioClient
      .emit('pedido_creado', {
        pedidoId: pedido.id,
        productoId: pedido.productoId,
        cantidad: pedido.cantidad,
        correlationId: pedido.correlationId,
        forzarFalloPago: pedido.forzarFalloPago,
      })
      .subscribe({
        error: (error: unknown) =>
          logEvento({
            event_received: 'POST /pedidos',
            event_emitted: 'pedido_creado',
            correlation_id: pedido.correlationId,
            status: 'error',
            duration_ms: Date.now() - inicio,
            error: motivoError(error),
          }),
      });

    logEvento({
      event_received: 'POST /pedidos',
      event_emitted: 'pedido_creado',
      correlation_id: pedido.correlationId,
      status: 'success',
      duration_ms: Date.now() - inicio,
      pedido_id: pedido.id,
    });
    return pedido;
  }

  @Get('pedidos')
  listarPedidos(): Pedido[] {
    return this.pedidos;
  }

  @Get('pedidos/:id')
  obtenerPedido(@Param('id', ParseIntPipe) id: number): Pedido {
    const pedido = this.pedidos.find((p) => p.id === id);
    if (!pedido) {
      throw new NotFoundException(`Pedido ${id} no encontrado`);
    }
    return pedido;
  }

  @Get('health')
  health() {
    return { status: 'ok', service: SERVICE_NAME, queue: PEDIDO_QUEUE };
  }

  // Paso 7: cierre del ciclo de compensación (InventarioLiberado -> Cancelado).
  @EventPattern('inventario_liberado')
  cancelarPedido(@Payload() data: InventarioLiberadoEvent): void {
    const inicio = Date.now();
    const pedido = this.pedidos.find(
      (p) => p.id === data.pedidoId && p.correlationId === data.correlationId,
    );
    if (!pedido) {
      logEvento({
        event_received: 'inventario_liberado',
        correlation_id: data.correlationId,
        status: 'error',
        duration_ms: Date.now() - inicio,
        error: `Pedido ${data.pedidoId} no encontrado`,
      });
      return;
    }
    pedido.estado = 'Cancelado';
    logEvento({
      event_received: 'inventario_liberado',
      correlation_id: pedido.correlationId,
      status: 'cancelled',
      duration_ms: Date.now() - inicio,
      pedido_id: pedido.id,
    });
  }
}
