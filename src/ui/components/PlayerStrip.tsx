import React from 'react';
import { useTranslation } from 'react-i18next';
import { Robot, ShieldCheck, Timer } from '@phosphor-icons/react';
import { PieceSvg } from './PieceSvg';
import type { Piece, PieceType } from '../../core/piece';

type ArmyColor = 'white' | 'black';

/** Valor material clásico, para ordenar capturas y calcular la ventaja. */
const PIECE_VALUE: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const PIECE_ORDER: PieceType[] = ['queen', 'rook', 'bishop', 'knight', 'pawn', 'king'];

export const materialOf = (pieces: Array<{ type: string }>): number =>
  pieces.reduce((sum, p) => sum + (PIECE_VALUE[p.type] ?? 0), 0);

interface PlayerStripProps {
  name: string;
  /** Ejército que maneja este jugador ahora mismo. */
  color: ArmyColor;
  /** Línea secundaria (p. ej. "Tú", "IA · Medio"). */
  subtitle?: string;
  isAI?: boolean;
  /** Le toca jugar. */
  active?: boolean;
  /** Piezas rivales que este jugador ha capturado. */
  captured?: Array<Pick<Piece, 'type' | 'color'>>;
  /** Ventaja material sobre el rival (solo se muestra si es > 0). */
  advantage?: number;
  /** Segundos restantes del turno (solo para el jugador activo). */
  timer?: number | null;
  movesRemaining?: number;
  thinking?: boolean;
  hasShield?: boolean;
  /** Rival conectado a la sala (undefined = no se muestra el indicador). */
  online?: boolean;
  /** Posición respecto al tablero: define el redondeo y la sombra. */
  position: 'top' | 'bottom';
}

const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const PlayerStrip: React.FC<PlayerStripProps> = ({
  name, color, subtitle, isAI, active, captured = [], advantage = 0,
  timer, movesRemaining = 0, thinking, hasShield, online, position,
}) => {
  const { t } = useTranslation();

  // Agrupar capturas por tipo, de mayor a menor valor (como en un tablero real).
  const groups = PIECE_ORDER
    .map((type) => ({ type, pieces: captured.filter((p) => p.type === type) }))
    .filter((g) => g.pieces.length > 0);

  const showTimer = active && timer !== null && timer !== undefined && timer > 0;

  return (
    <div
      className={`gp-strip gp-strip--${position} ${active ? 'is-active' : ''}`}
      aria-label={name}
    >
      <span className={`gp-avatar gp-avatar--${color}`} aria-hidden="true">
        {isAI ? (
          <Robot weight="fill" />
        ) : (
          <PieceSvg piece={{ id: `strip-${color}`, type: 'king', color, position: null, hasMoved: false, originalColor: color } as Piece} />
        )}
      </span>

      <div className="gp-strip-id">
        <span className="gp-strip-name">
          {online !== undefined && (
            <span
              className={`gp-online-dot ${online ? 'is-online' : 'is-offline'}`}
              role="img"
              aria-label={online ? t('game:presence.online') : t('game:presence.offline')}
              title={online ? t('game:presence.online') : t('game:presence.offline')}
            />
          )}
          {name}
          {hasShield && (
            <span className="gp-strip-shield" title={t('game:infoPanel.shieldTooltip')}>
              <ShieldCheck weight="fill" aria-label={t('game:infoPanel.shield')} />
            </span>
          )}
        </span>
        <span className="gp-strip-sub">
          <span className={`gp-army-dot gp-army-dot--${color}`} aria-hidden="true" />
          {subtitle ?? t(`common:colors.${color}`)}
        </span>
      </div>

      <div className="gp-captured" aria-label={t('game:infoPanel.capturedPieces')}>
        {groups.map((g) => (
          <span key={g.type} className="gp-captured-group" title={`${g.pieces.length} × ${t(`common:pieces.${g.type}`)}`}>
            {g.pieces.map((p, i) => (
              <span key={i} className="gp-captured-piece">
                <PieceSvg piece={{ id: `cap-${g.type}-${i}`, type: p.type, color: p.color, position: null, hasMoved: false, originalColor: p.color } as Piece} />
              </span>
            ))}
          </span>
        ))}
        {advantage > 0 && <span className="gp-advantage">+{advantage}</span>}
      </div>

      <div className="gp-strip-state">
        {thinking ? (
          <span className="gp-thinking" role="status">
            <span className="gp-thinking-dots" aria-hidden="true"><i /><i /><i /></span>
            <span className="gp-thinking-label">{t('game:statusChips.thinking')}</span>
          </span>
        ) : active && movesRemaining > 0 ? (
          <span className="gp-moves" title={t('game:movesRemaining', { count: movesRemaining })}>
            <strong>{movesRemaining}</strong>
            <span>{t('game:turnBar.movesShort', { count: movesRemaining })}</span>
          </span>
        ) : null}
        {showTimer && (
          <span className={`gp-timer ${timer! <= 30 ? 'is-warning' : ''}`}>
            <Timer weight="bold" aria-hidden="true" />
            {formatTime(timer!)}
          </span>
        )}
      </div>
    </div>
  );
};
