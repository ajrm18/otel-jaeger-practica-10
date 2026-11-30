import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { AppController } from './app.controller.js';
import {
  PAGO_QUEUE,
  PEDIDO_QUEUE,
  QUEUE_OPTIONS,
  RABBITMQ_URL,
} from './config.js';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'PAGO_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_URL],
          queue: PAGO_QUEUE,
          queueOptions: QUEUE_OPTIONS,
        },
      },
      // Paso 7: cliente hacia Pedido para cerrar el ciclo de compensación.
      {
        name: 'PEDIDO_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [RABBITMQ_URL],
          queue: PEDIDO_QUEUE,
          queueOptions: QUEUE_OPTIONS,
        },
      },
    ]),
  ],
  controllers: [AppController],
})
export class AppModule {}
