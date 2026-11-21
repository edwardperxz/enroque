import { useState } from 'react';
import { api, fmtDay, fmtNum, fmtRel, qs } from '../api';
import { BarChart, HBars } from '../charts';
import { Card, ErrorBox, Kpi, PageHead, RANGE_OPTIONS, Segmented, Spinner, useAsync } from '../ui';
import { navigate } from '../App';

type Series = { day: string; count: number }[];
type Overview = {
  days: number;
  totals: Record<string, number>;
  series: { signups: Series; games: Series; matches: Series; clicks: Series };
  clicksBySource: { source: string; clicks: number }[];
  ratingBuckets: { bucket: number; count: number }[];
  recentUsers: { id: string; username: string; email: string; createdAt: string; rating: number }[];
  topPlayers: { id: string; username: string; rating: number; gamesPlayed: number; gamesWon: number }[];
};

const toPoints = (s: Series) => s.map((d) => ({ label: fmtDay(d.day), value: d.count, hint: fmtDay(d.day) }));
const sum = (s: Series) => s.reduce((a, d) => a + d.count, 0);

export function OverviewPage() {
  const [days, setDays] = useState(30);
  const { data, error, loading, reload } = useAsync(() => api<Overview>(`/overview${qs({ days })}`), [days]);

  return (
    <>
      <PageHead title="Resumen" sub="Cómo va ENROQUE: usuarios, partidas y tráfico de redes.">
        <Segmented label="Periodo" value={days} options={RANGE_OPTIONS} onChange={setDays} />
      </PageHead>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && (
        <>
          <div className="kpis">
            <Kpi label="Usuarios" value={fmtNum(data.totals.users)} note={`+${fmtNum(data.totals.newUsers)} en ${days} días`} />
            <Kpi label="Activos (7 días)" value={fmtNum(data.totals.active7d)} note={`${fmtNum(data.totals.active1d)} en las últimas 24 h`} />
            <Kpi
              label="Conectados ahora"
              value={
                <span className="row" style={{ gap: 8 }}>
                  {data.totals.online > 0 && <span className="dot" />}
                  {fmtNum(data.totals.online)}
                </span>
              }
              note="con sesión iniciada"
            />
            <Kpi label="Partidas en curso" value={fmtNum(data.totals.gamesPlaying)} note={`${fmtNum(data.totals.gamesWaiting)} salas esperando`} />
            <Kpi label="Partidas jugadas" value={fmtNum(data.totals.matchesRange)} note={`en ${days} días · sin bots (${fmtNum(data.totals.botMatchesRange ?? 0)} contra bots)`} />
            <Kpi label="Clics de redes" value={fmtNum(data.totals.clicksRange)} note={`${fmtNum(data.totals.clicksTotal)} en total`} />
          </div>

          <div className="grid grid-2" style={{ marginBottom: 16 }}>
            <Card title="Registros por día" sub={`${fmtNum(sum(data.series.signups))} nuevos usuarios`}>
              <BarChart data={toPoints(data.series.signups)} unit="registros" />
            </Card>
            <Card title="Partidas terminadas por día" sub={`${fmtNum(sum(data.series.matches))} partidas`}>
              <BarChart data={toPoints(data.series.matches)} unit="partidas" />
            </Card>
            <Card
              title="Clics en enlaces de redes por día"
              sub={`${fmtNum(sum(data.series.clicks))} clics`}
              actions={
                <button className="btn btn-sm" onClick={() => navigate('enlaces')}>
                  Ver enlaces
                </button>
              }
            >
              <BarChart data={toPoints(data.series.clicks)} unit="clics" />
            </Card>
            <Card title="Clics por red" sub={`Últimos ${days} días`}>
              <HBars data={data.clicksBySource.map((r) => ({ label: r.source, value: r.clicks }))} empty="Aún no hay clics en este periodo" />
            </Card>
          </div>

          <div className="grid grid-3">
            <Card title="Distribución de rating" sub="Usuarios por tramo de 100 puntos">
              <BarChart
                height={200}
                unit="usuarios"
                data={data.ratingBuckets.map((b) => ({ label: String(b.bucket), value: b.count, hint: `${b.bucket}–${b.bucket + 99}` }))}
              />
            </Card>
            <Card
              title="Últimos registros"
              actions={
                <button className="btn btn-sm" onClick={() => navigate('usuarios')}>
                  Todos
                </button>
              }
            >
              <div className="list">
                {data.recentUsers.map((u) => (
                  <button key={u.id} className="list-item list-btn" onClick={() => navigate('usuarios', u.id)}>
                    <div className="grow">
                      <b>{u.username}</b>
                      <small>{u.email}</small>
                    </div>
                    <small className="muted">{fmtRel(u.createdAt)}</small>
                  </button>
                ))}
                {data.recentUsers.length === 0 && <div className="empty">Sin usuarios</div>}
              </div>
            </Card>
            <Card title="Mejores jugadores">
              <div className="list">
                {data.topPlayers.map((u, i) => (
                  <button key={u.id} className="list-item list-btn" onClick={() => navigate('usuarios', u.id)}>
                    <span className="badge">{i + 1}</span>
                    <div className="grow">
                      <b>{u.username}</b>
                      <small>
                        {fmtNum(u.gamesPlayed)} partidas · {fmtNum(u.gamesWon)} victorias
                      </small>
                    </div>
                    <b>{fmtNum(u.rating)}</b>
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
