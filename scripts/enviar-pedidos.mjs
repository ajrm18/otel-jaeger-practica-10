#!/usr/bin/env node
// Envía N pedidos (mismo cuerpo que el curl de la guía) y muestra el estado final de cada uno.
// Uso: node scripts/enviar-pedidos.mjs [--pedido http://localhost:3000] [--n 10] [--forzar-fallo] [--pausa-ms 300]
// Sin dependencias: fetch de Node (en este equipo curl no completa TLS por Kaspersky, R25).
import { enviarPedidos } from './lib/pedidos.mjs';

function argumentos() {
  const args = process.argv.slice(2);
  const op = { pedido: process.env.PEDIDO_URL ?? 'http://localhost:3000', n: 10, pausaMs: 300, forzarFallo: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--forzar-fallo') op.forzarFallo = true;
    else if (a === '--pedido') op.pedido = args[++i];
    else if (a === '--n') op.n = Number(args[++i]);
    else if (a === '--pausa-ms') op.pausaMs = Number(args[++i]);
  }
  op.pedido = op.pedido.replace(/\/$/, '');
  return op;
}

const op = argumentos();
enviarPedidos(op)
  .then((creados) => {
    for (const p of creados) {
      console.log(`pedido ${p.id} ${p.correlationId} -> 201 en ${p.httpMs} ms · estado final: ${p.estadoFinal}`);
    }
    const cancelados = creados.filter((p) => p.estadoFinal === 'Cancelado').length;
    console.log(`Total ${creados.length}: ${creados.length - cancelados} siguen Creado (camino feliz) y ${cancelados} Cancelado (compensación)`);
  })
  .catch((error) => {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  });
