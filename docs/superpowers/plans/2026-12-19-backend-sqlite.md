# Backend separado + SQLite multi-equipo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mover el backend a `backend/` con SQLite como fuente de verdad, de modo que varias cajas compartan datos sin duplicar folios ni secuenciales SRI.

**Architecture:** Express + `node:sqlite` en `backend/`. Lo que no admite choques (ventas, notas de crédito, turnos, contadores) va en tablas con transacciones del servidor. El catálogo y la configuración son documentos JSON con `rev`. El frontend conserva `PosState` en memoria y lo sincroniza con la API cada 4 s.

**Tech Stack:** Node 26 (`node:sqlite`, `node:test`, `node:crypto` scrypt), Express 4, TypeScript, tsx, Vite (proxy `/api`), React 19.

**Spec:** `docs/superpowers/specs/2026-12-19-backend-sqlite-design.md`

## Global Constraints

- SQLite vía `node:sqlite` (`DatabaseSync`), sin dependencias nativas; archivo `backend/data/pos.sqlite`, modo WAL.
- Backend en `backend/`; se eliminan `server.ts` y el montaje del middleware en `vite.config.ts`.
- Roles: `Administrador`, `Cajero`, `Cocina`, `Bodega`. Sesión por token Bearer con expiración.
- `GET /api/state` nunca incluye `config.admin.smtp` ni la contraseña del `.p12`.
- Escritura de documentos: exige `rev` conocida; si no coincide, responde 409.
- Sincronización por consulta cada 4 s (sin WebSocket). Sin modo sin conexión.
- Existentes que se mantienen: validación de payload SRI, límite de cuerpo de 5 MB, `SRI_VAULT_SECRET`, `SRI_FORCE_AMBIENTE`.
- Tests con `node:test` ejecutados con `npx tsx --test <archivo>`; `npx tsc --noEmit` debe pasar.

## Review Focus

- Dos peticiones simultáneas de `POST /api/orders`: folios y secuenciales distintos y consecutivos.
- Venta con stock insuficiente: responde 409 y no deja venta ni descuento a medias.
- Token vencido o sesión de un usuario desactivado: 401 en todas las rutas.
- `PUT /api/docs/:name` con `rev` vieja: 409 sin pisar los datos del otro equipo.
- Importar dos veces el `localStorage`: la segunda importación se rechaza y no duplica ventas.

---

### Task 1: Esqueleto del backend y capa de base de datos

**Files:**
- Create: `backend/src/db/connection.ts`, `backend/src/db/migrations.ts`, `backend/src/db/counters.ts`, `backend/src/db/db.test.ts`
- Modify: `package.json` (scripts `dev:api`, `dev:web`, `dev`, `start`), `.gitignore` (`backend/data/`)

**Interfaces:**
- Produces: `openDb(path?: string): DatabaseSync` (`':memory:'` en tests; aplica migraciones y WAL); `nextCounter(db: DatabaseSync, key: string, floor?: number): number` (incrementa y devuelve dentro de la transacción en curso).

- [ ] **Step 1: Test** `db.test.ts`: `openDb(':memory:')` crea las tablas `orders`, `order_items`, `credit_notes`, `credit_note_items`, `shifts`, `cash_movements`, `shift_closures`, `kardex`, `counters`, `users`, `sessions`, `docs`; `nextCounter(db,'folio')` da 1 y luego 2; con `floor=10` el siguiente es 11.
- [ ] **Step 2: Ejecutar** `npx tsx --test backend/src/db/db.test.ts`; esperado: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** migraciones versionadas con `PRAGMA user_version`. Esquema según el diseño; `docs(name TEXT PRIMARY KEY, rev INTEGER, json TEXT)`; `counters(key TEXT PRIMARY KEY, value INTEGER)`.
- [ ] **Step 4: Ejecutar el test**; esperado: PASS.
- [ ] **Step 5: Commit** `git commit -m "backend: capa SQLite y migraciones"`.

