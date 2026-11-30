import { createServer, type Server } from 'node:http';

/**
 * Corrección 3: servidor HTTP mínimo con GET /health. Solo se levanta si existe
 * process.env.PORT (Render Free exige un puerto abierto). En local el servicio
 * sigue siendo un microservicio puro, como en la guía.
 */
export function crearServidorHealth(service: string, queue: string): Server {
  return createServer((req, res) => {
    const ruta = (req.url ?? '').split('?')[0];
    const esHealth = req.method === 'GET' && ruta === '/health';
    res.writeHead(esHealth ? 200 : 404, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(
      JSON.stringify(
        esHealth ? { status: 'ok', service, queue } : { message: 'No encontrado' },
      ),
    );
  });
}

export function escucharHealth(server: Server, puerto: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(puerto, () => resolve());
  });
}
