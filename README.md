# Brasa Real POS

Punto de venta (React + Vite) con backend Express y base de datos SQLite (`node:sqlite`, Node 26 o superior).
El servidor (`backend/`) es la fuente de verdad: varias cajas comparten ventas, turnos, catálogo y secuenciales SRI sin duplicar folios.

## Ejecutar

**Desarrollo**

```bash
npm install
npm run dev
```

Levanta la web en http://localhost:3000 (Vite) y la API en http://127.0.0.1:3001; Vite reenvía `/api` a la API.

**Producción**

```bash
npm run build   # genera dist/
npm start       # API en el puerto 3001; si existe dist/, también sirve la web
```

**Primer arranque.** Con la base vacía se crean los usuarios iniciales (los de la configuración o, si no hay, el usuario `admin`). El PIN inicial del Administrador se imprime **una sola vez** en la consola de la API (`[auth] PIN inicial del Administrador ...`); anótelo, no se vuelve a mostrar.

**Recuperar el PIN de un usuario (p. ej. el Administrador).** En el equipo donde corre la API ejecute:

```bash
npm run reset-pin -- admin
```

Asigna un PIN nuevo aleatorio de 6 dígitos al usuario indicado, lo imprime **una sola vez** y cierra sus sesiones abiertas; no cambia su rol ni si está activo. Usa la misma base que la API (respeta `DB_PATH`).

**Migrar datos de un navegador anterior.** Ingrese como Administrador desde el navegador que tenía los datos y pulse **Importar datos de este navegador** (aviso naranja que aparece arriba mientras el servidor no tenga ventas). La importación se puede hacer una sola vez; los usuarios importados quedan sin PIN.

**Asignar PIN.** Ingrese como Administrador, vaya a Configuración > Usuarios y pulse **Asignar PIN** junto al usuario (4 a 8 dígitos, con confirmación). Un usuario sin PIN no puede iniciar sesión. Los usuarios nuevos creados en Configuración se registran en el servidor al guardar y reciben su PIN igual.

## Variables

| Variable | Descripción | Valor por defecto |
| --- | --- | --- |
| `API_PORT` | Puerto de la API; `npm run dev` también lo usa para el proxy de Vite (`/api`) | `3001` |
| `HOST` | Interfaz donde escucha la API (use `0.0.0.0` para que otras cajas de la red se conecten) | `127.0.0.1` |
| `WEB_PORT` | Puerto de la web en `npm run dev` | `3000` |
| `SRI_VAULT_SECRET` | Secreto (mínimo 16 caracteres) con el que se cifra la bóveda del certificado `.p12`. Recomendado en producción; si falta, la clave se guarda en un archivo local | sin definir |
| `SRI_FORCE_AMBIENTE` | `1` (pruebas) o `2` (producción): el servidor rechaza emitir en el otro ambiente | sin definir |
| `DB_PATH` | Ruta del archivo SQLite (útil para pruebas o para guardarlo en otra unidad) | `backend/data/pos.sqlite` |
| `SERVE_STATIC` | `0` desactiva servir `dist/` desde la API | activo si existe `dist/` |

## Respaldo de la base de datos

Los datos están en `backend/data/pos.sqlite` y usan modo WAL, por lo que junto al archivo pueden existir `pos.sqlite-wal` y `pos.sqlite-shm`.

- **Con el servidor detenido:** copie `backend/data/pos.sqlite` (y, si existen, `pos.sqlite-wal` y `pos.sqlite-shm`; al detenerse limpiamente se integran en el archivo principal).
- **Con el servidor en marcha:** use la herramienta `sqlite3`:

  ```bash
  sqlite3 backend/data/pos.sqlite ".backup 'respaldo.sqlite'"
  ```

  No copie solo el `.sqlite` mientras el servidor corre: podría omitir cambios que aún están en el `-wal`.

Para restaurar, detenga el servidor y reemplace `pos.sqlite` (eliminando los `-wal` y `-shm` viejos).

## Pruebas

```bash
npx tsc --noEmit
npx tsx --test "backend/src/**/*.test.ts"
```
