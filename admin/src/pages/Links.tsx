import { useState } from 'react';
import { Copy, PencilSimple, Plus, ArrowCounterClockwise, Trash } from '@phosphor-icons/react';
import { api, fmtDay, fmtNum, publicOrigin, qs } from '../api';
import { BarChart, HBars } from '../charts';
import { Card, Confirm, ErrorBox, Modal, PageHead, RANGE_OPTIONS, Segmented, Spinner, useAsync, useToast } from '../ui';

type Link = {
  id: string;
  slug: string;
  label: string;
  destination: string;
  enabled: boolean;
  clicksTotal: number;
  clicksRange: number;
  clicks7d: number;
};
type Series = { day: string; count: number }[];

export function LinksPage() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const { data, error, loading, reload } = useAsync(() => api<{ links: Link[]; series: Series }>(`/links${qs({ days })}`), [days]);
  const [editing, setEditing] = useState<Link | 'new' | null>(null);
  const [selected, setSelected] = useState<Link | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'reset' | 'delete'; link: Link } | null>(null);
  const linkSeries = useAsync(
    () => (selected ? api<{ series: Series }>(`/links/${selected.id}/series${qs({ days })}`) : Promise.resolve(null)),
    [selected?.id, days],
  );

  const base = publicOrigin();
  const copy = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(`${base}/go/${slug}`);
      toast('ok', 'Enlace copiado');
    } catch {
      toast('err', 'No se pudo copiar');
    }
  };
  const toggle = async (l: Link) => {
    try {
      await api(`/links/${l.id}`, { method: 'PATCH', body: { enabled: !l.enabled } });
      toast('ok', l.enabled ? 'Enlace desactivado' : 'Enlace activado');
      reload();
    } catch (e) {
      toast('err', (e as Error).message);
    }
  };

  const totalRange = data?.links.reduce((a, l) => a + l.clicksRange, 0) ?? 0;

  return (
    <>
      <PageHead title="Enlaces y clics" sub={`Pon ${base.replace(/^https?:\/\//, '')}/go/<red> en tus perfiles. Cada visita real suma un clic; los bots de vista previa no cuentan.`}>
        <Segmented label="Periodo" value={days} options={RANGE_OPTIONS} onChange={setDays} />
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} weight="bold" /> Nuevo enlace
        </button>
      </PageHead>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && (
        <div className="stack">
          <div className="grid grid-2">
            <Card title={selected ? `Clics por día · ${selected.label}` : 'Clics por día · todos los enlaces'} sub={selected ? undefined : `${fmtNum(totalRange)} clics en ${days} días`} actions={selected && <button className="btn btn-sm" onClick={() => setSelected(null)}>Ver todos</button>}>
              <BarChart
                unit="clics"
                data={(selected ? linkSeries.data?.series ?? [] : data.series).map((d) => ({ label: fmtDay(d.day), value: d.count }))}
              />
            </Card>
            <Card title="Ranking del periodo" sub="Pulsa una fila de la tabla para ver su evolución">
              <HBars
                data={[...data.links].sort((a, b) => b.clicksRange - a.clicksRange).filter((l) => l.clicksRange > 0).map((l) => ({ label: l.label, value: l.clicksRange }))}
                empty="Aún no hay clics en este periodo"
              />
            </Card>
          </div>

          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Red</th>
                  <th>Enlace público</th>
                  <th>Destino</th>
                  <th>Estado</th>
                  <th className="num">7 días</th>
                  <th className="num">{days} días</th>
                  <th className="num">Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.links.map((l) => (
                  <tr key={l.id} className="clickable" onClick={() => setSelected(l)} style={selected?.id === l.id ? { background: 'var(--raised)' } : undefined}>
                    <td>
                      <b>{l.label}</b>
                    </td>
                    <td>
                      <span className="mono">/go/{l.slug}</span>{' '}
                      <button className="btn btn-ghost btn-icon" aria-label="Copiar enlace" onClick={(e) => (e.stopPropagation(), copy(l.slug))}>
                        <Copy size={15} />
                      </button>
                    </td>
                    <td className="mono muted trunc">{l.destination}</td>
                    <td>
                      <button className={`badge ${l.enabled ? 'badge-green' : 'badge-red'}`} style={{ border: 0, cursor: 'pointer' }} onClick={(e) => (e.stopPropagation(), toggle(l))} title="Activar / desactivar">
                        {l.enabled ? 'Activo' : 'Desactivado'}
                      </button>
                    </td>
                    <td className="num">{fmtNum(l.clicks7d)}</td>
                    <td className="num">{fmtNum(l.clicksRange)}</td>
                    <td className="num">
                      <b>{fmtNum(l.clicksTotal)}</b>
                    </td>
                    <td>
                      <div className="row" style={{ flexWrap: 'nowrap', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                        <button className="btn btn-ghost btn-icon" aria-label="Editar" title="Editar" onClick={() => setEditing(l)}>
                          <PencilSimple size={16} />
                        </button>
                        <button className="btn btn-ghost btn-icon" aria-label="Poner a cero" title="Poner a cero" onClick={() => setConfirm({ kind: 'reset', link: l })}>
                          <ArrowCounterClockwise size={16} />
                        </button>
                        <button className="btn btn-ghost btn-icon" aria-label="Eliminar" title="Eliminar" onClick={() => setConfirm({ kind: 'delete', link: l })}>
                          <Trash size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.links.length === 0 && <div className="empty">No hay enlaces. Crea el primero.</div>}
          </div>
        </div>
      )}

      {editing && <LinkForm link={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={reload} />}
      {confirm?.kind === 'reset' && (
        <Confirm
          danger
          title="Poner a cero"
          confirmLabel="Borrar los clics"
          message={
            <>
              Se borrarán los <b>{fmtNum(confirm.link.clicksTotal)}</b> clics de <b>{confirm.link.label}</b>. No se puede deshacer.
            </>
          }
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await api(`/links/${confirm.link.id}/reset`, { method: 'POST' });
              toast('ok', 'Contador a cero');
              reload();
            } catch (e) {
              toast('err', (e as Error).message);
            }
          }}
        />
      )}
      {confirm?.kind === 'delete' && (
        <Confirm
          danger
          title="Eliminar enlace"
          confirmLabel="Eliminar"
          message={
            <>
              <b>/go/{confirm.link.slug}</b> dejará de contar y redirigirá a la portada. Sus {fmtNum(confirm.link.clicksTotal)} clics se borran también.
            </>
          }
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await api(`/links/${confirm.link.id}?purge=1`, { method: 'DELETE' });
              toast('ok', 'Enlace eliminado');
              if (selected?.id === confirm.link.id) setSelected(null);
              reload();
            } catch (e) {
              toast('err', (e as Error).message);
            }
          }}
        />
      )}
    </>
  );
}

