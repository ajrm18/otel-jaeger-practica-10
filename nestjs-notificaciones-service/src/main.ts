import './tracing.js'; // Semana 10: SIEMPRE la primera línea (antes de cargar NestJS)
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module.js';
import {
  NOTIFICACIONES_QUEUE,
  QUEUE_OPTIONS,
  RABBITMQ_URL,
  SERVICE_NAME,
} from './config.js';
import { crearServidorHealth, escucharHealth } from './health.js';
import { motivoError } from './logger.js';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    {
      transport: Transport.RMQ,
      options: {
        urls: [RABBITMQ_URL],
        queue: NOTIFICACIONES_QUEUE,
        queueOptions: QUEUE_OPTIONS,
      },
    },
  );
  await app.listen();
  console.log(`📨 ${SERVICE_NAME} escuchando la cola ${NOTIFICACIONES_QUEUE}`);

  if (process.env.PORT) {
    const puerto = Number(process.env.PORT);
    await escucharHealth(crearServidorHealth(SERVICE_NAME, NOTIFICACIONES_QUEUE), puerto);
    console.log(`🩺 ${SERVICE_NAME}: GET /health en :${puerto}`);
  }
}

bootstrap().catch((error: unknown) => {
  console.error(
    JSON.stringify({
      service: SERVICE_NAME,
      status: 'error',
      error: motivoError(error),
    }),
  );
  process.exit(1);
});
