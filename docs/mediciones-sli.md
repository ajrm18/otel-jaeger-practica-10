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

## Mediciones: nube (Render free, Oregon · CloudAMQP practica-10 · Jaeger 2.23.0 en memoria)

- Fecha: 2026-11-30T05:04:22.104Z · Pedido: `https://ajrm18-p10-pedido.onrender.com` · Jaeger: `https://ajrm18-p10-jaeger.onrender.com`
- Pedidos enviados: 30 (cuerpo de la guía, sin `forzarFalloPago`, 300 ms entre pedidos) · trazas encontradas: 30 · sin traza completa: 0
- Estado final según Pedido: 17 Creado, 13 Cancelado
- Cadena padre-hijo correcta en 30 de 30 trazas

Duración total de la traza "Crear Pedido" (ms), percentiles por el método del rango más cercano:

| Caso | n | p50 | p95 | p99 | máximo | mínimo |
|---|---|---|---|---|---|---|
| Éxito (hasta Notificaciones) | 17 | 12.2 | 21.1 | 21.1 | 21.1 | 10.1 |
| Compensación (hasta inventario_liberado en Pedido) | 13 | 14.1 | 23.1 | 23.1 | 23.1 | 11.1 |
| Todas | 30 | 13.1 | 21.1 | 23.1 | 23.1 | 10.1 |

Como referencia, tiempo de respuesta HTTP de `POST /pedidos` visto por el cliente (ms):

| Caso | n | p50 | p95 | p99 | máximo | mínimo |
|---|---|---|---|---|---|---|
| POST /pedidos (201) | 30 | 167.0 | 405.0 | 463.0 | 463.0 | 151.0 |

<details><summary>Datos crudos (traceID, tipo, duración)</summary>

| traceID | correlation_id | tipo | duración total (ms) | spans | cadena padre-hijo |
|---|---|---|---|---|---|
| `07b9d0141cd98cd0d05439961e5a29a5` | cid-226d58c7 | exito | 21.1 | 8 | OK |
| `cd61d16bfc1294107ad14097ccb0b694` | cid-c7864722 | compensacion | 13.2 | 10 | OK |
| `c31959db01b1d08b799b3b7634fce099` | cid-e2f39d31 | exito | 12.2 | 8 | OK |
| `b88cee6cf04b45e4abb8d7c64a02dc23` | cid-d1ece29d | exito | 10.1 | 8 | OK |
| `9e9b4cd4290f0e1170053d8f3d904ec9` | cid-150cf7a8 | exito | 10.1 | 8 | OK |
| `07effc3fd647bd142bdce9f467452535` | cid-dba46f46 | compensacion | 11.1 | 10 | OK |
| `b264277ba239c0edadf5fd7bc8708f8f` | cid-a63d50ab | exito | 10.1 | 8 | OK |
| `5b190c7d2dbbe692d513dd474300cd77` | cid-61010c31 | compensacion | 23.1 | 10 | OK |
| `a20f55b9869a6d8d5f22b0f7f3435855` | cid-9b0a4cce | exito | 10.2 | 8 | OK |
| `45eca3e3fac156c10fc433617a36fd1e` | cid-8008bf50 | exito | 11.1 | 8 | OK |
| `9274e752142fb8c1f39a0ceb497bd55d` | cid-5ebf0d46 | exito | 10.1 | 8 | OK |
| `15c4b78ce8a645ece5914631251e5450` | cid-812dabe3 | exito | 14.4 | 8 | OK |
| `c0666f531013e6efe2f3426530838784` | cid-ef60767b | compensacion | 13.2 | 10 | OK |
| `772c74bd66d391a9ee9805fe5cc20da9` | cid-07b11296 | exito | 12.2 | 8 | OK |
| `2cb938604c730849dcab6b788146fa23` | cid-ddaf2590 | exito | 13.2 | 8 | OK |
| `b235508c84390af7c19631ef0aab6a9e` | cid-e858dd73 | compensacion | 14.2 | 10 | OK |
| `b329f7d8d26e150692264be6416db402` | cid-a4ca77f1 | compensacion | 12.1 | 10 | OK |
| `dcb944c7a19b39432c8d56a32f76c144` | cid-80da6843 | compensacion | 16.2 | 10 | OK |
| `dbf8fe2dcae270078480052b75254e76` | cid-d48fec29 | exito | 10.1 | 8 | OK |
| `c590b3579a8298170669ccb2c82704a9` | cid-d5d2f1ba | compensacion | 14.1 | 10 | OK |
| `a5f92917d57f174af0816f00057f5c41` | cid-6b187cce | compensacion | 12.1 | 10 | OK |
| `11f410fd128d6eeac870399673b8bd52` | cid-eaac2ba0 | exito | 13.2 | 8 | OK |
| `dbb238a4ce1d50450f8b5e345a158537` | cid-aa7f7f45 | compensacion | 14.1 | 10 | OK |
| `22a93d600a5aa9cf10871e7026ea9e78` | cid-5f87b501 | compensacion | 14.2 | 10 | OK |
| `decc2a7bcd594dd90d68503d46df910d` | cid-ff807db6 | compensacion | 13.1 | 10 | OK |
| `f5cfdaf32cb8f6131c5a258aed4935bb` | cid-742e906a | exito | 13.1 | 8 | OK |
| `75c1145d4e97f466f7612e8b194e4541` | cid-e49f887b | exito | 13.2 | 8 | OK |
| `6343eec4ad9ec48c52bed938957946d4` | cid-e71eeae5 | exito | 11.3 | 8 | OK |
| `48ce19feba2fff449bbe2ad2e034bb83` | cid-7ddbed07 | exito | 12.2 | 8 | OK |
| `b9b9b674706a854d7bfa6f64a16daf55` | cid-bf2ffcf7 | compensacion | 14.2 | 10 | OK |

</details>

