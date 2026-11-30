// Configuración compartida del servicio (corrección 1: URL de RabbitMQ por entorno).
export const RABBITMQ_URL = process.env.RABBITMQ_URL ?? 'amqp://localhost:5672';

export const SERVICE_NAME = 'pago-service';
export const PAGO_QUEUE = 'pago_queue';
export const NOTIFICACIONES_QUEUE = 'notificaciones_queue';
export const INVENTARIO_QUEUE = 'inventario_queue';

// Mismas opciones de cola en servidores y clientes (si difieren: PRECONDITION_FAILED).
export const QUEUE_OPTIONS = { durable: false };

/**
 * Corrección 6 (añadido para pruebas): probabilidad de fallo del pago.
 * Por defecto 0.4, es decir, el `Math.random() > 0.4` de la guía.
 */
export function tasaFalloPago(): number {
  const tasa = Number(process.env.PAGO_TASA_FALLO ?? 0.4);
  return Number.isFinite(tasa) && tasa >= 0 && tasa <= 1 ? tasa : 0.4;
}

// Semana 10: nombre del servicio en Jaeger (service.name de OpenTelemetry).
export const OTEL_SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? 'nestjs-pago-service';
