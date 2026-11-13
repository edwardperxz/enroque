import { useState } from 'react';
import { api, fmtDate } from '../api';
import { Card, ErrorBox, PageHead, Spinner, useAsync, useToast } from '../ui';
import { PasswordForm } from './ChangePassword';

type Sessions = { currentId: string; sessions: { id: string; ip: string | null; userAgent: string | null; createdAt: string; expiresAt: string }[] };
type Me = { username: string; lastLoginAt: string | null; passwordChangedAt: string | null };

const device = (ua: string | null) => {
  if (!ua) return 'Desconocido';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : 'Otro';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  return `${br} en ${os}`;
};

export function AccountPage() {
  const toast = useToast();
  const me = useAsync(() => api<Me>('/auth/me'), []);
  const sessions = useAsync(() => api<Sessions>('/auth/sessions'), []);
  const [busy, setBusy] = useState(false);

  const closeOthers = async () => {
    setBusy(true);
    try {
      const r = await api<{ closed: number }>('/auth/logout-others', { method: 'POST' });
      toast('ok', `${r.closed} sesiones cerradas`);
      sessions.reload();
    } catch (e) {
      toast('err', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        title="Cuenta"
        sub={me.data ? `${me.data.username} · contraseña cambiada ${fmtDate(me.data.passwordChangedAt)}` : undefined}
      />
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <Card title="Cambiar contraseña" sub="Al cambiarla se cierran las demás sesiones.">
          <PasswordForm onDone={() => (me.reload(), sessions.reload())} />
        </Card>
        <Card
          title="Sesiones abiertas"
          sub="Caducan a las 8 horas."
          actions={
            <button className="btn btn-sm" disabled={busy || (sessions.data?.sessions.length ?? 0) <= 1} onClick={closeOthers}>
              Cerrar las demás
            </button>
          }
        >
          {sessions.error && <ErrorBox error={sessions.error} onRetry={sessions.reload} />}
          {sessions.loading && !sessions.data && <Spinner />}
          {sessions.data && (
            <div className="list">
              {sessions.data.sessions.map((s) => (
                <div className="list-item" key={s.id}>
                  <div className="grow">
                    <b>
                      {device(s.userAgent)} {s.id === sessions.data!.currentId && <span className="badge badge-green">Esta</span>}
                    </b>
                    <small>
                      {s.ip ?? 'IP desconocida'} · desde {fmtDate(s.createdAt)} · caduca {fmtDate(s.expiresAt)}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
