import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowsClockwise, Prohibit, ArrowCounterClockwise, ShieldCheck } from '@phosphor-icons/react';
import { PieceSvg } from './PieceSvg';
import type { MoveKind } from '../../core/game-state';

type Color = 'white' | 'black';

/** Datos mínimos de una entrada del historial (partida, espectador o análisis). */
export interface MoveEntryData {
  kind?: MoveKind | string | null;
  player?: string | null;
  piece?: string | null;
  from?: string | null;
  to?: string | null;
  captured?: string | null;
  restored?: { type: string; color?: string; square?: string }[] | null;
  army?: string | null;
}

const asColor = (c?: string | null): Color => (String(c || '').toLowerCase() === 'black' ? 'black' : 'white');
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

const Piece: React.FC<{ type: string; color: Color }> = ({ type, color }) => (
  <PieceSvg piece={{ type: type.toLowerCase(), color, hasMoved: false, position: null } as any} />
);

const SPECIAL_ICON: Record<string, React.ElementType> = {
  reverse: ArrowsClockwise,
  skip: Prohibit,
  restore: ArrowCounterClockwise,
  rescue: ShieldCheck,
};

/** ¿Es una jugada de carta especial (no un movimiento de pieza)? */
export const isSpecialMove = (m: MoveEntryData): boolean =>
  !!m.kind && m.kind !== 'move' && m.kind in SPECIAL_ICON;

/**
 * Contenido de una entrada del historial.
 * ENROQUE no es ajedrez común: además de los movimientos de pieza registra
 * Reverse (cambio de bando), Skip (turno perdido), +2 (piezas recuperadas) y el
 * rescate del rey con el Wild (vuelve el rey y cae la pieza que lo capturó).
 * `compact` es la versión corta para la tira horizontal de jugadas.
 */
export const MoveEntry: React.FC<{ move: MoveEntryData; compact?: boolean }> = ({ move, compact = false }) => {
  const { t } = useTranslation();
  const color = asColor(move.player);

  if (!isSpecialMove(move)) {
    const piece = (move.piece || '').toLowerCase();
    if (compact) {
      return (
        <>
          {piece && piece !== '?' && <Piece type={piece} color={color} />}
          {move.captured && <span aria-hidden="true">×</span>}
          {move.to}
        </>
      );
    }
    return (
      <>
        {piece && piece !== '?' && (
          <span className="gp-history-piece"><Piece type={piece} color={color} /></span>
        )}
        <span className="gp-history-sq">{move.from || '?'}<span aria-hidden="true">→</span>{move.to}</span>
        {move.captured && (
          <span className="gp-history-cap" title={t(`common:pieces.${move.captured.toLowerCase()}`)}>
            ×<Piece type={move.captured} color={other(color)} />
          </span>
        )}
      </>
    );
  }

  const kind = String(move.kind);
  const Icon = SPECIAL_ICON[kind];
  const restored = move.restored ?? [];

  if (compact) {
    return (
      <span className={`gp-special gp-special--${kind}`}>
        <Icon weight="bold" aria-hidden="true" />
        {t(`game:history.${kind}Short`)}
      </span>
    );
  }

  let detail: React.ReactNode = null;
  if (kind === 'reverse') {
    detail = <span className="gp-history-note">{t('game:history.reverseDetail')}</span>;
  } else if (kind === 'skip') {
    detail = <span className="gp-history-note">{t('game:history.skipDetail')}</span>;
  } else if (kind === 'restore') {
    detail = restored.length > 0 ? (
      <span className="gp-history-restored" title={restored.map((p) => `${t(`common:pieces.${p.type}`)} ${p.square ?? ''}`).join(', ')}>
        {restored.map((p, i) => (
          <span key={i} className="gp-history-piece"><Piece type={p.type} color={asColor(p.color ?? move.player)} /></span>
        ))}
      </span>
    ) : (
      <span className="gp-history-note">{t('game:history.restoreNone')}</span>
    );
  } else if (kind === 'rescue') {
    detail = (
      <>
        <span className="gp-history-piece"><Piece type="king" color={color} /></span>
        <span className="gp-history-sq">{move.to}</span>
        {move.captured && (
          <span className="gp-history-cap" title={t(`common:pieces.${move.captured.toLowerCase()}`)}>
            ×<Piece type={move.captured} color={other(color)} />
          </span>
        )}
      </>
    );
  }

  return (
    <>
      <span className={`gp-special gp-special--${kind}`} title={t(`game:history.${kind}Title`)}>
        <Icon weight="bold" aria-hidden="true" />
        {t(`game:history.${kind}Short`)}
      </span>
      {detail}
    </>
  );
};

export default MoveEntry;
