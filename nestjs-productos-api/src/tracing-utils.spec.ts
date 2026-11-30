import type { Span } from '@opentelemetry/api';
import type { IncomingMessage } from 'node:http';
import {
  crearDiagLogger,
  esRutaIgnorada,
  limpiarCabecerasOtlp,
  nombrarSpanHttp,
  resumirError,
} from './tracing-utils';

describe('tracing-utils (Semana 10)', () => {
  it('ignora los health checks de Render, también con query string', () => {
    expect(esRutaIgnorada('/api/v1/health')).toBe(true);
    expect(esRutaIgnorada('/health?x=1')).toBe(true);
    expect(esRutaIgnorada('/api/v1/productos')).toBe(false);
    expect(esRutaIgnorada(undefined)).toBe(false);
  });

  it('resume el error del exportador en una línea, sin pila', () => {
    const serializado = JSON.stringify({
      stack: 'AggregateError [ECONNREFUSED]: \n    at internalConnectMultiple (node:net:1193:18)',
      errors: 'Error: connect ECONNREFUSED 127.0.0.1:4318',
      code: 'ECONNREFUSED',
    });
    expect(resumirError(serializado)).toBe('ECONNREFUSED: Error: connect ECONNREFUSED 127.0.0.1:4318');
    expect(resumirError(new Error('Not Found\n    at x'))).toBe('Not Found');
    expect(resumirError('linea 1\nlinea 2')).toBe('linea 1');
  });

  it('el logger de diagnóstico escribe una línea JSON y limita la frecuencia', () => {
    const lineas: string[] = [];
    const logger = crearDiagLogger('servicio-prueba', (l) => lineas.push(l), 60_000);
    logger.error('export failed', new Error('connect ECONNREFUSED'));
    logger.error('export failed', new Error('otra vez'));
    logger.info('nada');

    expect(lineas).toHaveLength(1);
    expect(JSON.parse(lineas[0])).toMatchObject({
      service: 'servicio-prueba',
      componente: 'opentelemetry',
      status: 'error',
      error: 'export failed connect ECONNREFUSED',
    });
  });

  it('nombra el span HTTP con la ruta de Express', () => {
    const span = { setAttribute: jest.fn(), updateName: jest.fn() };
    const req = { method: 'GET', route: { path: '/api/v1/productos/:id' } } as unknown as IncomingMessage;

    nombrarSpanHttp(span as unknown as Span, req);

    expect(span.setAttribute).toHaveBeenCalledWith('http.route', '/api/v1/productos/:id');
    expect(span.updateName).toHaveBeenCalledWith('GET /api/v1/productos/:id');
  });

  it('redacta la IP del cliente en los spans SERVER, también sin ruta (auditoría P10-01)', () => {
    const span = { setAttribute: jest.fn(), updateName: jest.fn() };
    nombrarSpanHttp(span as unknown as Span, { method: 'GET', httpVersion: '1.1' } as IncomingMessage);
    expect(span.setAttribute).toHaveBeenCalledWith('client.address', 'redactada');
    expect(span.setAttribute).toHaveBeenCalledWith('http.client_ip', 'redactada');
  });

  it('no agrega client.address a los spans CLIENT (peticiones salientes)', () => {
    const span = { setAttribute: jest.fn(), updateName: jest.fn() };
    nombrarSpanHttp(span as unknown as Span, { method: 'GET' } as unknown as IncomingMessage);
    expect(span.setAttribute).not.toHaveBeenCalled();
  });

  it('no renombra si la petición no tiene ruta (404)', () => {
    const span = { setAttribute: jest.fn(), updateName: jest.fn() };
    nombrarSpanHttp(span as unknown as Span, { method: 'GET' } as IncomingMessage);
    expect(span.updateName).not.toHaveBeenCalled();
  });
});

describe('limpiarCabecerasOtlp (token pegado a mano en Render)', () => {
  it('quita el \r\n que agrega Set-Clipboard y los espacios', () => {
    expect(limpiarCabecerasOtlp('x-otlp-token=abc123 \r\n')).toBe('x-otlp-token=abc123');
    expect(limpiarCabecerasOtlp(' x-otlp-token = abc123 , otra=1\n')).toBe('x-otlp-token=abc123,otra=1');
  });

  it('sin variable o solo con espacios -> undefined (no se envía ninguna cabecera)', () => {
    expect(limpiarCabecerasOtlp(undefined)).toBeUndefined();
    expect(limpiarCabecerasOtlp(' \r\n\t')).toBeUndefined();
  });

  it('un valor ya limpio no cambia', () => {
    expect(limpiarCabecerasOtlp('x-otlp-token=abc123')).toBe('x-otlp-token=abc123');
  });
});
