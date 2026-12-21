import { KeyRound, LogIn, User } from 'lucide-react';
import { APP_LOGO_URL, APP_NAME, APP_TAGLINE } from '../brand';
import { useState } from 'react';
import { ApiError, login, type Session } from '../api/client';

interface LoginScreenProps {
  onLoggedIn: (session: Session) => void;
}

function loginErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Usuario o PIN incorrectos.';
    if (err.status === 429) return 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.';
    if (err.status === 400) return 'Ingresa tu usuario y PIN.';
    if (err.status === 0) return 'No se pudo conectar con el servidor. Verifica que esté encendido.';
    return err.message;
  }
  return 'No se pudo iniciar sesión.';
}

export function LoginScreen({ onLoggedIn }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !pin) {
      setError('Ingresa tu usuario y PIN.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const session = await login(username.trim(), pin);
      onLoggedIn(session);
    } catch (err) {
      setError(loginErrorMessage(err));
      setPin('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F4F5F7] text-[#18181B] flex flex-col">
      <header className="bg-[#F26B21] text-white shadow-xs">
        <div className="w-full px-5 h-14 flex items-center gap-2">
          <img src={APP_LOGO_URL} alt="" className="w-9 h-9 rounded-full ring-2 ring-white/70 bg-white" />
          <span className="font-display text-sm sm:text-base font-bold tracking-tight">
            {APP_NAME} <span className="font-semibold">· {APP_TAGLINE}</span>
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-sm bg-white border border-[#E5E7EB] rounded-2xl shadow-sm p-6 space-y-5"
          aria-labelledby="login-title"
        >
          <img
            src={APP_LOGO_URL}
            alt={`${APP_NAME} – Sabor Único`}
            className="w-28 h-28 mx-auto rounded-full shadow-md"
          />
          <div className="space-y-1">
            <h1 id="login-title" className="font-display text-xl font-bold tracking-tight">
              Iniciar sesión
            </h1>
            <p className="text-xs text-[#6B7280]">Ingresa tu usuario y PIN para abrir la caja.</p>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#374151]">Usuario</span>
            <span className="relative block">
              <User className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                autoComplete="username"
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={64}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#D1D5DB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26B21]/40 focus:border-[#F26B21]"
              />
            </span>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#374151]">PIN</span>
            <span className="relative block">
              <KeyRound className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                maxLength={8}
                className="w-full pl-9 pr-3 py-2.5 text-sm font-mono tracking-widest border border-[#D1D5DB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26B21]/40 focus:border-[#F26B21]"
              />
            </span>
          </label>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#B91C1C] bg-[#FEE2E2] border border-[#FECACA] rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-bold text-white bg-[#F26B21] hover:bg-[#EA580C] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'Ingresando…' : 'Ingresar'}</span>
          </button>
        </form>
      </main>
    </div>
  );
}
