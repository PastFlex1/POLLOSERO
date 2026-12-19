import type { AppUser } from '../types/pos';

/** Clave de localStorage con la sesión actual ({ token, user, expiresAt }). */
export const SESSION_KEY = 'brasa_real_session';

export type Role = AppUser['role'];

export interface SessionUser {
  id: string;
  username: string | null;
  name: string;
  email: string | null;
  role: Role;
  active: boolean;
}

export interface Session {
  token: string;
  user: SessionUser;
  expiresAt: string;
}

/** Error HTTP de la API con el mensaje que devolvió el servidor. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ApiClientOptions {
  fetchImpl?: typeof fetch;
  storage?: StorageLike | null;
  onUnauthorized?: () => void;
}

function defaultMessage(status: number): string {
  if (status === 401) return 'Sesión vencida. Vuelva a ingresar.';
  if (status === 403) return 'Permiso denegado';
  if (status === 404) return 'No encontrado';
  if (status === 409) return 'El dato fue modificado por otro equipo';
  if (status === 429) return 'Demasiados intentos. Intente de nuevo en unos minutos';
  if (status >= 500) return 'Error interno del servidor';
  return `Error ${status}`;
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export function createApiClient(opts: ApiClientOptions = {}) {
  const storage = opts.storage ?? null;
  let onUnauthorized = opts.onUnauthorized;
  const doFetch: typeof fetch = (input, init) => (opts.fetchImpl ?? globalThis.fetch)(input, init);

  function clearSession(): void {
    try {
      storage?.removeItem(SESSION_KEY);
    } catch {
      // almacenamiento no disponible
    }
  }

  function setSession(session: Session): void {
    try {
      storage?.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // almacenamiento no disponible
    }
  }

  function getSession(): Session | null {
    try {
      const raw = storage?.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Session;
      if (!s || typeof s.token !== 'string' || !s.user) return null;
      if (s.expiresAt && Date.parse(s.expiresAt) <= Date.now()) {
        clearSession();
        return null;
      }
      return s;
    } catch {
      return null;
    }
  }

  /**
   * fetch con el token Bearer, solo hacia rutas propias `/api/...` (el token nunca sale a otro origen).
   * Ante 401 limpia la sesión y avisa a onUnauthorized, salvo que la sesión ya haya cambiado
   * (un 401 de una petición hecha con un token anterior no cierra la sesión nueva).
   */
  async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    if (typeof path !== 'string' || !path.startsWith('/api/')) {
      throw new Error(`apiFetch solo admite rutas /api/ (recibió "${String(path)}")`);
    }
    const headers = new Headers(init.headers);
    const sentToken = getSession()?.token ?? null;
    if (sentToken) headers.set('Authorization', `Bearer ${sentToken}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    const res = await doFetch(path, { ...init, headers });
    if (res.status === 401) {
      const current = getSession()?.token ?? null;
      if (current === sentToken) {
        clearSession();
        onUnauthorized?.();
      }
    }
    return res;
  }

  /** apiFetch + JSON; lanza ApiError si la respuesta no es 2xx. */
  async function apiJson<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await apiFetch(path, init);
    const body = await readJson(res);
    if (!res.ok) throw new ApiError(res.status, body?.error || defaultMessage(res.status), body);
    return body as T;
  }

  async function login(username: string, pin: string): Promise<Session> {
    let res: Response;
    try {
      res = await doFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, pin }),
      });
    } catch {
      throw new ApiError(0, 'No se pudo conectar con el servidor');
    }
    const body = await readJson(res);
    if (!res.ok) {
      const msg =
        res.status === 401 ? body?.error || 'Usuario o PIN incorrectos' : body?.error || defaultMessage(res.status);
      throw new ApiError(res.status, msg, body);
    }
    const session: Session = { token: body.token, user: body.user, expiresAt: body.expiresAt };
    setSession(session);
    return session;
  }

  async function logout(): Promise<void> {
    try {
      if (getSession()) await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // aunque falle la red, la sesión local se cierra
    } finally {
      clearSession();
    }
  }

  /**
   * PUT /api/docs/:name con la rev conocida. Ante 409 recarga el documento, aplica
   * `rebase` al valor del servidor y reintenta una sola vez con la rev nueva.
   */
  async function saveDoc(
    name: string,
    rev: number,
    value: unknown,
    rebase: (serverValue: unknown) => unknown,
  ): Promise<{ rev: number; value: unknown }> {
    const put = (v: unknown, r: number) =>
      apiJson<{ rev: number }>(`/api/docs/${name}`, { method: 'PUT', body: JSON.stringify({ value: v, rev: r }) });
    try {
      const out = await put(value, rev);
      return { rev: out.rev, value };
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 409) throw err;
    }
    const fresh = await apiJson<{ rev: number; value: unknown }>(`/api/docs/${name}`);
    const rebased = rebase(fresh.value);
    const out = await put(rebased, fresh.rev);
    return { rev: out.rev, value: rebased };
  }

  return {
    apiFetch,
    apiJson,
    login,
    logout,
    saveDoc,
    getSession,
    setSession,
    clearSession,
    setUnauthorizedHandler(fn: (() => void) | undefined) {
      onUnauthorized = fn;
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

const browserStorage: StorageLike | null = (() => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
})();

/** Cliente único de la aplicación (sesión en localStorage). */
export const api = createApiClient({ storage: browserStorage });
export const apiFetch = api.apiFetch;
export const apiJson = api.apiJson;
export const login = api.login;
export const logout = api.logout;
