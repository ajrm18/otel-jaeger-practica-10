#!/usr/bin/env node
// Verificación de la Práctica 10 contra un Jaeger y una Saga (local, CI o nube). PASS/FAIL por chequeo.
// Genera su propio tráfico y comprueba el CONTENIDO de las trazas, no solo que la API responda (R22):
//   1. Hay trazas de nestjs-productos-api (con span HTTP SERVER).
//   2. Los 4 servicios de la Saga aparecen en UNA sola traza.
//   3. El orden es Pedido -> Inventario -> Pago -> Notificaciones (padre-hijo y startTime).
//   4. Hay una traza de compensación con el span de Pago en ERROR (pago_fallido -> inventario_liberado).
//   5. Ningún servicio reporta como unknown_service (falta service.name).
// Uso: node scripts/verificar-trazas.mjs --jaeger <url> --pedido <url> [--productos <url base de productos-api>]
// Código de salida: 0 si todo pasa, 1 si algo falla.
import { buscarTrazas, obtenerTraza, servicios as listarServicios, serviciosDe } from './lib/jaeger.mjs';
import { analizarTrazaSaga, SERVICIOS_SAGA } from './lib/saga.mjs';

function argumentos() {
  const a = process.argv.slice(2);
  const op = {
    jaeger: process.env.JAEGER_URL ?? 'http://localhost:16686',
    pedido: process.env.PEDIDO_URL ?? 'http://localhost:3000',
    productos: process.env.PRODUCTOS_URL ?? null,
  };
  for (let i = 0; i < a.length; i++) op[a[i].replace(/^--/, '')] = a[++i];
  for (const k of ['jaeger', 'pedido', 'productos']) if (op[k]) op[k] = op[k].replace(/\/$/, '');
  return op;
}

const op = argumentos();
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resultados = [];

function registrar(numero, descripcion, ok, detalle) {
  resultados.push(ok);
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${numero}. ${descripcion}`);
  if (detalle) console.log(`       ${detalle}`);
}

async function crearPedido(forzarFalloPago) {
  const r = await fetch(`${op.pedido}/pedidos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productoId: 1, cantidad: 2, ...(forzarFalloPago ? { forzarFalloPago: true } : {}) }),
    signal: AbortSignal.timeout(90_000),
  });
  if (r.status !== 201) throw new Error(`POST /pedidos -> HTTP ${r.status}`);
  return (await r.json()).correlationId;
}

/** Busca (con reintentos: los spans llegan en lotes) la traza de "POST /pedidos" con ese correlation_id. */
async function trazaDePedido(correlationId, completa) {
  for (let intento = 0; intento < 15; intento++) {
    await esperar(4000);
    const trazas = await buscarTrazas(op.jaeger, 'nestjs-pedido-service', { minutos: 15, limite: 100, operacion: 'POST /pedidos' });
    for (const traceId of trazas.keys()) {
      const spans = await obtenerTraza(op.jaeger, traceId);
      if (!spans.some((s) => s.atributos.correlation_id === correlationId)) continue;
      const analisis = analizarTrazaSaga(spans);
      if (completa(analisis)) return { spans, analisis };
    }
  }
  return null;
}

