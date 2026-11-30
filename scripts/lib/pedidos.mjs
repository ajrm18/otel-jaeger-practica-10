// Envío de pedidos a la Saga (mismo cuerpo que el curl de la guía) y estado final de cada uno.
// Solo usa fetch de Node (en este equipo curl no completa TLS por Kaspersky, R25).

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function enviarPedidos({ pedido, n, pausaMs = 300, forzarFallo = false }) {
  const creados = [];
  for (let i = 0; i < n; i++) {
    const cuerpo = { productoId: 1, cantidad: 2, ...(forzarFallo ? { forzarFalloPago: true } : {}) };
    const inicio = Date.now();
    const respuesta = await fetch(`${pedido}/pedidos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(90_000),
    });
    const json = await respuesta.json();
    if (respuesta.status !== 201) throw new Error(`POST /pedidos -> HTTP ${respuesta.status}: ${JSON.stringify(json)}`);
    creados.push({ ...json, httpMs: Date.now() - inicio });
    await esperar(pausaMs);
  }
  // Tiempo para que la Saga termine (camino feliz o compensación).
  await esperar(4000);
  for (const p of creados) {
    const r = await fetch(`${pedido}/pedidos/${p.id}`, { signal: AbortSignal.timeout(30_000) });
    p.estadoFinal = r.ok ? (await r.json()).estado : `HTTP ${r.status}`;
  }
  return creados;
}
