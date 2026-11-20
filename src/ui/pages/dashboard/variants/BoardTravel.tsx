import React, { Suspense, lazy, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useRankedLock } from '../useRankedLock';
import { ArrowRight } from '@phosphor-icons/react';
import { SECTIONS } from '../sections';
import { MiniCard } from '../SectionCard';
import { JoinRoomForm } from '../JoinRoomForm';
import { StatsStrip } from '../StatsStrip';
import { RecentGames } from '../RecentGames';
import { greetingKey, type useDashboardData } from '../useDashboardData';
import { soundManager } from '../../../../services/soundManager';

const BoardScene = lazy(() => import('../three/BoardScene'));

type Data = ReturnType<typeof useDashboardData>;

export const BoardTravel: React.FC<{ data: Data }> = ({ data }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const rankedLock = useRankedLock();
  /**
   * preview: lo que señala el cursor ahora mismo (resalta casilla y leyenda).
   * target: el último objetivo señalado; se MANTIENE al sacar el cursor
   *   (antes todo volvía a "Partida online").
   * pinned: lo elegido con clic/Enter; fija el panel lateral para que pasar el
   *   cursor por otras casillas no lo cambie (antes desmontaba el formulario de
   *   "Unirse con código" mientras escribías).
   */
  const [preview, setPreview] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [travel, setTravel] = useState<number | null>(null);
  const [occupied, setOccupied] = useState<number | null>(null);
  /** Sección del panel: la elegida o, si no hay, el último objetivo señalado. */
  const current = pinned ?? target;
  const shown = current ?? 0;
  /** Casilla resaltada en 3D: la que señala el cursor; si no, el objetivo vigente (ninguna al cargar). */
  const highlighted = preview ?? current ?? -1;
  const section = SECTIONS[shown];

  const hover = useCallback((i: number) => {
    setPreview(i);
    setTarget(i);
  }, []);
  const Icon = section.icon;

  // Iconos de las secciones serializados a SVG para pintarlos en las cartas 3D
  const iconHost = useRef<HTMLDivElement>(null);
  const [iconSvgs, setIconSvgs] = useState<Record<string, string>>({});
  useLayoutEffect(() => {
    const host = iconHost.current;
    if (!host) return;
    const out: Record<string, string> = {};
    host.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
      const svg = el.querySelector('svg');
      if (svg) out[el.dataset.icon!] = new XMLSerializer().serializeToString(svg);
    });
    setIconSvgs(out);
  }, []);

  const labels = useMemo(
    () => Object.fromEntries(SECTIONS.map((s) => [s.id, t(`dashboard:sections.${s.id}.title`)])),
    [t],
  );

  const select = useCallback((i: number) => {
    setPinned(i);
    if (travel !== null) return;
    soundManager.play('move');
    setOccupied(null);
    setTravel(i);
  }, [travel]);

  const arrive = useCallback((i: number) => {
    const s = SECTIONS[i];
    setTravel(null);
    setOccupied(i);
    if (s.id === 'ranked' && rankedLock.locked) {
      // Competitivo bloqueado: el panel muestra el progreso, no se navega
    } else if (s.route) {
      soundManager.play('card-draw');
      window.setTimeout(() => navigate(s.route!), 220);
    } else {
      // "Unirse" no navega: enfoca el formulario del panel
      window.setTimeout(() => document.getElementById('dsh-join-code')?.focus({ preventScroll: true }), 50);
    }
  }, [navigate, rankedLock.locked]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const n = SECTIONS.length;
    const from = highlighted < 0 ? -1 : highlighted;
    // Con teclado, moverse también fija la sección (no hay "cursor" que la previsualice)
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setPinned((from + 1) % n);
      setPreview(null);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setPinned((from - 1 + n) % n);
      setPreview(null);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      select(Math.max(0, highlighted));
    }
  };

  return (
    <div className="dsh-variant dsh-board">
      <header className="dsh-hero dsh-hero--compact">
        <img src="/logo-principal.svg" alt="ENROQUE" className="dsh-hero-logo" />
        <div className="dsh-hero-text">
          <span className="dsh-kicker">{t('dashboard:board.title')}</span>
          <h1 className="dsh-hero-title">{t(greetingKey(), { username: data.user?.username })}</h1>
          <p className="dsh-hero-sub">{t('dashboard:board.instructions')}</p>
        </div>
      </header>

      <StatsStrip stats={data.stats} />

      <div className="dsh-board-layout">
        <div
          className="dsh-board-stage"
          tabIndex={0}
          role="group"
          aria-label={`${t('dashboard:board.title')}. ${t('dashboard:board.keyboardHint')}`}
          aria-describedby="dsh-board-live"
          onKeyDown={onKeyDown}
          onMouseLeave={() => setPreview(null)}
        >
          <Suspense fallback={<div className="dsh-stage-loading">{t('dashboard:board.loading')}</div>}>
            <BoardScene
              sections={SECTIONS}
              labels={labels}
              iconSvgs={iconSvgs}
              activeIndex={highlighted}
              occupiedIndex={occupied}
              travelIndex={travel}
              onHover={hover}
              onSelect={select}
              onArrive={arrive}
            />
          </Suspense>
          <small className="dsh-stage-hint">{t('dashboard:board.keyboardHint')}</small>
          <span id="dsh-board-live" className="visually-hidden" aria-live="polite">{labels[section.id]}</span>
        </div>

        <aside className={`dsh-board-panel dsh-c-${section.color}`}>
          <div className="dsh-board-detail" key={section.id}>
            <MiniCard section={section} size="lg" showIcon />
            <h2 className="dsh-board-detail-title"><Icon size={22} weight="fill" /> {labels[section.id]}</h2>
            <p className="dsh-board-detail-desc">{t(`dashboard:sections.${section.id}.desc`)}</p>
            {section.id === 'join' ? (
              <JoinRoomForm />
            ) : section.id === 'ranked' && rankedLock.locked ? (
              <button type="button" className="dsh-btn dsh-btn--ghost dsh-btn--locked" disabled>
                {t('dashboard:rankedLock.progress', { played: rankedLock.played, required: rankedLock.required })}
              </button>
            ) : (
              <button type="button" className={`dsh-btn dsh-btn--${section.color}`} onClick={() => select(shown)} disabled={travel !== null}>
                {t('dashboard:board.jumpTo', { section: labels[section.id] })} <ArrowRight size={18} weight="bold" />
              </button>
            )}
          </div>

          <ul className="dsh-board-legend" onMouseLeave={() => setPreview(null)}>
            {SECTIONS.map((s, i) => {
              const SIcon = s.icon;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`dsh-legend-btn dsh-c-${s.color} ${i === current ? 'is-active' : ''} ${i === preview && i !== current ? 'is-preview' : ''}`}
                    aria-pressed={i === current}
                    onMouseEnter={() => hover(i)}
                    onFocus={() => hover(i)}
                    onBlur={() => setPreview(null)}
                    onClick={() => select(i)}
                  >
                    <SIcon size={16} weight="fill" />
                    <span>{labels[s.id]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      <RecentGames games={data.recent} loading={data.loadingRecent} />

      {/* Fuente oculta de los iconos (se serializan para las texturas 3D) */}
      <div ref={iconHost} hidden aria-hidden="true">
        {SECTIONS.map((s) => {
          const SIcon = s.icon;
          return <span key={s.id} data-icon={s.id}><SIcon size={160} weight="fill" color="#000000" /></span>;
        })}
      </div>
    </div>
  );
};
