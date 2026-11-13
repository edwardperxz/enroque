import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from '@phosphor-icons/react';
import { api, fmtDate, fmtNum, qs } from '../api';
import { Card, Confirm, ErrorBox, Modal, PageHead, Pager, Spinner, useAsync, useDebounced, useToast } from '../ui';
import { navigate } from '../App';

type Field = { name: string; type: string; kind: string; isId: boolean; isRequired: boolean; isList: boolean; editable: boolean; isUnique: boolean };
type ModelInfo = { name: string; table: string; idField: string | null; fields: Field[]; count?: number };
type Row = Record<string, unknown>;
type RowsPage = { model: ModelInfo; total: number; page: number; pageSize: number; rows: Row[] };

const MODEL_LABELS: Record<string, string> = {
  User: 'Usuarios',
  Session: 'Sesiones',
  GameRoom: 'Salas de juego',
  MatchHistory: 'Historial de partidas',
  Move: 'Jugadas',
  Friendship: 'Amistades',
  ChatMessage: 'Mensajes de chat',
  AchievementDef: 'Logros (definición)',
  UserAchievement: 'Logros de usuarios',
  Notification: 'Notificaciones',
  Tournament: 'Torneos',
  TournamentParticipant: 'Participantes de torneo',
  TournamentMatch: 'Partidas de torneo',
  ReferralClick: 'Clics de redes',
  ReferralLink: 'Enlaces de redes',
  AdminBroadcast: 'Envíos del panel',
};

