import { Controller, Get } from '@nestjs/common';
import { motivoError } from './logger.js';

const TIMEOUT_MS = Number(process.env.ESTADO_TIMEOUT_MS ?? 55_000);

/** Variable de entorno con la URL de /health de cada servicio. */
const DESTINOS: Record<string, string> = {
  inventario: 'INVENTARIO_HEALTH_URL',
  pago: 'PAGO_HEALTH_URL',
  notificaciones: 'NOTIFICACIONES_HEALTH_URL',
  orquestador: 'ORQUESTADOR_HEALTH_URL',
  // Semana 10 (auditoría P10-06): Jaeger también duerme en Render; si no despierta antes de la
  // demo, las primeras trazas se pierden mientras arranca.
  jaeger: 'JAEGER_HEALTH_URL',
};

@Controller()
export class EstadoController {
  /**
   * Ping a /health de los demás servicios. En Render Free sirve para
   * despertarlos antes de la demo (pueden tardar hasta un minuto).
   */
  @Get('estado-servicios')
  async estadoServicios(): Promise<Record<string, string>> {
    const resultados = await Promise.all(
      Object.entries(DESTINOS).map(async ([nombre, variable]) => {
        const url = process.env[variable];
        if (!url) return [nombre, 'no configurado'] as const;
        try {
          const respuesta = await fetch(url, {
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          const estado = respuesta.ok ? 'ok' : `error HTTP ${respuesta.status}`;
          return [nombre, estado] as const;
        } catch (error) {
          return [nombre, `error: ${motivoError(error)}`] as const;
        }
      }),
    );
    return { pedido: 'ok', ...Object.fromEntries(resultados) };
  }
}