async function main() {
  console.log(`# verificar-trazas · Jaeger ${op.jaeger} · Pedido ${op.pedido}${op.productos ? ` · productos-api ${op.productos}` : ''}`);
  console.log(`# ${new Date().toISOString()}`);

  // 1. productos-api
  try {
    if (op.productos) {
      const r = await fetch(`${op.productos}/api/v1/productos`, { signal: AbortSignal.timeout(90_000) });
      console.log(`       tráfico: GET ${op.productos}/api/v1/productos -> HTTP ${r.status}`);
    }
    let encontrada = null;
    for (let intento = 0; intento < 10 && !encontrada; intento++) {
      await esperar(op.productos ? 3000 : 0);
      const trazas = await buscarTrazas(op.jaeger, 'nestjs-productos-api', { minutos: 60, limite: 20 });
      for (const spans of trazas.values()) {
        const http = spans.find((s) => s.tipo === 'SERVER' && s.nombre.startsWith('GET /api/v1/productos'));
        if (http) encontrada = { traceId: http.traceId, nombre: http.nombre, n: trazas.size };
      }
      if (!op.productos) break;
    }
    registrar(1, 'Hay trazas de nestjs-productos-api', Boolean(encontrada),
      encontrada ? `${encontrada.n} trazas; ej. ${encontrada.traceId} con span SERVER "${encontrada.nombre}"` : 'ninguna traza con span SERVER GET /api/v1/productos');
  } catch (error) {
    registrar(1, 'Hay trazas de nestjs-productos-api', false, error.message);
  }

  // 2 y 3. Camino feliz: los 4 servicios en una traza y en orden. Si Pago falla al azar (0.4), se reintenta.
  let feliz = null;
  try {
    for (let intento = 0; intento < 6 && !feliz; intento++) {
      const cid = await crearPedido(false);
      const t = await trazaDePedido(cid, (a) => a.tipo !== 'otra');
      if (t?.analisis.tipo === 'exito') feliz = t;
      else console.log(`       ${cid}: ${t ? 'el pago falló al azar, se envía otro pedido' : 'sin traza completa todavía'}`);
    }
    const servs = feliz ? serviciosDe(feliz.spans) : [];
    const faltan = SERVICIOS_SAGA.filter((s) => !servs.includes(s));
    registrar(2, 'Los 4 servicios aparecen en una sola traza', Boolean(feliz) && faltan.length === 0,
      feliz ? `traceID ${feliz.analisis.traceId} (${feliz.analisis.correlationId}): ${feliz.spans.length} spans de ${servs.length} servicios${faltan.length ? `; faltan ${faltan.join(', ')}` : ''}` : 'no se obtuvo una traza de camino feliz');
    const orden = feliz?.analisis.servicios.join(' -> ').replace(/nestjs-|-service/g, '');
    registrar(3, 'Orden Pedido -> Inventario -> Pago -> Notificaciones (padre-hijo y startTime)',
      Boolean(feliz) && feliz.analisis.ordenCorrecto && feliz.analisis.servicios.join() === SERVICIOS_SAGA.join(),
      feliz ? `${orden}${feliz.analisis.problemas.length ? ` · problemas: ${feliz.analisis.problemas.join('; ')}` : ''}` : 'sin traza');
  } catch (error) {
    registrar(2, 'Los 4 servicios aparecen en una sola traza', false, error.message);
    registrar(3, 'Orden Pedido -> Inventario -> Pago -> Notificaciones', false, error.message);
  }

  // 4. Compensación determinista con forzarFalloPago.
  try {
    const cid = await crearPedido(true);
    const t = await trazaDePedido(cid, (a) => a.tipo === 'compensacion' && a.ordenCorrecto);
    const ok = Boolean(t) && t.analisis.pagoEstado === 'ERROR';
    registrar(4, 'Traza de compensación con ERROR en Pago (pago_fallido -> inventario_liberado)', ok,
      t ? `traceID ${t.analisis.traceId} (${cid}, forzarFalloPago): Pago ${t.analisis.pagoEstado} "${t.analisis.pagoMensaje}", ${t.spans.length} spans hasta "procesar inventario_liberado"` : `no apareció la traza completa de ${cid}`);
  } catch (error) {
    registrar(4, 'Traza de compensación con ERROR en Pago', false, error.message);
  }

  // 5. Sin unknown_service.
  try {
    const lista = await listarServicios(op.jaeger);
    const desconocidos = lista.filter((s) => s.startsWith('unknown_service'));
    const esperados = ['nestjs-productos-api', ...SERVICIOS_SAGA].filter((s) => !lista.includes(s));
    registrar(5, 'Ningún servicio reporta como unknown_service', desconocidos.length === 0 && esperados.length === 0,
      `servicios en Jaeger: ${lista.join(', ')}${desconocidos.length ? ` · desconocidos: ${desconocidos.join(', ')}` : ''}${esperados.length ? ` · faltan: ${esperados.join(', ')}` : ''}`);
  } catch (error) {
    registrar(5, 'Ningún servicio reporta como unknown_service', false, error.message);
  }

  const ok = resultados.filter(Boolean).length;
  console.log(`RESULTADO: ${ok === resultados.length ? 'PASS' : 'FAIL'} ${ok}/${resultados.length}`);
  process.exit(ok === resultados.length ? 0 : 1);
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
});