const show = (v: unknown, f: Field): string => {
  if (v === null || v === undefined) return '';
  if (f.type === 'DateTime') return fmtDate(String(v));
  if (f.type === 'Boolean') return v ? 'sí' : 'no';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

export function DatabasePage({ model }: { model?: string }) {
  const models = useAsync(() => api<{ models: ModelInfo[] }>('/db/models'), []);
  const current = model ?? models.data?.models[0]?.name;

  return (
    <>
      <PageHead title="Base de datos" sub="Consulta y edita cualquier tabla. Cada cambio queda en el registro." />
      {models.error && <ErrorBox error={models.error} onRetry={models.reload} />}
      {models.loading && !models.data && <Spinner />}
      {models.data && (
        <div className="db-layout">
          <div className="card db-models">
            {models.data.models.map((m) => (
              <button key={m.name} aria-current={m.name === current} onClick={() => navigate('base-de-datos', m.name)}>
                <span>{MODEL_LABELS[m.name] ?? m.name}</span>
                <small>{fmtNum(m.count ?? 0)}</small>
              </button>
            ))}
          </div>
          {current && <ModelTable key={current} name={current} onCountChange={models.reload} />}
        </div>
      )}
    </>
  );
}

function ModelTable({ name, onCountChange }: { name: string; onCountChange: () => void }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [sort, setSort] = useState<string | undefined>();
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Row | null>(null);
  useEffect(() => setPage(1), [q, sort, dir]);
  const { data, error, loading, reload } = useAsync(
    () => api<RowsPage>(`/db/${name}${qs({ search: q, sort, dir, page, pageSize: 25 })}`),
    [name, q, sort, dir, page],
  );

  const sortBy = (f: string) => {
    if (sort === f) setDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSort(f);
      setDir('desc');
    }
  };

  return (
    <Card
      title={MODEL_LABELS[name] ?? name}
      sub={data ? `Tabla ${data.model.table} · ${fmtNum(data.total)} filas` : undefined}
      actions={<input className="input" style={{ width: 240 }} placeholder="Buscar en texto o ID" value={search} onChange={(e) => setSearch(e.target.value)} />}
    >
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && (
        <>
          <div className="table-wrap" style={{ maxHeight: '64vh' }}>
            <table className="tbl">
              <thead>
                <tr>
                  {data.model.fields.map((f) => (
                    <th key={f.name} className="sortable" onClick={() => sortBy(f.name)} title={`${f.type}${f.isRequired ? '' : ' (opcional)'}`}>
                      {f.name} {sort === f.name && (dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={String(data.model.idField ? r[data.model.idField] : i)} className="clickable" onClick={() => setEditing(r)}>
                    {data.model.fields.map((f) => (
                      <td key={f.name} className={`trunc ${f.type === 'Int' || f.type === 'Float' ? 'num' : ''} ${f.isId ? 'mono muted' : ''}`} style={{ maxWidth: 220 }}>
                        {r[f.name] === null || r[f.name] === undefined ? <span className="cell-null">null</span> : show(r[f.name], f)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {data.rows.length === 0 && <div className="empty">Sin filas</div>}
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>
      )}
      {editing && data && (
        <RowEditor
          model={data.model}
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            reload();
            onCountChange();
          }}
        />
      )}
    </Card>
  );
}

const toInput = (v: unknown, f: Field): string => {
  if (v === null || v === undefined) return '';
  if (f.type === 'Json' || typeof v === 'object') return JSON.stringify(v, null, 2);
  return String(v);
};

function RowEditor({ model, row, onClose, onSaved }: { model: ModelInfo; row: Row; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const initial = useMemo(() => Object.fromEntries(model.fields.map((f) => [f.name, toInput(row[f.name], f)])), [model, row]);
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [nulls, setNulls] = useState<Record<string, boolean>>(() => Object.fromEntries(model.fields.map((f) => [f.name, row[f.name] === null])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const id = model.idField ? String(row[model.idField]) : null;

  const changed = model.fields.filter((f) => f.editable && (values[f.name] !== initial[f.name] || nulls[f.name] !== (row[f.name] === null)));

  const save = async () => {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const data = Object.fromEntries(changed.map((f) => [f.name, nulls[f.name] ? null : f.type === 'Boolean' ? values[f.name] === 'true' : values[f.name]]));
      await api(`/db/${model.name}/${encodeURIComponent(id)}`, { method: 'PATCH', body: { data } });
      toast('ok', 'Fila guardada');
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      title={`${MODEL_LABELS[model.name] ?? model.name} · ${id ?? ''}`}
      onClose={onClose}
      footer={
        <>
          {id && (
            <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              Eliminar fila
            </button>
          )}
          <span className="spacer" />
          <button className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!id || busy || changed.length === 0} onClick={save}>
            {busy ? 'Guardando…' : `Guardar${changed.length ? ` (${changed.length})` : ''}`}
          </button>
        </>
      }
    >
      <div className="stack" style={{ gap: 12 }}>
        {model.fields.map((f) => {
          const v = values[f.name];
          const long = f.type === 'Json' || (v?.length ?? 0) > 80 || v?.includes('\n');
          const disabled = !f.editable || nulls[f.name];
          return (
            <div key={f.name} className="field">
              <span className="row" style={{ gap: 8 }}>
                {f.name}
                <span className="badge" style={{ fontSize: 11 }}>
                  {f.type}
                  {f.isRequired ? '' : '?'}
                </span>
                {!f.editable && <span className="badge" style={{ fontSize: 11 }}>solo lectura</span>}
                {f.editable && !f.isRequired && (
                  <label className="check" style={{ fontSize: 12, marginLeft: 'auto' }}>
                    <input type="checkbox" checked={!!nulls[f.name]} onChange={(e) => setNulls((s) => ({ ...s, [f.name]: e.target.checked }))} /> null
                  </label>
                )}
              </span>
              {f.type === 'Boolean' ? (
                <select className="select" disabled={disabled} value={v || 'false'} onChange={(e) => setValues((s) => ({ ...s, [f.name]: e.target.value }))}>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : long ? (
                <textarea
                  className="textarea mono"
                  rows={Math.min(14, Math.max(4, (v?.length ?? 0) / 90))}
                  disabled={disabled}
                  value={v}
                  onChange={(e) => setValues((s) => ({ ...s, [f.name]: e.target.value }))}
                />
              ) : (
                <input
                  className={`input ${f.isId || f.type === 'DateTime' ? 'mono' : ''}`}
                  type={f.type === 'Int' || f.type === 'Float' ? 'number' : 'text'}
                  disabled={disabled}
                  value={v}
                  onChange={(e) => setValues((s) => ({ ...s, [f.name]: e.target.value }))}
                />
              )}
              {f.type === 'DateTime' && f.editable && <small>Formato ISO en UTC, p. ej. 2026-11-12T20:00:00.000Z</small>}
            </div>
          );
        })}
        {error && <div className="alert alert-err">{error}</div>}
      </div>
      {confirmDelete && id && (
        <Confirm
          danger
          title="Eliminar fila"
          confirmLabel="Eliminar"
          message={
            <>
              Se borrará la fila <span className="mono">{id}</span> de <b>{model.table}</b>. No se puede deshacer; si otras tablas dependen de ella, la base
              de datos no lo permitirá.
            </>
          }
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await api(`/db/${model.name}/${encodeURIComponent(id)}`, { method: 'DELETE' });
              toast('ok', 'Fila eliminada');
              onSaved();
              onClose();
            } catch (e) {
              toast('err', (e as Error).message);
            }
          }}
        />
      )}
    </Modal>
  );
}
