import { useEffect, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { api, fmtDate, fmtNum, fmtRel, qs } from '../api';
import { Card, Confirm, ErrorBox, Kpi, Modal, PageHead, Pager, Spinner, useAsync, useDebounced, useToast } from '../ui';
import { navigate } from '../App';

export type AdminUser = {
  id: string;
  username: string;
  email: string;
  rating: number;
  ratingPeak: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  allowFriendRequests: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  isBot?: boolean;
};
type Page<T> = { total: number; page: number; pageSize: number; rows: T[] };

const SORTS = [
  { value: 'createdAt', label: 'Registro' },
  { value: 'lastLoginAt', label: 'Último acceso' },
  { value: 'rating', label: 'Rating' },
  { value: 'gamesPlayed', label: 'Partidas' },
  { value: 'username', label: 'Nombre' },
];

export function UsersPage({ openId }: { openId?: string }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [sort, setSort] = useState('createdAt');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [kind, setKind] = useState<'humans' | 'bots' | 'all'>('humans');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [q, sort, dir, kind]);

  const { data, error, loading, reload } = useAsync(
    () => api<Page<AdminUser>>(`/users${qs({ search: q, sort, dir, page, pageSize: 25, kind })}`),
    [q, sort, dir, page, kind],
  );

  return (
    <>
      <PageHead title="Usuarios" sub={data ? `${fmtNum(data.total)} ${kind === 'bots' ? 'bots' : 'usuarios'}${q ? ' encontrados' : kind === 'bots' ? ' creados' : ' registrados'}` : undefined}>
        <div className="pw-wrap" style={{ width: 260 }}>
          <input className="input" placeholder="Buscar por nombre, email o ID" value={search} onChange={(e) => setSearch(e.target.value)} />
          <MagnifyingGlass size={16} className="pw-toggle muted" style={{ right: 12 }} />
        </div>
        <select className="select" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Tipo de cuenta">
          <option value="humans">Solo humanos</option>
          <option value="bots">Solo bots</option>
          <option value="all">Todos</option>
        </select>
        <select className="select" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar por">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              Ordenar: {s.label}
            </option>
          ))}
        </select>
        <button className="btn" onClick={() => setDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
          {dir === 'desc' ? '↓ Desc' : '↑ Asc'}
        </button>
      </PageHead>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && (
        <>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Email</th>
                  <th className="num">Rating</th>
                  <th className="num">Partidas</th>
                  <th className="num">V / D</th>
                  <th>Último acceso</th>
                  <th>Registro</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((u) => (
                  <tr key={u.id} className="clickable" onClick={() => navigate('usuarios', u.id)}>
                    <td>
                      <b>{u.username}</b>
                      {u.isBot && <span className="bot-badge" title="Rival automático del emparejamiento">BOT</span>}
                    </td>
                    <td className="trunc muted">{u.email}</td>
                    <td className="num">{fmtNum(u.rating)}</td>
                    <td className="num">{fmtNum(u.gamesPlayed)}</td>
                    <td className="num muted">
                      {fmtNum(u.gamesWon)} / {fmtNum(u.gamesLost)}
                    </td>
                    <td className="muted">{fmtRel(u.lastLoginAt)}</td>
                    <td className="muted">{fmtDate(u.createdAt, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.rows.length === 0 && <div className="empty">No hay usuarios con esa búsqueda</div>}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>
      )}
      {openId && <UserModal id={openId} onClose={() => navigate('usuarios')} onChanged={reload} />}
    </>
  );
}

type Detail = {
  user: AdminUser;
  stats: { friends: number; achievements: number; activeSessions: number; notifications: number; online: boolean };
  matches: {
    id: string;
    player1Id: string;
    player2Id: string | null;
    winnerId: string | null;
    result: string;
    ratingChange1: number;
    ratingChange2: number | null;
    movesCount: number;
    duration: number;
    playedAt: string;
  }[];
  names: Record<string, string>;
};

const EDITABLE: { key: keyof AdminUser; label: string; type: 'text' | 'number' }[] = [
  { key: 'username', label: 'Nombre de usuario', type: 'text' },
  { key: 'email', label: 'Email', type: 'text' },
  { key: 'rating', label: 'Rating', type: 'number' },
  { key: 'ratingPeak', label: 'Rating máximo', type: 'number' },
  { key: 'gamesPlayed', label: 'Partidas jugadas', type: 'number' },
  { key: 'gamesWon', label: 'Victorias', type: 'number' },
  { key: 'gamesLost', label: 'Derrotas', type: 'number' },
];

function UserModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => api<Detail>(`/users/${encodeURIComponent(id)}`), [id]);
  const [form, setForm] = useState<Partial<AdminUser>>({});
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<null | 'delete' | 'logout' | 'reset'>(null);
  const [note, setNote] = useState('');
  const [noteLink, setNoteLink] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (data) setForm(data.user);
  }, [data]);

  const changes = data
    ? Object.fromEntries(
        [...EDITABLE.map((e) => e.key), 'allowFriendRequests' as const]
          .filter((k) => form[k] !== undefined && form[k] !== data.user[k])
          .map((k) => [k, form[k]]),
      )
    : {};
  const dirty = Object.keys(changes).length > 0;

  const save = async () => {
    setSaving(true);
    try {
      await api(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: changes });
      toast('ok', 'Usuario actualizado');
      reload();
      onChanged();
    } catch (e) {
      toast('err', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const sendNote = async () => {
    setSending(true);
    try {
      const r = await api<{ delivered: number }>('/broadcasts', {
        method: 'POST',
        body: { audience: 'USERS', userIds: [id], message: note, link: noteLink },
      });
      toast('ok', r.delivered ? 'Notificación enviada (está conectado, le llegó al momento)' : 'Notificación enviada');
      setNote('');
      setNoteLink('');
    } catch (e) {
      toast('err', (e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const nameOf = (uid: string | null) => (uid ? (uid === id ? data?.user.username : data?.names[uid]) ?? 'IA / anónimo' : 'IA');

  return (
    <Modal
      wide
      title={data ? `${data.user.username}${data.user.isBot ? ' · BOT' : ''}` : 'Usuario'}
      onClose={onClose}
      footer={
        data && (
          <>
            <button className="btn btn-danger" onClick={() => setConfirm('delete')}>
              Eliminar usuario
            </button>
            <button className="btn" onClick={() => setConfirm('logout')}>
              Cerrar sus sesiones
            </button>
            <button className="btn" onClick={() => setConfirm('reset')}>
              Enviar enlace de contraseña
            </button>
            <span className="spacer" />
            <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </>
        )
      }
    >
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && (
        <div className="stack">
          <div className="row">
            {data.stats.online ? (
              <span className="badge badge-green">
                <span className="dot" /> Conectado
              </span>
            ) : (
              <span className="badge">Desconectado</span>
            )}
            <span className="muted">
              Registro {fmtDate(data.user.createdAt)} · Último acceso {fmtRel(data.user.lastLoginAt)}
            </span>
            <span className="spacer" />
            <span className="mono muted">{data.user.id}</span>
          </div>
          <div className="kpis" style={{ marginBottom: 0 }}>
            <Kpi label="Amigos" value={fmtNum(data.stats.friends)} />
            <Kpi label="Logros" value={fmtNum(data.stats.achievements)} />
            <Kpi label="Sesiones activas" value={fmtNum(data.stats.activeSessions)} />
            <Kpi label="Notificaciones" value={fmtNum(data.stats.notifications)} />
          </div>

          <Card title="Datos" sub="Los cambios se guardan con «Guardar cambios» y quedan en el registro.">
            <div className="form-grid">
              {EDITABLE.map((f) => (
                <label key={f.key} className="field">
                  <span>{f.label}</span>
                  <input
                    className="input"
                    type={f.type}
                    value={String(form[f.key] ?? '')}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, [f.key]: f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value }))
                    }
                  />
                </label>
              ))}
              <label className="check" style={{ alignSelf: 'end', paddingBottom: 8 }}>
                <input type="checkbox" checked={!!form.allowFriendRequests} onChange={(e) => setForm((s) => ({ ...s, allowFriendRequests: e.target.checked }))} />
                Acepta solicitudes de amistad
              </label>
            </div>
          </Card>

          <Card title="Enviar notificación a este usuario">
            <div className="stack" style={{ gap: 10 }}>
              <textarea className="textarea" maxLength={500} placeholder="Mensaje…" value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="row">
                <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="Enlace opcional, p. ej. /tournaments" value={noteLink} onChange={(e) => setNoteLink(e.target.value)} />
                <button className="btn btn-primary" disabled={!note.trim() || sending} onClick={sendNote}>
                  {sending ? 'Enviando…' : 'Enviar'}
                </button>
              </div>
            </div>
          </Card>

          <Card title="Últimas partidas">
            {data.matches.length === 0 ? (
              <div className="empty">Aún no ha terminado ninguna partida</div>
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Rival</th>
                      <th>Resultado</th>
                      <th className="num">Rating</th>
                      <th className="num">Jugadas</th>
                      <th className="num">Duración</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.matches.map((m) => {
                      const isP1 = m.player1Id === id;
                      const rival = isP1 ? m.player2Id : m.player1Id;
                      const change = isP1 ? m.ratingChange1 : m.ratingChange2 ?? 0;
                      const outcome = !m.winnerId ? 'Tablas' : m.winnerId === id ? 'Victoria' : 'Derrota';
                      return (
                        <tr key={m.id}>
                          <td className="muted">{fmtDate(m.playedAt)}</td>
                          <td>{nameOf(rival)}</td>
                          <td>
                            <span className={`badge ${outcome === 'Victoria' ? 'badge-green' : outcome === 'Derrota' ? 'badge-red' : ''}`}>{outcome}</span>
                          </td>
                          <td className="num">{change > 0 ? `+${change}` : change}</td>
                          <td className="num">{fmtNum(m.movesCount)}</td>
                          <td className="num muted">{Math.round(m.duration / 60)} min</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
      {confirm === 'delete' && data && (
        <Confirm
          danger
          title="Eliminar usuario"
          confirmLabel="Eliminar para siempre"
          requireText={data.user.username}
          message={
            <>
              Se borrará <b>{data.user.username}</b> con sus sesiones, logros y notificaciones. No se puede deshacer. Si tiene partidas, amistades o torneos
              asociados, la base de datos no dejará borrarlo.
            </>
          }
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await api(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
              toast('ok', 'Usuario eliminado');
              onChanged();
              onClose();
            } catch (e) {
              toast('err', (e as Error).message);
            }
          }}
        />
      )}
      {confirm === 'reset' && data && (
        <Confirm
          title="Enviar enlace para restablecer la contraseña"
          confirmLabel="Enviar correo"
          message={
            <>
              Se enviará a <b>{data.user.email}</b> un enlace para que {data.user.username} elija una contraseña nueva. Caduca en 1 hora y solo
              sirve una vez; al usarlo se cierran todas sus sesiones. Su contraseña actual sigue valiendo hasta entonces.
            </>
          }
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              const r = await api<{ email: string }>(`/users/${encodeURIComponent(id)}/send-reset`, { method: 'POST' });
              toast('ok', `Enlace enviado a ${r.email}`);
            } catch (e) {
              toast('err', (e as Error).message);
            }
          }}
        />
      )}
      {confirm === 'logout' && data && (
        <Confirm
          title="Cerrar sus sesiones"
          confirmLabel="Cerrar sesiones"
          message={<>{data.user.username} tendrá que volver a iniciar sesión en todos sus dispositivos.</>}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              const r = await api<{ closed: number }>(`/users/${encodeURIComponent(id)}/logout`, { method: 'POST' });
              toast('ok', `${r.closed} sesiones cerradas`);
              reload();
            } catch (e) {
              toast('err', (e as Error).message);
            }
          }}
        />
      )}
    </Modal>
  );
}
