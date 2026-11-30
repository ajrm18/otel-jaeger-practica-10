import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { AppController } from './app.controller.js';
import {
  INVENTARIO_QUEUE,
  NOTIFICACIONES_QUEUE,
  QUEUE_OPTIONS,
  RABBITMQ_URL,
} from './config.js';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'NOTIFICACIONES_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_URL],
          queue: NOTIFICACIONES_QUEUE,
          queueOptions: QUEUE_OPTIONS,
        },
      },
      // Paso 6: cliente hacia Inventario para la compensación (PagoFallido).
      {
        name: 'INVENTARIO_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_URL],
          queue: INVENTARIO_QUEUE,
          queueOptions: QUEUE_OPTIONS,
        },
      },
    ]),
  ],
  controllers: [AppController],
})
export class AppModule {}
