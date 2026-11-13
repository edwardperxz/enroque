import { useState } from 'react';
import { MegaphoneSimple, Trash, X } from '@phosphor-icons/react';
import { api, fmtDate, fmtNum, qs } from '../api';
import { Card, Confirm, ErrorBox, PageHead, Pager, Segmented, Spinner, useAsync, useDebounced, useToast } from '../ui';
import type { AdminUser } from './Users';

type Broadcast = {
  id: string;
  message: string;
  link: string | null;
  audience: 'ALL' | 'USERS';
  recipientCount: number;
  readCount: number;
  createdAt: string;
};
type Page<T> = { total: number; page: number; pageSize: number; rows: T[] };
type Picked = Pick<AdminUser, 'id' | 'username' | 'email'>;

export function NotificationsPage() {
  const toast = useToast();
  const [audience, setAudience] = useState<'ALL' | 'USERS'>('ALL');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [confirmSend, setConfirmSend] = useState(false);
  const [toDelete, setToDelete] = useState<Broadcast | null>(null);
  const [page, setPage] = useState(1);

  const results = useAsync(
    () => (audience === 'USERS' && q ? api<Page<AdminUser>>(`/users${qs({ search: q, pageSize: 8 })}`) : Promise.resolve(null)),
    [q, audience],
  );
  const totalUsers = useAsync(() => api<Page<AdminUser>>('/users?pageSize=1'), []);
  const history = useAsync(() => api<Page<Broadcast>>(`/broadcasts${qs({ page })}`), [page]);

  const recipients = audience === 'ALL' ? totalUsers.data?.total ?? 0 : picked.length;
  const linkOk = !link || (link.startsWith('/') && !link.startsWith('//'));
  const canSend = message.trim().length > 0 && recipients > 0 && linkOk;

  const send = async () => {
    try {
      const r = await api<{ delivered: number; broadcast: Broadcast }>('/broadcasts', {
        method: 'POST',
        body: { audience, userIds: audience === 'USERS' ? picked.map((p) => p.id) : undefined, message: message.trim(), link: link.trim() },
      });
      toast('ok', `Enviada a ${fmtNum(r.broadcast.recipientCount)} usuarios (${fmtNum(r.delivered)} la recibieron al momento)`);
      setMessage('');
      setLink('');
      setPicked([]);
      setPage(1);
      history.reload();
    } catch (e) {
      toast('err', (e as Error).message);
    }
  };

  return (
    <>
      <PageHead title="Notificaciones" sub="Aparecen en la campana de la web. Quien esté conectado la recibe al instante." />
      <div className="grid grid-2" style={{ alignItems: 'start', marginBottom: 16 }}>
        <Card title="Nueva notificación">
          <div className="stack" style={{ gap: 14 }}>
            <div className="field">
              <span>Destinatarios</span>
              <Segmented
                label="Destinatarios"
                value={audience}
                onChange={setAudience}
                options={[
                  { value: 'ALL', label: `Todos (${fmtNum(totalUsers.data?.total ?? 0)})` },
                  { value: 'USERS', label: 'Usuarios concretos' },
                ]}
              />
            </div>
            {audience === 'USERS' && (
              <div className="field">
                <span>Buscar usuarios</span>
                <input className="input" placeholder="Nombre o email" value={search} onChange={(e) => setSearch(e.target.value)} />
                {results.data && (
                  <div className="list card" style={{ padding: '4px 12px' }}>
                    {results.data.rows.map((u) => {
                      const on = picked.some((p) => p.id === u.id);
                      return (
                        <div key={u.id} className="list-item">
                          <div className="grow">
                            <b>{u.username}</b>
                            <small>{u.email}</small>
                          </div>
                          <button
                            className={`btn btn-sm ${on ? '' : 'btn-primary'}`}
                            onClick={() => setPicked((s) => (on ? s.filter((p) => p.id !== u.id) : [...s, { id: u.id, username: u.username, email: u.email }]))}
                          >
                            {on ? 'Quitar' : 'Añadir'}
                          </button>
                        </div>
                      );
                    })}
                    {results.data.rows.length === 0 && <div className="empty">Sin resultados</div>}
                  </div>
                )}
                {picked.length > 0 && (
                  <div className="chips">
                    {picked.map((p) => (
                      <span className="chip" key={p.id}>
                        {p.username}
                        <button aria-label={`Quitar ${p.username}`} onClick={() => setPicked((s) => s.filter((x) => x.id !== p.id))}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            <label className="field">
              <span>Mensaje</span>
              <textarea className="textarea" maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="¡Nuevo torneo este sábado! Inscríbete ya." />
              <small style={{ textAlign: 'right' }}>{message.length} / 500</small>
            </label>
            <label className="field">
              <span>Enlace al pulsarla (opcional)</span>
              <input className="input mono" value={link} onChange={(e) => setLink(e.target.value)} placeholder="/tournaments" />
              {!linkOk && <small style={{ color: '#ff8c90' }}>Debe ser una ruta de la web que empiece por /</small>}
            </label>
            <div className="field">
              <span>Vista previa</span>
              <div className="preview-notif">
                <div className="ic">
                  <MegaphoneSimple size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{message.trim() || 'Tu mensaje aparecerá aquí'}</div>
                  <small className="muted">ahora{link ? ` · abre ${link}` : ''}</small>
                </div>
              </div>
            </div>
            <button className="btn btn-primary" disabled={!canSend} onClick={() => setConfirmSend(true)}>
              Enviar a {fmtNum(recipients)} {recipients === 1 ? 'usuario' : 'usuarios'}
            </button>
          </div>
        </Card>

        <Card title="Enviadas" sub="Leídas = cuántos destinatarios la han abierto">
          {history.error && <ErrorBox error={history.error} onRetry={history.reload} />}
          {history.loading && !history.data && <Spinner />}
          {history.data && (
            <>
              <div className="list">
                {history.data.rows.map((b) => {
                  const pct = b.recipientCount ? Math.round((b.readCount / b.recipientCount) * 100) : 0;
                  return (
                    <div className="list-item" key={b.id} style={{ alignItems: 'flex-start' }}>
                      <div className="grow">
                        <div style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{b.message}</div>
                        <small>
                          {fmtDate(b.createdAt)} · {b.audience === 'ALL' ? 'Todos' : 'Selección'} · {fmtNum(b.recipientCount)} destinatarios
                          {b.link && <> · {b.link}</>}
                        </small>
                        <div className="row" style={{ marginTop: 6, gap: 8 }}>
                          <div className="progress" style={{ width: 120 }}>
                            <div style={{ width: `${pct}%` }} />
                          </div>
                          <small className="muted">
                            {fmtNum(b.readCount)} leídas ({pct}%)
                          </small>
                        </div>
                      </div>
                      <button className="btn btn-ghost btn-icon" aria-label="Borrar" title="Retirar y borrar" onClick={() => setToDelete(b)}>
                        <Trash size={16} />
                      </button>
                    </div>
                  );
                })}
                {history.data.rows.length === 0 && <div className="empty">Todavía no has enviado ninguna</div>}
              </div>
              {history.data.total > history.data.pageSize && (
                <Pager page={history.data.page} pageSize={history.data.pageSize} total={history.data.total} onPage={setPage} />
              )}
            </>
          )}
        </Card>
      </div>

      {confirmSend && (
        <Confirm
          title="Enviar notificación"
          confirmLabel="Enviar"
          message={
            <>
              Se enviará a <b>{audience === 'ALL' ? `todos los usuarios (${fmtNum(recipients)})` : picked.map((p) => p.username).join(', ')}</b>:
              <div className="preview-notif" style={{ marginTop: 10 }}>
                <div className="ic">
                  <MegaphoneSimple size={18} />
                </div>
                <div style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{message.trim()}</div>
              </div>
            </>
          }
          onClose={() => setConfirmSend(false)}
          onConfirm={send}
        />
      )}
      {toDelete && (
        <Confirm
          danger
          title="Retirar notificación"
          confirmLabel="Retirar"
          message={<>Desaparecerá de la campana de los {fmtNum(toDelete.recipientCount)} destinatarios.</>}
          onClose={() => setToDelete(null)}
          onConfirm={async () => {
            try {
              await api(`/broadcasts/${toDelete.id}`, { method: 'DELETE' });
              toast('ok', 'Notificación retirada');
              history.reload();
            } catch (e) {
              toast('err', (e as Error).message);
            }
          }}
        />
      )}
    </>
  );
}
