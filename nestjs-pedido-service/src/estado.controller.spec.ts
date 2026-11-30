import { EstadoController } from './estado.controller.js';

describe('EstadoController (GET /estado-servicios)', () => {
  const variables = ['INVENTARIO_HEALTH_URL', 'PAGO_HEALTH_URL', 'NOTIFICACIONES_HEALTH_URL', 'ORQUESTADOR_HEALTH_URL', 'JAEGER_HEALTH_URL'];

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const v of variables) delete process.env[v];
  });

  it('despierta también a Jaeger cuando JAEGER_HEALTH_URL existe (auditoría P10-06)', async () => {
    process.env.JAEGER_HEALTH_URL = 'https://jaeger.ejemplo/salud';
    process.env.PAGO_HEALTH_URL = 'https://pago.ejemplo/health';
    const llamadas: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      llamadas.push(url);
      return { ok: !url.includes('pago'), status: url.includes('pago') ? 503 : 200 };
    }));

    const estado = await new EstadoController().estadoServicios();

    expect(llamadas).toContain('https://jaeger.ejemplo/salud');
    expect(estado).toMatchObject({ pedido: 'ok', jaeger: 'ok', pago: 'error HTTP 503', inventario: 'no configurado' });
  });

  it('informa el motivo si Jaeger no responde, sin romper la respuesta', async () => {
    process.env.JAEGER_HEALTH_URL = 'https://jaeger.ejemplo/salud';
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('timeout');
    }));

    const estado = await new EstadoController().estadoServicios();

    expect(estado.jaeger).toBe('error: timeout');
    expect(estado.pedido).toBe('ok');
  });
});
