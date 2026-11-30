import type { RmqContext } from '@nestjs/microservices';

/** RmqContext mínimo para las pruebas: un mensaje AMQP con sus cabeceras (traceparent opcional). */
export function rmqContextFalso(
  headers: Record<string, unknown> = {},
  cola = 'cola_prueba',
): RmqContext {
  return {
    getMessage: () => ({ fields: { routingKey: cola }, properties: { headers } }),
  } as unknown as RmqContext;
}

/** Lo que recibe ClientProxy.emit() desde la Semana 10: un RmqRecord con los datos y las cabeceras. */
export function mensajeRmq(datos: unknown) {
  return expect.objectContaining({
    data: datos,
    options: expect.objectContaining({ headers: expect.any(Object) }),
  });
}
