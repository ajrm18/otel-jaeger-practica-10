// Configuración compartida del servicio (corrección 1: URL de RabbitMQ por entorno).
export const RABBITMQ_URL = process.env.RABBITMQ_URL ?? 'amqp://localhost:5672';

export const SERVICE_NAME = 'notificaciones-service';
export const NOTIFICACIONES_QUEUE = 'notificaciones_queue';

// Mismas opciones de cola en servidores y clientes (si difieren: PRECONDITION_FAILED).
export const QUEUE_OPTIONS = { durable: false };

// Semana 10: nombre del servicio en Jaeger (service.name de OpenTelemetry).
export const OTEL_SERVICE_NAME = process.env.OTEL_SERVICE_NAME ?? 'nestjs-notificaciones-service';
