import { Test } from '@nestjs/testing';
import { of } from 'rxjs';
import { AppController } from './app.controller.js';
import { mensajeRmq, rmqContextFalso } from '../test/rmq-falso.js';

const ctx = rmqContextFalso();

describe('AppController (inventario-service)', () => {
  let controller: AppController;
  let pagoEmit: ReturnType<typeof vi.fn>;
  let pedidoEmit: ReturnType<typeof vi.fn>;
  let logs: Record<string, unknown>[];

  const pedido = (cantidad: number, productoId = 1, correlationId = 'cid-0000aaaa') => ({
    pedidoId: 1,
    productoId,
    cantidad,
    correlationId,
  });

  beforeEach(async () => {
    pagoEmit = vi.fn(() => of(undefined));
    pedidoEmit = vi.fn(() => of(undefined));
    const moduleRef = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        { provide: 'PAGO_SERVICE', useValue: { emit: pagoEmit } },
        { provide: 'PEDIDO_SERVICE', useValue: { emit: pedidoEmit } },
      ],
    }).compile();
    controller = moduleRef.get(AppController);
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((linea: string) => {
      logs.push(JSON.parse(linea));
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('reserva con stock suficiente: descuenta y emite inventario_reservado', () => {
    controller.reservarInventario({ ...pedido(2), forzarFalloPago: true }, ctx);

    expect(controller.consultarStock(1)).toBe(98);
    expect(pagoEmit).toHaveBeenCalledWith('inventario_reservado', mensajeRmq({
      ...pedido(2),
      forzarFalloPago: true,
    }));
    expect(logs[0]).toMatchObject({
      service: 'inventario-service',
      event_received: 'pedido_creado',
      event_emitted: 'inventario_reservado',
      correlation_id: 'cid-0000aaaa',
      status: 'success',
    });
  });

  it('rechaza sin stock suficiente: no descuenta ni emite (productoId 3, cantidad 50)', () => {
    controller.reservarInventario(pedido(50, 3), ctx);

    expect(controller.consultarStock(3)).toBe(10);
    expect(pagoEmit).not.toHaveBeenCalled();
    expect(pedidoEmit).not.toHaveBeenCalled();
    expect(logs[0]).toMatchObject({ status: 'rejected' });
    expect(logs[0].motivo).toContain('Stock insuficiente');
  });

  it('compensación: pago_fallido restaura el stock y emite inventario_liberado', () => {
    controller.reservarInventario(pedido(5), ctx);
    expect(controller.consultarStock(1)).toBe(95);

    controller.revertirReserva(pedido(5), ctx);

    expect(controller.consultarStock(1)).toBe(100);
    expect(pedidoEmit).toHaveBeenCalledWith('inventario_liberado', mensajeRmq({
      pedidoId: 1,
      correlationId: 'cid-0000aaaa',
      motivo: 'Pago fallido',
    }));
    expect(logs.at(-1)).toMatchObject({
      event_received: 'pago_fallido',
      event_emitted: 'inventario_liberado',
      status: 'compensated',
      stock_restante: 100,
    });
  });

  it('un pago_fallido repetido no vuelve a sumar stock', () => {
    controller.reservarInventario(pedido(5), ctx);
    controller.revertirReserva(pedido(5), ctx);
    controller.revertirReserva(pedido(5), ctx);

    expect(controller.consultarStock(1)).toBe(100);
    expect(logs.at(-1)).toMatchObject({ status: 'skipped' });
  });

  it('versión orquestada: reservar_inventario y liberar_inventario responden sin emitir', () => {
    expect(controller.reservarOrquestado(pedido(4, 2, 'cid-orq00001'))).toEqual({ ok: true });
    expect(controller.consultarStock(2)).toBe(46);
    expect(controller.reservarOrquestado(pedido(500, 2, 'cid-orq00002'))).toMatchObject({
      ok: false,
    });

    expect(controller.liberarOrquestado(pedido(4, 2, 'cid-orq00001'))).toEqual({ ok: true });
    expect(controller.consultarStock(2)).toBe(50);
    expect(pagoEmit).not.toHaveBeenCalled();
    expect(pedidoEmit).not.toHaveBeenCalled();
  });
});
