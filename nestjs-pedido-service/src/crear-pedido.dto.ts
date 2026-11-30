import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

/** Cuerpo de POST /pedidos, validado con ValidationPipe. */
export class CrearPedidoDto {
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  productoId: number;

  @IsInt()
  @Min(1)
  @Max(10_000)
  cantidad: number;

  /** Añadido para pruebas: fuerza el fallo del pago (corrección 6). */
  @IsOptional()
  @IsBoolean()
  forzarFalloPago?: boolean;
}
