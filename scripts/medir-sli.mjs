#!/usr/bin/env node
// Paso 9: datos para el SLI/SLO de "Crear Pedido". Envía N pedidos, busca la traza de cada uno en
// Jaeger (por correlation_id) y calcula p50/p95/p99/máximo de la duración TOTAL de la traza: desde el
// span raíz "POST /pedidos" de Pedido hasta el fin del último span (Notificaciones o compensación).
// Solo recopila y tabula datos; el SLI y el SLO los redacta el estudiante.
// Uso: node scripts/medir-sli.mjs [--jaeger URL] [--pedido URL] [--n 30] [--etiqueta local] [--salida archivo.md]
import { appendFileSync } from 'node:fs';
import { buscarTrazas, obtenerTraza, percentil } from './lib/jaeger.mjs';
import { enviarPedidos } from './lib/pedidos.mjs';
import { analizarTrazaSaga } from './lib/saga.mjs';

function argumentos() {
  const a = process.argv.slice(2);
  const op = {
    jaeger: process.env.JAEGER_URL ?? 'http://localhost:16686',
    pedido: process.env.PEDIDO_URL ?? 'http://localhost:3000',
    n: 30,
    etiqueta: 'local',
    salida: null,
    pausaMs: 300,
  };
  for (let i = 0; i < a.length; i++) {
    const clave = a[i].replace(/^--/, '');
    op[clave === 'pausa-ms' ? 'pausaMs' : clave] = a[++i];
  }
  op.n = Number(op.n);
  op.pausaMs = Number(op.pausaMs);
  op.jaeger = op.jaeger.replace(/\/$/, '');
  op.pedido = op.pedido.replace(/\/$/, '');
  return op;
}

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const f = (v) => (Number.isFinite(v) ? v.toFixed(1) : '-');

function fila(nombre, valores) {
  return `| ${nombre} | ${valores.length} | ${f(percentil(valores, 50))} | ${f(percentil(valores, 95))} | ${f(percentil(valores, 99))} | ${f(Math.max(...valores))} | ${f(Math.min(...valores))} |`;
}

async function main() {
  const op = argumentos();
  const inicio = new Date();
  const creados = await enviarPedidos({ pedido: op.pedido, n: op.n, pausaMs: op.pausaMs });
  const pendientes = new Map(creados.map((p) => [p.correlationId, p]));

  // Jaeger recibe los spans en lotes (BatchSpanProcessor, ~5 s): se reintenta hasta encontrarlas todas.
  const analizadas = new Map();
  for (let intento = 0; intento < 12 && analizadas.size < pendientes.size; intento++) {
    await esperar(5000);
    const minutos = Math.ceil((Date.now() - inicio.getTime()) / 60_000) + 2;
    const trazas = await buscarTrazas(op.jaeger, 'nestjs-pedido-service', { minutos, limite: 500, operacion: 'POST /pedidos' });
    for (const traceId of trazas.keys()) {
      if ([...analizadas.values()].some((a) => a.traceId === traceId)) continue;
      const a = analizarTrazaSaga(await obtenerTraza(op.jaeger, traceId));
      if (a.correlationId && pendientes.has(a.correlationId) && a.tipo !== 'otra') analizadas.set(a.correlationId, a);
    }
  }

  const lista = [...analizadas.values()];
  const exito = lista.filter((a) => a.tipo === 'exito').map((a) => a.duracionMs);
  const compensacion = lista.filter((a) => a.tipo === 'compensacion').map((a) => a.duracionMs);
  const http = creados.map((p) => p.httpMs);

  const lineas = [
    `## Mediciones: ${op.etiqueta}`,
    '',
    `- Fecha: ${inicio.toISOString()} · Pedido: \`${op.pedido}\` · Jaeger: \`${op.jaeger}\``,
    `- Pedidos enviados: ${creados.length} (cuerpo de la guía, sin \`forzarFalloPago\`, ${op.pausaMs} ms entre pedidos) · trazas encontradas: ${lista.length} · sin traza completa: ${creados.length - lista.length}`,
    `- Estado final según Pedido: ${creados.filter((p) => p.estadoFinal === 'Creado').length} Creado, ${creados.filter((p) => p.estadoFinal === 'Cancelado').length} Cancelado`,
    `- Cadena padre-hijo correcta en ${lista.filter((a) => a.ordenCorrecto).length} de ${lista.length} trazas`,
    '',
    'Duración total de la traza "Crear Pedido" (ms), percentiles por el método del rango más cercano:',
    '',
    '| Caso | n | p50 | p95 | p99 | máximo | mínimo |',
    '|---|---|---|---|---|---|---|',
    fila('Éxito (hasta Notificaciones)', exito),
    fila('Compensación (hasta inventario_liberado en Pedido)', compensacion),
    fila('Todas', [...exito, ...compensacion]),
    '',
    'Como referencia, tiempo de respuesta HTTP de `POST /pedidos` visto por el cliente (ms):',
    '',
    '| Caso | n | p50 | p95 | p99 | máximo | mínimo |',
    '|---|---|---|---|---|---|---|',
    fila('POST /pedidos (201)', http),
    '',
    '<details><summary>Datos crudos (traceID, tipo, duración)</summary>',
    '',
    '| traceID | correlation_id | tipo | duración total (ms) | spans | cadena padre-hijo |',
    '|---|---|---|---|---|---|',
    ...lista.map((a) => `| \`${a.traceId}\` | ${a.correlationId} | ${a.tipo} | ${f(a.duracionMs)} | ${a.spans} | ${a.ordenCorrecto ? 'OK' : a.problemas.join('; ')} |`),
    '',
    '</details>',
    '',
  ];
  const texto = lineas.join('\n');
  console.log(texto);
  if (op.salida) appendFileSync(op.salida, texto + '\n');
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
});
