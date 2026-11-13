import { useEffect, useState } from 'react';
import { api, fmtDate, qs } from '../api';
import { ErrorBox, PageHead, Pager, Spinner, useAsync } from '../ui';

type Log = { id: string; action: string; target: string | null; details: string | null; ip: string | null; createdAt: string };
type Page<T> = { total: number; page: number; pageSize: number; rows: T[] };

const ACTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Todas las acciones' },
  { value: 'login', label: 'Inicios de sesión' },
  { value: 'password', label: 'Contraseña' },
  { value: 'user.', label: 'Usuarios' },
  { value: 'link.', label: 'Enlaces' },
  { value: 'broadcast.', label: 'Notificaciones' },
  { value: 'db.', label: 'Base de datos' },
];

const LABELS: Record<string, [string, string]> = {
  login: ['Inicio de sesión', 'badge-green'],
  login_failed: ['Intento fallido', 'badge-red'],
  login_locked: ['Cuenta bloqueada', 'badge-red'],
  password_changed: ['Contraseña cambiada', 'badge-yellow'],
  password_change_failed: ['Cambio de contraseña fallido', 'badge-red'],
  logout_others: ['Cerró otras sesiones', 'badge-yellow'],
  'user.update': ['Usuario editado', 'badge-blue'],
  'user.delete': ['Usuario eliminado', 'badge-red'],
  'user.logout': ['Sesiones de usuario cerradas', 'badge-yellow'],
  'user.password_reset_sent': ['Enlace de contraseña enviado', 'badge-wild'],
  'user.password_reset_failed': ['Fallo al enviar enlace', 'badge-red'],
  'link.create': ['Enlace creado', 'badge-blue'],
  'link.update': ['Enlace editado', 'badge-blue'],
  'link.reset': ['Clics a cero', 'badge-yellow'],
  'link.delete': ['Enlace eliminado', 'badge-red'],
  'broadcast.send': ['Notificación enviada', 'badge-wild'],
  'broadcast.delete': ['Notificación retirada', 'badge-yellow'],
  'db.update': ['Fila editada', 'badge-blue'],
  'db.delete': ['Fila eliminada', 'badge-red'],
};

const pretty = (s: string | null) => {
  if (!s) return '';
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
};

export function AuditPage() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setPage(1), [action]);
  const { data, error, loading, reload } = useAsync(() => api<Page<Log>>(`/audit${qs({ action, page })}`), [action, page]);

  return (
    <>
      <PageHead title="Registro" sub="Todo lo que se hace desde el panel, incluidos los intentos de acceso.">
        <select className="select" style={{ width: 'auto' }} value={action} onChange={(e) => setAction(e.target.value)} aria-label="Filtrar">
          {ACTIONS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
      </PageHead>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && (
        <>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Acción</th>
                  <th>Sobre</th>
                  <th>IP</th>
                  <th>Detalles</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((l) => {
                  const [label, cls] = LABELS[l.action] ?? [l.action, ''];
                  return (
                    <tr key={l.id} className={l.details ? 'clickable' : ''} onClick={() => l.details && setOpen(open === l.id ? null : l.id)}>
                      <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                        {fmtDate(l.createdAt)}
                      </td>
                      <td>
                        <span className={`badge ${cls}`}>{label}</span>
                      </td>
                      <td className="trunc">{l.target}</td>
                      <td className="mono muted">{l.ip}</td>
                      <td style={{ maxWidth: 380 }}>
                        {l.details && (open === l.id ? <pre className="json">{pretty(l.details)}</pre> : <span className="mono muted trunc" style={{ display: 'block' }}>{l.details}</span>)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {data.rows.length === 0 && <div className="empty">Sin registros</div>}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
