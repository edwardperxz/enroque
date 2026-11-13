import { useState, type FormEvent } from 'react';
import { CheckCircle, Circle } from '@phosphor-icons/react';
import { api } from '../api';
import { PasswordInput, useToast } from '../ui';

export const passwordRules = (pw: string) => {
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  return [
    { ok: pw.length >= 12, text: 'Al menos 12 caracteres' },
    { ok: classes >= 3, text: 'Tres de: minúsculas, mayúsculas, números, símbolos' },
    { ok: pw.length > 0 && pw.trim() === pw, text: 'Sin espacios al principio ni al final' },
  ];
};

export function PasswordForm({ onDone, submitLabel = 'Cambiar contraseña' }: { onDone: () => void; submitLabel?: string }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rules = passwordRules(next);
  const valid = rules.every((r) => r.ok) && next === repeat && current.length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      setCurrent('');
      setNext('');
      setRepeat('');
      toast('ok', 'Contraseña cambiada. Las demás sesiones se han cerrado.');
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <label className="field">
        <span>Contraseña actual</span>
        <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
      </label>
      <label className="field">
        <span>Nueva contraseña</span>
        <PasswordInput value={next} onChange={setNext} autoComplete="new-password" />
      </label>
      <ul className="rules">
        {rules.map((r) => (
          <li key={r.text} className={r.ok ? 'ok' : ''}>
            {r.ok ? <CheckCircle size={15} weight="fill" /> : <Circle size={15} />} {r.text}
          </li>
        ))}
      </ul>
      <label className="field">
        <span>Repite la nueva contraseña</span>
        <PasswordInput value={repeat} onChange={setRepeat} autoComplete="new-password" />
        {repeat && next !== repeat && <small style={{ color: '#ff8c90' }}>No coincide</small>}
      </label>
      {error && <div className="alert alert-err">{error}</div>}
      <button className="btn btn-primary" type="submit" disabled={!valid || busy}>
        {busy ? 'Guardando…' : submitLabel}
      </button>
    </form>
  );
}

export function ChangePasswordPage({ onDone, onLogout }: { forced?: boolean; onDone: () => void; onLogout: () => void }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card wide">
        <img className="auth-logo" src="/wordmark-cream.svg" alt="ENROQUE" />
        <p className="auth-sub">Panel de administración</p>
        <h1>Crea tu contraseña</h1>
        <p className="muted" style={{ marginTop: 0, marginBottom: 18 }}>
          Es tu primer acceso. Cambia la contraseña inicial por una que solo sepas tú; hasta entonces el panel está bloqueado.
        </p>
        <PasswordForm onDone={onDone} submitLabel="Guardar y entrar" />
        <button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={onLogout}>
          Salir
        </button>
      </div>
    </div>
  );
}
