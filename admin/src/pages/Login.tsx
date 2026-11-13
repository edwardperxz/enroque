import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { PasswordInput } from '../ui';

export function LoginPage({ onDone }: { onDone: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/auth/login', { method: 'POST', body: { username, password } });
      setPassword('');
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <img className="auth-logo" src="/wordmark-cream.svg" alt="ENROQUE" />
        <p className="auth-sub">Panel de administración</p>
        <form onSubmit={submit}>
          <label className="field">
            <span>Usuario</span>
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              required
            />
          </label>
          <label className="field">
            <span>Contraseña</span>
            <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
          </label>
          {error && <div className="alert alert-err">{error}</div>}
          <button className="btn btn-primary" type="submit" disabled={busy || !username || !password}>
            {busy ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </div>
    </div>
  );
}