function LinkForm({ link, onClose, onSaved }: { link: Link | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [slug, setSlug] = useState(link?.slug ?? '');
  const [label, setLabel] = useState(link?.label ?? '');
  const [destination, setDestination] = useState(link?.destination ?? '/');
  const [enabled, setEnabled] = useState(link?.enabled ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { slug, label, destination, enabled };
      if (link) await api(`/links/${link.id}`, { method: 'PATCH', body });
      else await api('/links', { method: 'POST', body });
      toast('ok', link ? 'Enlace guardado' : 'Enlace creado');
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
      title={link ? `Editar ${link.label}` : 'Nuevo enlace'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={busy || !slug || !label} onClick={save}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <label className="field">
          <span>Nombre</span>
          <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="TikTok" autoFocus />
        </label>
        <label className="field">
          <span>Identificador en la URL</span>
          <input className="input mono" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="tiktok" />
          <small>
            Quedará <span className="mono">{publicOrigin()}/go/{slug || '…'}</span>
            {link && slug !== link.slug && ' · los clics anteriores se mantienen'}
          </small>
        </label>
        <label className="field">
          <span>Destino</span>
          <input className="input mono" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="/" />
          <small>Una ruta de la web (/, /tournaments…) o una URL https://. Se le añade utm_source automáticamente.</small>
        </label>
        <label className="check">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Activo (cuenta clics)
        </label>
        {error && <div className="alert alert-err">{error}</div>}
      </div>
    </Modal>
  );
}