### Task 2: Mover el módulo SRI a `backend/` y servir la API

**Files:**
- Create: `backend/src/index.ts`, `backend/src/app.ts`
- Move (git mv): `server/sriElectronicService.ts`, `server/sriLookupService.ts`, `server/sriHttpMiddleware.ts` → `backend/src/sri/`
- Move: `src/utils/sriElectronicService.test.ts` y `src/utils/sriLookupService.test.ts` ajustando imports
- Delete: `server.ts`
- Modify: `vite.config.ts` (quitar plugin `sri-lookup-api`, añadir `server.proxy['/api'] = 'http://127.0.0.1:3001'`), `package.json`

**Interfaces:**
- Produces: `createApp(db: DatabaseSync): express.Express` (monta `express.json({limit:'5mb'})`, rutas y, en producción, `dist/`); la bóveda sigue en `backend/data/.sri-vault`.

- [ ] **Step 1:** `git mv` de los tres módulos y de sus tests; corregir rutas de importación y `VAULT_DIR` a `backend/data/.sri-vault`.
- [ ] **Step 2:** Implementar `createApp` y `index.ts` (puerto `API_PORT` por defecto 3001, host `HOST` por defecto `127.0.0.1`).
- [ ] **Step 3: Verificar** `npx tsx --test backend/src/sri/*.test.ts` (4 tests SRI pasan) y `npx tsc --noEmit`.
- [ ] **Step 4:** Probar manualmente `npm run dev` (API + Vite) y `GET /api/sri/certificate` vía proxy.
- [ ] **Step 5: Commit** `git commit -m "backend: separar API y mover módulo SRI"`.

### Task 3: Usuarios, PIN y sesiones

**Files:**
- Create: `backend/src/auth/passwords.ts`, `backend/src/auth/sessions.ts`, `backend/src/auth/middleware.ts`, `backend/src/routes/auth.ts`, `backend/src/auth/auth.test.ts`
- Modify: `backend/src/sri/sriHttpMiddleware.ts` (reemplazar `isAuthorized` por la sesión)

**Interfaces:**
- Produces: `hashPin(pin: string): string` y `verifyPin(pin: string, stored: string): boolean` (scrypt con sal); `createSession(db, userId: string): { token: string; expiresAt: string }`; `requireAuth(db)` y `requireRole(...roles: Role[])` como middlewares que dejan `req.user: { id: string; role: Role }`; `POST /api/auth/login {username, pin}` → `{token, user}`; `POST /api/auth/logout`; `POST /api/users/:id/pin` (solo Administrador).

- [ ] **Step 1: Tests:** login correcto devuelve token; PIN erróneo 401; usuario `active=false` 401; token vencido 401; `Cajero` recibe 403 en una ruta de `Administrador`; ruta sin token 401.
- [ ] **Step 2:** Ejecutar y ver fallar.
- [ ] **Step 3:** Implementar. Token aleatorio de 32 bytes, solo se guarda su SHA-256. Expiración 12 h. Primer arranque: si `users` está vacío, sembrar desde `config.users` con PIN inicial impreso una sola vez en consola.
- [ ] **Step 4:** Ejecutar; PASS. Rutas SRI exigen sesión (certificado y firma solo `Administrador`).
- [ ] **Step 5: Commit** `git commit -m "backend: autenticación por PIN y sesiones"`.

### Task 4: Documentos versionados y sincronización

