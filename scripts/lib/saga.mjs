// Análisis de una traza de la Saga de Pedidos ("Crear Pedido"): tipo de camino, orden y duración.
import { duracionTraza } from './jaeger.mjs';

const TOLERANCIA_NS = BigInt(Math.round(Number(process.env.TOLERANCIA_RELOJ_MS ?? 20) * 1e6));

export const SERVICIOS_SAGA = [
  'nestjs-pedido-service',
  'nestjs-inventario-service',
  'nestjs-pago-service',
  'nestjs-notificaciones-service',
];

// Cadena esperada de spans de mensajería (servicio, nombre). Cada uno debe descender del anterior.
const CADENA_EXITO = [
  ['nestjs-pedido-service', 'publicar pedido_creado'],
  ['nestjs-inventario-service', 'procesar pedido_creado'],
  ['nestjs-inventario-service', 'publicar inventario_reservado'],
  ['nestjs-pago-service', 'procesar inventario_reservado'],
  ['nestjs-pago-service', 'publicar pago_procesado'],
  ['nestjs-notificaciones-service', 'procesar pago_procesado'],
];

const CADENA_COMPENSACION = [
  ...CADENA_EXITO.slice(0, 4),
  ['nestjs-pago-service', 'publicar pago_fallido'],
  ['nestjs-inventario-service', 'procesar pago_fallido'],
  ['nestjs-inventario-service', 'publicar inventario_liberado'],
  ['nestjs-pedido-service', 'procesar inventario_liberado'],
];

function buscar(spans, servicio, nombre) {
  return spans.find((s) => s.servicio === servicio && s.nombre === nombre);
}

/** true si `hijo` desciende de `ancestro` siguiendo parentSpanId. */
function desciendeDe(hijo, ancestro, porId) {
  let actual = hijo;
  for (let i = 0; i < 50 && actual?.parentSpanId; i++) {
    if (actual.parentSpanId === ancestro.spanId) return true;
    actual = porId.get(actual.parentSpanId);
  }
  return false;
}

function verificarCadena(spans, cadena, porId, raiz) {
  const problemas = [];
  let anterior = raiz;
  for (const [servicio, nombre] of cadena) {
    const span = buscar(spans, servicio, nombre);
    if (!span) {
      problemas.push(`falta "${nombre}" en ${servicio}`);
      return { ok: false, problemas };
    }
    if (anterior && !desciendeDe(span, anterior, porId)) {
      problemas.push(`"${nombre}" no es descendiente de "${anterior.nombre}"`);
    }
    // Entre procesos distintos los relojes difieren unos ms (OTel JS usa performance.timeOrigin de
    // cada proceso y Windows redondea a 1 ms): se admite TOLERANCIA_RELOJ_MS. Dentro del mismo
    // proceso no hay tolerancia. El criterio principal es la relación padre-hijo (arriba).
    const tolerancia = anterior && anterior.servicio !== span.servicio ? TOLERANCIA_NS : 0n;
    if (anterior && span.inicioNs + tolerancia < anterior.inicioNs) {
      problemas.push(`"${nombre}" empieza antes que "${anterior.nombre}"`);
    }
    anterior = span;
  }
  return { ok: problemas.length === 0, problemas };
}

/** Orden en que aparece cada servicio por primera vez (por startTime). */
export function ordenServicios(spans) {
  const orden = [];
  for (const s of [...spans].sort((a, b) => (a.inicioNs < b.inicioNs ? -1 : 1))) {
    if (!orden.includes(s.servicio)) orden.push(s.servicio);
  }
  return orden;
}

/**
 * Clasifica una traza completa de "Crear Pedido".
 * tipo: 'exito' (llega a Notificaciones), 'compensacion' (pago_fallido -> inventario_liberado) u 'otra'.
 */
export function analizarTrazaSaga(spans) {
  const porId = new Map(spans.map((s) => [s.spanId, s]));
  const raiz = spans.find((s) => !s.parentSpanId && s.servicio === 'nestjs-pedido-service' && s.nombre === 'POST /pedidos');
  const pago = buscar(spans, 'nestjs-pago-service', 'procesar inventario_reservado');
  const compensa = Boolean(buscar(spans, 'nestjs-pago-service', 'publicar pago_fallido'));
  const tipo = !raiz ? 'otra' : compensa ? 'compensacion' : buscar(spans, 'nestjs-notificaciones-service', 'procesar pago_procesado') ? 'exito' : 'otra';
  const cadena = tipo === 'compensacion' ? CADENA_COMPENSACION : CADENA_EXITO;
  const verificacion = raiz ? verificarCadena(spans, cadena, porId, raiz) : { ok: false, problemas: ['sin span raíz POST /pedidos'] };
  return {
    traceId: spans[0]?.traceId,
    tipo,
    correlationId: spans.find((s) => s.atributos.correlation_id)?.atributos.correlation_id ?? null,
    // Orden causal: servicios en el orden de la cadena padre-hijo (es el que importa).
    servicios: [...new Set(['nestjs-pedido-service', ...cadena.filter(([sv, n]) => buscar(spans, sv, n)).map(([sv]) => sv)])],
    // Orden por startTime: con una Saga de ~10 ms en local puede invertirse 1 ms entre procesos.
    serviciosPorInicio: ordenServicios(spans),
    ordenCorrecto: verificacion.ok,
    problemas: verificacion.problemas,
    pagoEstado: pago?.estado ?? null,
    pagoMensaje: pago?.mensajeEstado ?? '',
    duracionMs: duracionTraza(spans),
    spans: spans.length,
  };
}
