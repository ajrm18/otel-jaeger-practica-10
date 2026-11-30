import { Test } from '@nestjs/testing';
import { of } from 'rxjs';
import { AppController } from './app.controller.js';
import { mensajeRmq, rmqContextFalso } from '../test/rmq-falso.js';

const ctx = rmqContextFalso();

describe('AppController (pago-service)', () => {
  let controller: AppController;
  let notificacionesEmit: ReturnType<typeof vi.fn>;
  let inventarioEmit: ReturnType<typeof vi.fn>;
  let logs: Record<string, unknown>[];

  const evento = { pedidoId: 7, productoId: 1, cantidad: 2, correlationId: 'cid-0000bbbb' };

  beforeEach(async () => {
    notificacionesEmit = vi.fn(() => of(undefined));
    inventarioEmit = vi.fn(() => of(undefined));
    const moduleRef = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        { provide: 'NOTIFICACIONES_SERVICE', useValue: { emit: notificacionesEmit } },
        { provide: 'INVENTARIO_SERVICE', useValue: { emit: inventarioEmit } },
      ],
    }).compile();
    controller = moduleRef.get(AppController);
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((linea: string) => {
      logs.push(JSON.parse(linea));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.PAGO_TASA_FALLO;
  });

  it('éxito (Math.random 0.9 > 0.4): emite pago_procesado a notificaciones', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);

    controller.procesarPago(evento, ctx);

    expect(notificacionesEmit).toHaveBeenCalledWith('pago_procesado', mensajeRmq(evento));
    expect(inventarioEmit).not.toHaveBeenCalled();
    expect(logs[0]).toMatchObject({
      service: 'pago-service',
      event_received: 'inventario_reservado',
      event_emitted: 'pago_procesado',
      correlation_id: 'cid-0000bbbb',
      status: 'success',
    });
  });

  it('fallo (Math.random 0.1 <= 0.4): emite pago_fallido a inventario con status error', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    controller.procesarPago(evento, ctx);

    expect(inventarioEmit).toHaveBeenCalledWith(
      'pago_fallido',
      mensajeRmq(expect.objectContaining({ ...evento, motivo: expect.any(String) })),
    );
    expect(notificacionesEmit).not.toHaveBeenCalled();
    expect(logs[0]).toMatchObject({ event_emitted: 'pago_fallido', status: 'error' });
  });

  it('el límite es estricto como en la guía: Math.random() = 0.4 falla', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.4);
    controller.procesarPago(evento, ctx);
    expect(inventarioEmit).toHaveBeenCalledTimes(1);
  });

  it('forzarFalloPago: true falla siempre, aunque Math.random sea alto', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    controller.procesarPago({ ...evento, forzarFalloPago: true }, ctx);
    expect(inventarioEmit).toHaveBeenCalledTimes(1);
    expect(notificacionesEmit).not.toHaveBeenCalled();
  });

  it('PAGO_TASA_FALLO=0 hace que el pago siempre se apruebe; un valor inválido vuelve a 0.4', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    process.env.PAGO_TASA_FALLO = '0';
    controller.procesarPago(evento, ctx);
    expect(notificacionesEmit).toHaveBeenCalledTimes(1);

    process.env.PAGO_TASA_FALLO = 'abc';
    controller.procesarPago(evento, ctx);
    expect(inventarioEmit).toHaveBeenCalledTimes(1);
  });

  it('versión orquestada: procesar_pago responde ok/motivo sin emitir eventos', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    expect(controller.procesarPagoOrquestado(evento)).toEqual({ ok: true });
    expect(controller.procesarPagoOrquestado({ ...evento, forzarFalloPago: true })).toEqual({
      ok: false,
      motivo: expect.any(String),
    });
    expect(notificacionesEmit).not.toHaveBeenCalled();
    expect(inventarioEmit).not.toHaveBeenCalled();
  });
});
