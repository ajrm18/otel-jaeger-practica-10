import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { AppController } from './app.controller.js';
import { INVENTARIO_QUEUE, QUEUE_OPTIONS, RABBITMQ_URL } from './config.js';
import { EstadoController } from './estado.controller.js';

@Module({
  imports: [
    ClientsModule.register([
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
  controllers: [AppController, EstadoController],
})
export class AppModule {}
