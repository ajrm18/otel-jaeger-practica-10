# Mediciones para el SLI/SLO de "Crear Pedido" (Paso 9)

Datos recopilados con `scripts/medir-sli.mjs` a partir de las trazas reales de Jaeger (API v3). La duración total de una traza va desde el inicio del span raíz `POST /pedidos` (Pedido) hasta el fin del último span: `procesar pago_procesado` (Notificaciones) en el camino feliz o `procesar inventario_liberado` (Pedido) en la compensación.

**El SLI y el SLO no se proponen aquí: los redacta Anthony en `BITACORA.md` a partir de estas tablas.**

## Mediciones: local (Windows 10, Docker: RabbitMQ 3 y Jaeger 2.23.0)

- Fecha: 2026-11-30T00:48:56.574Z · Pedido: `http://localhost:3000` · Jaeger: `http://localhost:16686`
- Pedidos enviados: 30 (cuerpo de la guía, sin `forzarFalloPago`, 300 ms entre pedidos) · trazas encontradas: 30 · sin traza completa: 0
- Estado final según Pedido: 20 Creado, 10 Cancelado
- Cadena padre-hijo correcta en 30 de 30 trazas

Duración total de la traza "Crear Pedido" (ms), percentiles por el método del rango más cercano:

| Caso | n | p50 | p95 | p99 | máximo | mínimo |
|---|---|---|---|---|---|---|
| Éxito (hasta Notificaciones) | 20 | 14.4 | 177.3 | 393.3 | 393.3 | 11.2 |
| Compensación (hasta inventario_liberado en Pedido) | 10 | 15.2 | 184.7 | 184.7 | 184.7 | 14.3 |
| Todas | 30 | 15.2 | 184.7 | 393.3 | 393.3 | 11.2 |

Como referencia, tiempo de respuesta HTTP de `POST /pedidos` visto por el cliente (ms):

| Caso | n | p50 | p95 | p99 | máximo | mínimo |
|---|---|---|---|---|---|---|
| POST /pedidos (201) | 30 | 5.0 | 39.0 | 285.0 | 285.0 | 3.0 |

<details><summary>Datos crudos (traceID, tipo, duración)</summary>

| traceID | correlation_id | tipo | duración total (ms) | spans | cadena padre-hijo |
|---|---|---|---|---|---|
| `f5c0636b5f407ac3bddb2059a924fc73` | cid-a2c64874 | compensacion | 14.3 | 10 | OK |
| `55b6447119e0a5769ee7dfda0ca8e6f0` | cid-d05ac3ff | exito | 12.4 | 8 | OK |
| `7697cc6695c1efffae9ee81f49fe6e56` | cid-8b900c62 | exito | 11.2 | 8 | OK |
| `4ae6a5714240c6ad5b9f1f08a3db5b59` | cid-8c9b7af8 | exito | 177.3 | 8 | OK |
| `7cd3143d3fd3c41da8402334b3bbeb66` | cid-19bb64c8 | exito | 12.3 | 8 | OK |
| `29b7ce8ba8e4a10824e7df37c0aef869` | cid-a7a37578 | compensacion | 14.3 | 10 | OK |
| `293045a684d4cdd48ac4c5d5784f74f2` | cid-2f6a6ca1 | exito | 11.3 | 8 | OK |
| `9555d92bf36734d541ed60471f0a605e` | cid-b4646a99 | compensacion | 15.2 | 10 | OK |
| `5d2e1f749f25c5aba0b9bebf0158e1ff` | cid-9143efb2 | exito | 16.3 | 8 | OK |
| `3e3f98d103d806b09aa406650ef57905` | cid-44228d72 | exito | 16.3 | 8 | OK |
| `4043068e5827f8ae06c0dae1c4dc31fc` | cid-2826c924 | compensacion | 14.3 | 10 | OK |
| `1265e996a997ae7df31915c6f4102b4b` | cid-ff0e3110 | exito | 167.2 | 8 | OK |
| `6c4ccbeaab441ea2f78a296ef6950633` | cid-ff49eded | compensacion | 15.2 | 10 | OK |
| `b74ffbb5095b14c6cb6d6ef257aed432` | cid-397cb52b | exito | 12.2 | 8 | OK |
| `e76a5d06bf0a196eedeeded3cec8c4c0` | cid-46b58b2e | exito | 27.4 | 8 | OK |
| `dd996c42da90505180b85302c3c4e5c6` | cid-3c8e2eeb | exito | 11.4 | 8 | OK |
| `e38235c359bcba6b4860eb68edd85bfd` | cid-0a846bc4 | exito | 393.3 | 8 | OK |
| `478d6a90c32ee7743203b8b4335c3886` | cid-4fb1d537 | exito | 17.4 | 8 | OK |
| `a48d610fae437f6394673325a578d17e` | cid-9bd164ba | compensacion | 19.2 | 10 | OK |
| `a06fd9e64c8e06c9b012de08da3198d2` | cid-2316b429 | compensacion | 184.7 | 10 | OK |
| `828d69f98308a4ec47bb5785fc7e486f` | cid-55b7d11d | exito | 18.3 | 8 | OK |
| `f315af0ef6731b152e7a74451ba5b4b6` | cid-abc6e020 | exito | 12.3 | 8 | OK |
| `b28fbc4184d185a0fd335bb628e5ad61` | cid-fb45a78e | compensacion | 92.2 | 10 | OK |
| `e0f5cdbc97739b501e5c2fcfa9d22835` | cid-92f8812d | exito | 11.2 | 8 | OK |
| `9d4ef67c30997555e397d69af1a7dd71` | cid-b9a3ccc3 | compensacion | 15.2 | 10 | OK |
| `269de7de1f09d7bcca3ccfdc06fa3347` | cid-2c390faf | exito | 13.3 | 8 | OK |
| `dccc4ccbca8bdbefbc4f3c9cc863f255` | cid-a2f7240e | exito | 59.3 | 8 | OK |
| `ae21e2b0c3ed6c797637404e4f45e2ca` | cid-41bb7919 | exito | 14.4 | 8 | OK |
| `10638e5e0eb724c6d6a7ef900912557e` | cid-523a94ae | compensacion | 16.2 | 10 | OK |
| `7c89ab3bc4906145228765b6872e6a4b` | cid-9f2b0ebd | exito | 15.5 | 8 | OK |

</details>

