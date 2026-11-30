import './tracing.js'; // Semana 10: SIEMPRE la primera línea (antes de cargar NestJS)
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module.js';
import {
  PEDIDO_QUEUE,
  QUEUE_OPTIONS,
  RABBITMQ_URL,
  SERVICE_NAME,
} from './config.js';
import { configurarApp } from './configurar-app.js';
import { motivoError } from './logger.js';

async function bootstrap() {
  // App híbrida (Paso 7): HTTP + consumidor de pedido_queue.
  const app = await NestFactory.create(AppModule);
  configurarApp(app);
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.RMQ,
    options: {
      urls: [RABBITMQ_URL],
      queue: PEDIDO_QUEUE,
      queueOptions: QUEUE_OPTIONS,
    },
  });
  await app.startAllMicroservices();
  const puerto = process.env.PORT ?? 3000;
  await app.listen(puerto);
  console.log(
    `🚀 ${SERVICE_NAME} escuchando HTTP en :${puerto} y la cola ${PEDIDO_QUEUE}`,
  );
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
