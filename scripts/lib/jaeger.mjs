// Cliente mínimo de la API HTTP v3 de Jaeger (Jaeger 2.x ya no tiene /api/traces?service=).
// Respuestas en formato OTLP JSON: { result: { resourceSpans: [...] } }.
// Solo usa fetch de Node (sin curl: en este equipo Kaspersky rompe el TLS de curl, R25).

const TIMEOUT_MS = Number(process.env.JAEGER_TIMEOUT_MS ?? 90_000);

function cabeceras() {
  // Opcional: token para un Jaeger protegido también en la lectura (no es el caso de la UI pública).
  return process.env.JAEGER_QUERY_TOKEN ? { 'x-otlp-token': process.env.JAEGER_QUERY_TOKEN } : {};
}

export async function obtenerJson(url) {
  const respuesta = await fetch(url, { headers: cabeceras(), signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (respuesta.status === 404) return null;
  if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status} en ${url}`);
  const texto = await respuesta.text();
  try {
    return JSON.parse(texto);
  } catch {
    throw new Error(`Respuesta no JSON en ${url}: ${texto.slice(0, 120)}`);
  }
}

export async function servicios(jaegerUrl) {
  const json = await obtenerJson(`${jaegerUrl}/api/v3/services`);
  return json?.services ?? [];
}

/** Trazas de un servicio en los últimos `minutos` (máximo `limite`). Devuelve un Map traceId -> spans. */
export async function buscarTrazas(jaegerUrl, servicio, { minutos = 60, limite = 200, operacion } = {}) {
  const ahora = Date.now();
  const params = new URLSearchParams({
    'query.service_name': servicio,
    'query.start_time_min': new Date(ahora - minutos * 60_000).toISOString(),
    'query.start_time_max': new Date(ahora + 60_000).toISOString(),
    'query.search_depth': String(limite),
  });
  if (operacion) params.set('query.operation_name', operacion);
  const json = await obtenerJson(`${jaegerUrl}/api/v3/traces?${params}`);
  return agruparPorTraza(aplanar(json));
}

/** Traza completa (spans de todos los servicios) por su id. */
export async function obtenerTraza(jaegerUrl, traceId) {
  const json = await obtenerJson(`${jaegerUrl}/api/v3/traces/${traceId}`);
  return aplanar(json);
}

function valorAtributo(v) {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('intValue' in v) return Number(v.intValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('boolValue' in v) return v.boolValue;
  return JSON.stringify(v);
}

function atributos(lista = []) {
  return Object.fromEntries(lista.map((a) => [a.key, valorAtributo(a.value)]));
}

const TIPOS = { 1: 'INTERNAL', 2: 'SERVER', 3: 'CLIENT', 4: 'PRODUCER', 5: 'CONSUMER' };
const ESTADOS = { 0: 'UNSET', 1: 'OK', 2: 'ERROR' };

function normalizarTipo(kind) {
  if (typeof kind === 'number') return TIPOS[kind] ?? String(kind);
  return String(kind ?? '').replace('SPAN_KIND_', '') || 'UNSPECIFIED';
}

function normalizarEstado(status) {
  const code = status?.code;
  if (typeof code === 'number') return ESTADOS[code] ?? String(code);
  return String(code ?? 'UNSET').replace('STATUS_CODE_', '');
}

/** OTLP JSON -> lista plana de spans con el servicio de su resource. */
export function aplanar(json) {
  const resourceSpans = json?.result?.resourceSpans ?? json?.resourceSpans ?? [];
  const spans = [];
  for (const rs of resourceSpans) {
    const servicio = atributos(rs.resource?.attributes)['service.name'] ?? 'desconocido';
    for (const ss of rs.scopeSpans ?? []) {
      for (const s of ss.spans ?? []) {
        const inicio = BigInt(s.startTimeUnixNano);
        const fin = BigInt(s.endTimeUnixNano);
        spans.push({
          traceId: s.traceId,
          spanId: s.spanId,
          parentSpanId: s.parentSpanId || null,
          servicio,
          nombre: s.name,
          tipo: normalizarTipo(s.kind),
          estado: normalizarEstado(s.status),
          mensajeEstado: s.status?.message ?? '',
          inicioNs: inicio,
          finNs: fin,
          duracionMs: Number(fin - inicio) / 1e6,
          atributos: atributos(s.attributes),
          eventos: (s.events ?? []).map((e) => e.name),
          scope: ss.scope?.name ?? '',
        });
      }
    }
  }
  return spans;
}

export function agruparPorTraza(spans) {
  const trazas = new Map();
  for (const s of spans) {
    if (!trazas.has(s.traceId)) trazas.set(s.traceId, []);
    trazas.get(s.traceId).push(s);
  }
  for (const lista of trazas.values()) lista.sort((a, b) => (a.inicioNs < b.inicioNs ? -1 : 1));
  return trazas;
}

export function serviciosDe(spans) {
  return [...new Set(spans.map((s) => s.servicio))];
}

/** Duración total de la traza: del inicio más temprano al fin más tardío (ms). */
export function duracionTraza(spans) {
  const inicio = spans.reduce((m, s) => (s.inicioNs < m ? s.inicioNs : m), spans[0].inicioNs);
  const fin = spans.reduce((m, s) => (s.finNs > m ? s.finNs : m), spans[0].finNs);
  return Number(fin - inicio) / 1e6;
}

/** Profundidad de cada span en el árbol padre-hijo (raíz = 0; -1 si el padre no está). */
export function profundidades(spans) {
  const porId = new Map(spans.map((s) => [s.spanId, s]));
  const memo = new Map();
  const prof = (s, visitados = new Set()) => {
    if (memo.has(s.spanId)) return memo.get(s.spanId);
    if (!s.parentSpanId) return 0;
    const padre = porId.get(s.parentSpanId);
    if (!padre || visitados.has(s.spanId)) return -1;
    visitados.add(s.spanId);
    const p = prof(padre, visitados);
    const r = p < 0 ? -1 : p + 1;
    memo.set(s.spanId, r);
    return r;
  };
  return new Map(spans.map((s) => [s.spanId, prof(s)]));
}

/** Tabla de texto con los spans de una traza (para las evidencias). */
export function tablaSpans(spans) {
  const t0 = spans.reduce((m, s) => (s.inicioNs < m ? s.inicioNs : m), spans[0].inicioNs);
  const prof = profundidades(spans);
  const filas = spans.map((s) => {
    const sangria = '  '.repeat(Math.max(0, prof.get(s.spanId)));
    const inicioRel = (Number(s.inicioNs - t0) / 1e6).toFixed(1);
    return `${String(inicioRel).padStart(8)} ms  ${s.duracionMs.toFixed(1).padStart(8)} ms  ${s.estado.padEnd(5)}  ${s.tipo.padEnd(8)}  ${s.servicio.padEnd(30)}  ${sangria}${s.nombre}`;
  });
  return ['  inicio      duración  estado tipo      servicio                        span', ...filas].join('\n');
}

export function percentil(valores, p) {
  if (valores.length === 0) return NaN;
  const ordenados = [...valores].sort((a, b) => a - b);
  // Método del rango más cercano (nearest-rank).
  const rango = Math.ceil((p / 100) * ordenados.length);
  return ordenados[Math.min(ordenados.length, Math.max(1, rango)) - 1];
}
