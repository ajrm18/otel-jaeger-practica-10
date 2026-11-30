import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { of, throwError } from 'rxjs';
import { AppController } from './app.controller.js';
import { mensajeRmq, rmqContextFalso } from '../test/rmq-falso.js';

const ctx = rmqContextFalso();

describe('AppController (pedido-service)', () => {
  let controller: AppController;
  let emit: ReturnType<typeof vi.fn>;
  let logs: string[];

  beforeEach(async () => {
    emit = vi.fn(() => of(undefined));
    const moduleRef = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: 'INVENTARIO_SERVICE', useValue: { emit } }],
    }).compile();
    controller = moduleRef.get(AppController);
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((linea: string) => {
      logs.push(linea);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('crea el pedido en estado Creado con un correlationId cid-xxxxxxxx', () => {
    const pedido = controller.crearPedido({ productoId: 1, cantidad: 2 });

    expect(pedido).toMatchObject({
      id: 1,
      productoId: 1,
      cantidad: 2,
      estado: 'Creado',
      forzarFalloPago: false,
    });
    expect(pedido.correlationId).toMatch(/^cid-[0-9a-f]{8}$/);
    expect(controller.obtenerPedido(1)).toBe(pedido);
  });

  it('emite pedido_creado a inventario con el mismo correlationId', () => {
    const pedido = controller.crearPedido({
      productoId: 3,
      cantidad: 1,
      forzarFalloPago: true,
    });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('pedido_creado', mensajeRmq({
      pedidoId: pedido.id,
      productoId: 3,
      cantidad: 1,
      correlationId: pedido.correlationId,
      forzarFalloPago: true,
    }));
    const log = JSON.parse(logs[0]);
    expect(log).toMatchObject({
      service: 'pedido-service',
      event_emitted: 'pedido_creado',
      correlation_id: pedido.correlationId,
      status: 'success',
    });
  });

  it('cancelarPedido cambia el estado a Cancelado (inventario_liberado)', () => {
    const pedido = controller.crearPedido({ productoId: 1, cantidad: 1 });

    controller.cancelarPedido({
      pedidoId: pedido.id,
      correlationId: pedido.correlationId,
    }, ctx);

    expect(controller.obtenerPedido(pedido.id).estado).toBe('Cancelado');
    expect(JSON.parse(logs.at(-1)!)).toMatchObject({
      event_received: 'inventario_liberado',
      correlation_id: pedido.correlationId,
      status: 'cancelled',
    });
  });

  it('no cancela si el correlationId no coincide con el pedido', () => {
    const pedido = controller.crearPedido({ productoId: 1, cantidad: 1 });

    controller.cancelarPedido({ pedidoId: pedido.id, correlationId: 'cid-otro0000' }, ctx);

    expect(controller.obtenerPedido(pedido.id).estado).toBe('Creado');
    expect(JSON.parse(logs.at(-1)!).status).toBe('error');
  });

  it('obtenerPedido lanza NotFoundException si el id no existe', () => {
    expect(() => controller.obtenerPedido(99)).toThrow(NotFoundException);
  });

  it('si el broker falla al emitir, registra status error sin lanzar', () => {
    emit.mockReturnValueOnce(throwError(() => new Error('sin conexión')));

    expect(() => controller.crearPedido({ productoId: 1, cantidad: 1 })).not.toThrow();
    expect(logs.map((l) => JSON.parse(l).status)).toContain('error');
  });
});
