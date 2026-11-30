import request from 'supertest';
import { crearServidorHealth } from './../src/health.js';

describe('inventario-service: servidor de health (e2e)', () => {
  const servidor = crearServidorHealth('inventario-service', 'inventario_queue');

  afterAll(() => {
    servidor.close();
  });

  it('GET /health responde { status, service, queue }', async () => {
    const respuesta = await request(servidor).get('/health').expect(200);
    expect(respuesta.body).toEqual({
      status: 'ok',
      service: 'inventario-service',
      queue: 'inventario_queue',
    });
    expect(respuesta.headers['x-content-type-options']).toBe('nosniff');
  });

  it('cualquier otra ruta o método responde 404', async () => {
    await request(servidor).get('/').expect(404);
    await request(servidor).post('/health').expect(404);
  });
});
