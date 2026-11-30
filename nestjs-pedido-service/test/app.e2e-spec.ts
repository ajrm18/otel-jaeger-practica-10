import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { of } from 'rxjs';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configurarApp } from './../src/configurar-app.js';
import { mensajeRmq } from './rmq-falso.js';

describe('pedido-service HTTP (e2e, broker simulado)', () => {
  let app: INestApplication<App>;
  const emit = vi.fn(() => of(undefined));

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    emit.mockClear();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider('INVENTARIO_SERVICE')
      .useValue({ emit })
      .compile();
    app = moduleRef.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  it('POST /pedidos crea el pedido (201) y GET /pedidos/:id lo devuelve', async () => {
    const creado = await request(app.getHttpServer())
      .post('/pedidos')
      .send({ productoId: 1, cantidad: 2 })
      .expect(201);
    expect(creado.body).toMatchObject({ id: 1, estado: 'Creado' });
    expect(creado.body.correlationId).toMatch(/^cid-[0-9a-f]{8}$/);
    expect(emit).toHaveBeenCalledWith(
      'pedido_creado',
      mensajeRmq(expect.objectContaining({ correlationId: creado.body.correlationId })),
    );

    const consultado = await request(app.getHttpServer()).get('/pedidos/1').expect(200);
    expect(consultado.body).toEqual(creado.body);
    await request(app.getHttpServer()).get('/pedidos').expect(200, [creado.body]);
  });

  it.each([
    [{}],
    [{ productoId: 1, cantidad: 0 }],
    [{ productoId: 'uno', cantidad: 2 }],
    [{ productoId: 1, cantidad: 2.5 }],
    [{ productoId: 1, cantidad: 2, forzarFalloPago: 'si' }],
    [{ productoId: 1, cantidad: 2, extra: true }],
  ])('POST /pedidos con cuerpo inválido %j responde 400 y no emite', async (cuerpo) => {
    await request(app.getHttpServer()).post('/pedidos').send(cuerpo).expect(400);
    expect(emit).not.toHaveBeenCalled();
  });

  it('GET /pedidos/:id responde 404 si no existe y 400 si no es numérico', async () => {
    await request(app.getHttpServer()).get('/pedidos/999').expect(404);
    await request(app.getHttpServer()).get('/pedidos/abc').expect(400);
  });

  it('GET /health responde ok sin la cabecera X-Powered-By', async () => {
    const respuesta = await request(app.getHttpServer()).get('/health').expect(200);
    expect(respuesta.body).toEqual({
      status: 'ok',
      service: 'pedido-service',
      queue: 'pedido_queue',
    });
    expect(respuesta.headers['x-powered-by']).toBeUndefined();
    expect(respuesta.headers['x-content-type-options']).toBe('nosniff');
  });

  it('GET /estado-servicios informa los servicios sin URL configurada', async () => {
    const respuesta = await request(app.getHttpServer())
      .get('/estado-servicios')
      .expect(200);
    expect(respuesta.body.pedido).toBe('ok');
  });
});
