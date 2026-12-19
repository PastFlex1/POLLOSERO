# Backend separado + SQLite multi-equipo — Diseño

Fecha: 2026-12-19 · Estado: pendiente de aprobación

## Intención y porqué
Hoy todo el estado del POS (`PosState`) vive como un JSON en `localStorage` de cada navegador. Los datos se pierden al limpiar el navegador y dos cajas no pueden compartir ventas, turnos ni secuenciales. Se quiere un backend propio con SQLite como fuente de verdad, usable desde varios equipos a la vez.

## Metas
- Backend en `backend/`, proceso aparte del frontend.
- Datos en SQLite (`node:sqlite`, integrado en Node 26; sin dependencias nativas).
- Varios equipos simultáneos sin duplicar folios ni secuenciales SRI.
- Inicio de sesión por usuario; secretos (SMTP, firma, contraseña `.p12`) solo en el servidor.
- Migración de los datos existentes en `localStorage`.

## No metas
- Reescribir `App.tsx` completo ni cambiar la UI.
- Tiempo real por WebSocket (se usa consulta periódica).
- Modo sin conexión con cola de sincronización.
- Otro motor de base de datos o despliegue en la nube.

## Anti-metas
- Dos cajas con el mismo folio o secuencial SRI.
- Un equipo que borre datos de otro al guardar el "estado completo".
- Secretos viajando al navegador.

## Enfoques considerados
- **A. Sincronización por filas:** casi sin cambios en `App.tsx`, pero permite folios y secuenciales duplicados.
- **B. Servidor como única verdad:** el más sólido, pero obliga a reescribir el flujo de datos de `App.tsx`.
- **C. Mixto (elegido por el usuario):** lo que no admite choques va por transacciones del servidor; catálogo y configuración se sincronizan por versión y consulta periódica.

## Diseño (enfoque C)

### Estructura
```
backend/
  src/index.ts        entrada Express (API + sirve dist en producción)
  src/db/             conexión node:sqlite, migraciones, repositorios
  src/auth/           login, sesiones, middleware
  src/routes/         orders, credit-notes, shifts, sync, auth, sri
  src/sri/            lo actual de server/ (servicio, lookup, middleware)
```
Vite solo sirve el frontend y reenvía `/api` al backend (proxy) en desarrollo. Se eliminan `server.ts` y el montaje del middleware en `vite.config.ts`.

### Tablas reales (transaccionales)
`orders`, `order_items`, `credit_notes`, `credit_note_items`, `shifts`, `cash_movements`, `shift_closures`, `kardex`, `counters` (folio y secuenciales por establecimiento, punto de emisión y tipo de documento), `users` (con PIN/contraseña con hash), `sessions`.

### Documentos JSON versionados (sincronizados)
`products`, `categories`, `customers`, `suppliers`, `purchases`, `promotions`, `held_tickets`, `oven`, `config`. Cada uno tiene una columna `rev`. Escribir exige la `rev` conocida; si no coincide responde 409 y el cliente recarga y reaplica.

### Operaciones del servidor (transacción única)
- `POST /api/orders`: reserva folio y secuencial en `counters`, inserta la venta y sus líneas, descuenta stock y registra kardex. Devuelve la venta completa.
- `POST /api/credit-notes`: igual, con secuencial `04`.
- `POST /api/shifts/open`, `/close`, `/movements`: un solo turno abierto por caja.
- Los endpoints SRI actuales se mantienen, protegidos por sesión y con la validación ya añadida.

### Sincronización
`GET /api/sync?since=<rev>` devuelve lo cambiado. El frontend consulta cada 4 s y al recuperar el foco. `loadPosState/savePosState` se reemplazan por un cliente de API que mantiene `PosState` en memoria y aplica los cambios recibidos.

### Seguridad
- Login con usuario de `AppUser` más PIN o contraseña; sesión por token Bearer con expiración.
- Roles (`Administrador`, `Cajero`, `Cocina`, `Bodega`) restringen escritura de configuración, certificado y emisión.
- `GET /api/state` no incluye SMTP ni la contraseña del `.p12`.
- Sustituye la regla actual de "solo loopback" de `sriHttpMiddleware.ts` por la sesión.

### Migración
Al primer arranque con base vacía, el frontend ofrece "Importar datos de este navegador": envía el `localStorage` actual a `POST /api/import`, que reparte los datos en las tablas y documentos. La clave local se conserva hasta confirmar.

## Decisiones mías (a revisar)
- Autenticación con PIN/contraseña propia por usuario: lo confirmó solo el enfoque C, no este detalle.
- Consulta cada 4 s en vez de WebSocket.
- Un solo archivo `backend/data/pos.sqlite`, en modo WAL.
- Respaldo: copia diaria del archivo, configurable más adelante.

## Pendiente para el constructor
Orden de implementación (esquema y repositorios, auth, operaciones transaccionales, cliente de sincronización en el frontend, migración, retirada de `localStorage`) y pruebas de concurrencia de folios con dos clientes.
