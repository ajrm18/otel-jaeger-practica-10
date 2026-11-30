import { Test } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { rmqContextFalso } from '../test/rmq-falso.js';

const ctx = rmqContextFalso();

describe('AppController (notificaciones-service)', () => {
  let controller: AppController;
  let salida: string[];

  const evento = { pedidoId: 4, productoId: 1, cantidad: 2, correlationId: 'cid-0000cccc' };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AppController],
    }).compile();
    controller = moduleRef.get(AppController);
    salida = [];
    vi.spyOn(console, 'log').mockImplementation((linea: string) => {
      salida.push(linea);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('procesa pago_procesado: imprime la confirmación y un log JSON con el correlation_id', () => {
    controller.notificarPedidoConfirmado(evento, ctx);

    expect(salida[0]).toContain('✅ Pedido 4 confirmado');
    expect(salida[0]).toContain('cid-0000cccc');
    expect(JSON.parse(salida[1])).toMatchObject({
      service: 'notificaciones-service',
      event_received: 'pago_procesado',
      event_emitted: null,
      correlation_id: 'cid-0000cccc',
      status: 'success',
    });
    expect(JSON.parse(salida[1]).timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('versión orquestada: notificar responde { ok: true }', () => {
    expect(controller.notificarOrquestado(evento)).toEqual({ ok: true });
    expect(JSON.parse(salida[1]).event_received).toBe('notificar');
  });
});
