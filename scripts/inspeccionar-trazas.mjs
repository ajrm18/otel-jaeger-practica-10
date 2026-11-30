#!/usr/bin/env node
// Resumen legible de las trazas de Jaeger (para las evidencias de docs/).
// Uso:
//   node scripts/inspeccionar-trazas.mjs --servicio nestjs-pedido-service [--minutos 30] [--limite 20]
//   node scripts/inspeccionar-trazas.mjs --traza <traceId>
// Opciones: --jaeger <url> (por defecto JAEGER_URL o http://localhost:16686), --detalle (tabla de spans de cada traza)
import { buscarTrazas, duracionTraza, obtenerTraza, serviciosDe, tablaSpans } from './lib/jaeger.mjs';

function argumentos() {
  const args = process.argv.slice(2);
  const opciones = { detalle: false };
  for (let i = 0; i < args.length; i++) {
    const clave = args[i].replace(/^--/, '');
    if (clave === 'detalle') opciones.detalle = true;
    else opciones[clave] = args[++i];
  }
  return opciones;
}

const op = argumentos();
const jaeger = (op.jaeger ?? process.env.JAEGER_URL ?? 'http://localhost:16686').replace(/\/$/, '');

async function main() {
  console.log(`# Jaeger: ${jaeger}  (${new Date().toISOString()})`);
  if (op.traza) {
    const spans = await obtenerTraza(jaeger, op.traza);
    if (spans.length === 0) throw new Error(`No existe la traza ${op.traza}`);
    console.log(`traceID ${op.traza}: ${spans.length} spans, ${serviciosDe(spans).length} servicios (${serviciosDe(spans).join(', ')}), duración ${duracionTraza(spans).toFixed(1)} ms`);
    console.log(tablaSpans(spans.sort((a, b) => (a.inicioNs < b.inicioNs ? -1 : 1))));
    return;
  }
  if (!op.servicio) throw new Error('Falta --servicio o --traza');
  const trazas = await buscarTrazas(jaeger, op.servicio, {
    minutos: Number(op.minutos ?? 60),
    limite: Number(op.limite ?? 20),
    operacion: op.operacion,
  });
  console.log(`Servicio ${op.servicio}: ${trazas.size} trazas en los últimos ${op.minutos ?? 60} min`);
  // La búsqueda devuelve solo los spans que coinciden; se pide cada traza completa.
  for (const traceId of trazas.keys()) {
    const spans = await obtenerTraza(jaeger, traceId);
    const raiz = spans.find((s) => !s.parentSpanId) ?? spans[0];
    console.log(
      `- traceID ${traceId} | raíz "${raiz.nombre}" (${raiz.servicio}) | ${spans.length} spans | ${serviciosDe(spans).length} servicios: ${serviciosDe(spans).join(', ')} | ${duracionTraza(spans).toFixed(1)} ms`,
    );
    if (op.detalle) console.log(tablaSpans(spans) + '\n');
  }
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
});