**Files:**
- Create: `backend/src/routes/docs.ts`, `backend/src/db/docs.ts`, `backend/src/routes/docs.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `openDb`.
- Produces: `getDoc(db, name): { rev: number; value: unknown }`; `putDoc(db, name: string, value: unknown, expectedRev: number): { rev: number }` (lanza `RevConflictError`); `GET /api/sync?since=<number>` → `{ cursor: number, docs: Record<string,{rev:number,value}>, orders: Order[], creditNotes: CreditNote[], shifts: ... }`. Nombres válidos: `products, categories, customers, suppliers, purchases, promotions, heldTickets, oven, config`.

- [ ] **Step 1: Tests:** `PUT` con `rev` correcta sube la `rev`; con `rev` vieja da 409 y conserva el valor; nombre desconocido 400; `GET /api/sync?since=<cursor actual>` devuelve vacío.
- [ ] **Step 2:** Ejecutar y ver fallar.
- [ ] **Step 3:** Implementar con un contador global `change_seq` en `counters` para el cursor de sincronización; cada escritura anota `change_seq`.
- [ ] **Step 4:** Ejecutar; PASS.
- [ ] **Step 5: Commit** `git commit -m "backend: documentos versionados y sync"`.

### Task 5: Ventas y notas de crédito transaccionales

**Files:**
- Create: `backend/src/routes/orders.ts`, `backend/src/db/orders.ts`, `backend/src/routes/orders.test.ts`

**Interfaces:**
- Consumes: `nextCounter`, `getDoc/putDoc` (productos para stock), lógica de `src/utils/posLogic.ts` y `src/utils/sriConfigLogic.ts` (`formatSriDocumentNumber`, `generateSriAccessKey`), importada tal cual desde el frontend para no duplicarla.
- Produces: `createOrder(db, input: NewOrderInput, user): Order` y `createCreditNote(db, input, user): CreditNote`, cada uno en `BEGIN IMMEDIATE`; `POST /api/orders`, `POST /api/credit-notes`, `PATCH /api/orders/:id` (estado, resultado SRI), `GET /api/orders?from&to`.

- [ ] **Step 1: Tests:** dos `createOrder` seguidos dan folio 1 y 2 y secuenciales `…000000001/2`; con stock insuficiente lanza `StockError` y no deja filas ni descuento; una nota de crédito usa su propio contador `04` y referencia la venta; ventas `02` usan 7 dígitos.
- [ ] **Step 2:** Ejecutar y ver fallar.
- [ ] **Step 3:** Implementar. Clave de contador: `seq:<doc>:<estab>:<pto>:<tipo>`; el folio global es `folio`. Descuenta stock del documento `products` (subiendo su `rev`) y escribe `kardex` en la misma transacción.
- [ ] **Step 4:** Ejecutar; PASS.
- [ ] **Step 5: Commit** `git commit -m "backend: ventas y notas de crédito transaccionales"`.

### Task 6: Turnos de caja

**Files:**
- Create: `backend/src/routes/shifts.ts`, `backend/src/db/shifts.ts`, `backend/src/routes/shifts.test.ts`

**Interfaces:**
- Produces: `openShift(db, {openingCash:number}, user): CashShift`, `addCashMovement(db, shiftId, movement, user)`, `closeShift(db, shiftId, counted, user): ShiftClosure`; rutas `POST /api/shifts/open`, `/api/shifts/:id/movements`, `/api/shifts/:id/close`. Reutiliza `src/utils/cashShift.ts` para los cálculos.

- [ ] **Step 1: Tests:** abrir un segundo turno con uno abierto da 409; un movimiento en turno cerrado da 409; el cierre calcula la diferencia con `cashShift.ts` y deja el turno `closed`.
- [ ] **Step 2–4:** Ejecutar fallando, implementar, ejecutar pasando.
- [ ] **Step 5: Commit** `git commit -m "backend: turnos y movimientos de caja"`.

### Task 7: Estado completo sin secretos e importación

**Files:**
- Create: `backend/src/routes/state.ts`, `backend/src/routes/import.ts`, `backend/src/routes/state.test.ts`

**Interfaces:**
- Produces: `GET /api/state` → `{ cursor, state: PosState }` ensamblado desde tablas y documentos, con `config.admin.smtp` reemplazado por `{configured: boolean}`; `POST /api/import` (solo `Administrador`, solo si no hay ventas) que reparte un `PosState` en tablas y documentos y marca `imported=1` en `counters`.

- [ ] **Step 1: Tests:** `GET /api/state` no contiene el texto de la contraseña SMTP sembrada; importar un estado con 2 ventas crea 2 filas; la segunda importación responde 409; tras importar, `GET /api/state` devuelve las mismas ventas.
- [ ] **Step 2–4:** Fallar, implementar, pasar.
- [ ] **Step 5: Commit** `git commit -m "backend: estado sin secretos e importación"`.

### Task 8: Cliente de API y sincronización en el frontend

**Files:**
- Create: `src/api/client.ts`, `src/api/useServerState.ts`, `src/components/LoginScreen.tsx`, `src/api/client.test.ts`
- Modify: `src/App.tsx` (carga de estado, operaciones de venta, nota de crédito y turno por la API), `src/utils/storage.ts` (solo se conserva para la importación), `src/utils/sriApiClient.ts` (enviar `Authorization`)

**Interfaces:**
- Produces: `apiFetch(path, init?)` que añade el token y, ante 401, limpia la sesión; `login(username, pin)`; `useServerState(): { state: PosState | null; setDoc(name, updater): Promise<void>; createOrder(input): Promise<Order>; createCreditNote(...); openShift(...); status: 'loading'|'ready'|'error' }` con consulta cada 4 s y al evento `visibilitychange`.

- [ ] **Step 1: Test** de `apiFetch`: añade `Authorization: Bearer <token>`; con respuesta 401 llama a `onUnauthorized`; con 409 en `setDoc` recarga el documento y reintenta una vez con la `rev` nueva.
- [ ] **Step 2:** Ejecutar y ver fallar.
- [ ] **Step 3:** Implementar. En `App.tsx` reemplazar `useState(loadPosState)` y `savePosState` por `useServerState`; `handleCheckout` y la nota de crédito llaman a `createOrder` y `createCreditNote` y usan folio y número devueltos por el servidor (se eliminan los cálculos locales de folio y secuencial). Pantalla de login antes del POS; botón "Importar datos de este navegador" para el Administrador cuando la base está vacía.
- [ ] **Step 4:** `npx tsx --test src/api/client.test.ts` y `npx tsc --noEmit`; PASS.
- [ ] **Step 5: Commit** `git commit -m "frontend: cliente de API, login y sincronización"`.

### Task 9: Prueba de concurrencia y documentación de uso

**Files:**
- Create: `backend/src/concurrency.test.ts`, `README.md` (sección Ejecutar y Variables)

- [ ] **Step 1: Test:** levantar `createApp` en un puerto aleatorio con DB en memoria, iniciar sesión con dos usuarios y lanzar 20 `POST /api/orders` en paralelo; esperar 20 folios únicos y consecutivos y 20 secuenciales únicos.
- [ ] **Step 2:** Ejecutar `npx tsx --test backend/src/concurrency.test.ts`; esperado PASS (si falla, corregir el aislamiento de la transacción en Task 5).
- [ ] **Step 3:** Documentar `SRI_VAULT_SECRET`, `SRI_FORCE_AMBIENTE`, `API_PORT`, `HOST` y el respaldo del archivo `pos.sqlite`.
- [ ] **Step 4:** Verificación final: `npx tsc --noEmit` y todos los `*.test.ts` con `npx tsx --test`.
- [ ] **Step 5: Commit** `git commit -m "backend: prueba de concurrencia y documentación"`.

---

## Autorrevisión
- **Cobertura del diseño:** estructura `backend/` (T1–2), tablas y documentos (T1, T4), operaciones transaccionales (T5–6), sincronización (T4, T8), seguridad y roles (T3, T7), migración (T7–8). Respaldo diario queda fuera, como indica el diseño ("configurable más adelante").
- **Consistencia de tipos:** `createOrder`, `createCreditNote`, `openShift`, `putDoc` y `nextCounter` se usan con las mismas firmas en las tareas que los consumen.
- **Riesgo:** `App.tsx` cambia en T8; las tareas anteriores son verificables sin la UI.
