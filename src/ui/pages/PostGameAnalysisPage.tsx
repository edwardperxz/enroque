import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import { Board } from '../components/Board';
import { ChessBoard } from '../../core/board';
import { PieceFactory } from '../../core/piece';
import type { PieceType } from '../../core/piece';
import type { Position, File, Rank } from '../../core/position';
import { ChartBar, CaretLeft, CaretRight, CaretDoubleLeft, CaretDoubleRight, Trophy, Handshake, SmileySad, HourglassMedium } from '@phosphor-icons/react';
import { useAuth } from '../../contexts/AuthContext';
import BackButton from '../components/BackButton';
import { PageHeader } from '../components/PageHeader';
import { PlayerStrip } from '../components/PlayerStrip';
import { MoveEntry, isSpecialMove } from '../components/MoveEntry';
import { buildAIAnalysis, isAIGameId } from '../../services/aiGameStore';
import './game/game.css';

interface AnalysisMove {
  id: string; moveNumber: number; playerColor: string; pieceType: string | null;
  from: string | null; to: string; captured: string | null; quality: string | null;
  cardPlayed: any; timestamp: string;
}

interface AnalysisData {
  gameId: string;
  players: { white: string; black: string };
  result: 'white' | 'black' | 'draw';
  /** Nombre del ganador (null en tablas). */
  winnerName?: string | null;
  /** false si la partida no llegó a cerrarse en el servidor. */
  finished?: boolean;
  duration: number;
  totalMoves: number;
  qualityBreakdown: {
    book: number; good: number; regular: number; mistake: number;
    bookPercent: number; goodPercent: number; regularPercent: number; mistakePercent: number;
  };
  keyMoments: { captures: any[]; checks: any[] };
  moves: AnalysisMove[];
  ratingChange: {
    player1: number; player2: number | null;
    player1Rating: number; player2Rating: number | null;
  } | null;
  /** Partida contra la IA: análisis calculado en el dispositivo, sin guardar. */
  local?: boolean;
  /** En partidas contra la IA, el color con el que empezó el jugador. */
  you?: 'white' | 'black';
}

const QUALITY_KEYS = ['BOOK', 'GOOD', 'REGULAR', 'MISTAKE'] as const;

const QUALITY_COLORS: Record<string, string> = {
  BOOK: 'var(--color-card-green)',
  GOOD: 'var(--color-card-blue)',
  REGULAR: 'var(--color-text-secondary)',
  MISTAKE: 'var(--color-card-red)',
};

const formatDuration = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
};

const parseSq = (sq: string | null | undefined): Position | null => {
  if (!sq || sq.length < 2) return null;
  const file = sq.charAt(0);
  const rank = parseInt(sq.charAt(1));
  if (file < 'a' || file > 'h' || isNaN(rank) || rank < 1 || rank > 8) return null;
  return { file: file as File, rank: rank as Rank };
};

const fileIdx = (f: string) => f.charCodeAt(0) - 97;

/**
 * Reproduce las jugadas sobre la posición inicial. Cubre capturas, enroque,
 * captura al paso y coronación; los efectos de cartas (+2, rescate del rey)
 * no quedan registrados como jugadas, así que no se pueden reproducir.
 */
const boardAtMove = (moves: AnalysisMove[], index: number): ChessBoard => {
  const board = new ChessBoard();
  board.setupInitialBoard();

  for (const m of moves.slice(0, index + 1)) {
    const kind = m.cardPlayed?.kind;
    const color = m.playerColor?.toLowerCase() === 'black' ? 'black' : 'white';

    // Jugadas de carta especial: Reverse y Skip no tocan el tablero.
    if (kind === 'reverse' || kind === 'skip') continue;

    // +2: vuelven las piezas recuperadas a su casilla.
    if (kind === 'restore') {
      for (const r of (m.cardPlayed?.restored ?? []) as Array<{ type: string; color?: string; square?: string }>) {
        const sq = parseSq(r.square ?? null);
        if (!sq) continue;
        const restoredPiece = PieceFactory.create(r.type as PieceType, (r.color === 'black' ? 'black' : r.color === 'white' ? 'white' : color), sq);
        restoredPiece.hasMoved = true;
        board.setPiece(restoredPiece, sq);
      }
      continue;
    }

    // Wild: cae la pieza que capturó al rey y el rey vuelve a esa casilla.
    if (kind === 'rescue') {
      const sq = parseSq(m.to);
      if (sq) {
        board.removePiece(sq);
        const king = PieceFactory.create('king', color, sq);
        king.hasMoved = true;
        board.setPiece(king, sq);
      }
      continue;
    }

    const from = parseSq(m.from);
    const to = parseSq(m.to);
    if (!from || !to) continue;
    const piece = board.getPieceAt(from);
    if (!piece) continue;

    const dx = fileIdx(to.file) - fileIdx(from.file);

    // Captura al paso: peón en diagonal hacia casilla vacía.
    if (piece.type === 'pawn' && dx !== 0 && !board.getPieceAt(to)) {
      board.removePiece({ file: to.file, rank: from.rank });
    }

    board.movePiece(from, to);

    // Enroque: el rey salta dos columnas y la torre lo cruza.
    if (piece.type === 'king' && Math.abs(dx) === 2) {
      const rookFrom: Position = { file: (dx > 0 ? 'h' : 'a') as File, rank: from.rank };
      const rookTo: Position = { file: String.fromCharCode(97 + fileIdx(from.file) + (dx > 0 ? 1 : -1)) as File, rank: from.rank };
      if (board.getPieceAt(rookFrom)) board.movePiece(rookFrom, rookTo);
    }

    // Coronación: el registro guarda el tipo final de la pieza.
    const finalType = (m.pieceType || '').toLowerCase() as PieceType;
    if (piece.type === 'pawn' && (to.rank === 8 || to.rank === 1)) {
      const promoted = PieceFactory.create(finalType && finalType !== 'pawn' ? finalType : 'queen', piece.color, to);
      promoted.hasMoved = true;
      board.setPiece(promoted, to);
    }
  }
  return board;
};

export const PostGameAnalysis: React.FC = () => {
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** -1 = posición inicial. */
  const [replayMoveIndex, setReplayMoveIndex] = useState(-1);
  const listRef = useRef<HTMLOListElement>(null);

  /** Las partidas de prueba sin cuenta no tienen análisis: el análisis es para registrados. */
  const guestBlocked = !user && !!id && isAIGameId(id);

  useEffect(() => {
    soundManager.init();
    if (!id || authLoading || guestBlocked) return;
    loadAnalysis(id);
  }, [id, authLoading, guestBlocked]);

  const loadAnalysis = async (gameId: string) => {
    try {
      setLoading(true);
      setError('');
      // Contra la IA no hay nada en el servidor: el análisis se calcula aquí, al momento.
      if (isAIGameId(gameId)) {
        const local = buildAIAnalysis(gameId, {
          me: user?.username || localStorage.getItem('playerName') || t('game:you'),
          ai: (d) => `${t('game:aiOpponent')} · ${t(`ai:difficulty.${d}`)}`,
        });
        if (!local) throw new Error(t('analysis:aiExpired'));
        setAnalysis(local as AnalysisData);
        setReplayMoveIndex(-1);
        return;
      }
      const res = await fetch(`/api/users/game/${gameId}/analysis`);
      if (!res.ok) {
        throw new Error(t('analysis:loadError'));
      }
      const data = await res.json();
      setAnalysis(data);
      setReplayMoveIndex(-1);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Calidad siempre en mayúsculas (las partidas antiguas la guardaban en minúsculas
  // y el análisis no la contaba).
  const moves = useMemo(
    () => (analysis?.moves ?? []).map((m) => ({ ...m, quality: m.quality ? String(m.quality).toUpperCase() : null })),
    [analysis]
  );
  const lastIndex = moves.length - 1;

  const replayBoard = useMemo(() => boardAtMove(moves, replayMoveIndex), [moves, replayMoveIndex]);

  const goTo = useCallback((i: number) => {
    setReplayMoveIndex(Math.max(-1, Math.min(lastIndex, i)));
  }, [lastIndex]);

  // Flechas del teclado para recorrer la partida.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(replayMoveIndex - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(replayMoveIndex + 1); }
      else if (e.key === 'Home') { e.preventDefault(); goTo(-1); }
      else if (e.key === 'End') { e.preventDefault(); goTo(lastIndex); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, replayMoveIndex, lastIndex]);

  // Mantener la jugada activa visible en la lista.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('.is-current');
    el?.scrollIntoView({ block: 'nearest' });
  }, [replayMoveIndex]);

  // Sonido de pieza al cambiar de jugada (mismos sonidos que en la partida).
  const prevIndexRef = useRef(replayMoveIndex);
  useEffect(() => {
    if (prevIndexRef.current === replayMoveIndex) return;
    prevIndexRef.current = replayMoveIndex;
    const m = replayMoveIndex >= 0 ? moves[replayMoveIndex] : null;
    if (!m) { soundManager.play('move'); return; }
    soundManager.play(m.captured ? 'capture' : 'move');
    if (m.captured === 'king') soundManager.play('king-capture');
  }, [replayMoveIndex, moves]);

  const currentMove = replayMoveIndex >= 0 ? moves[replayMoveIndex] : null;
  const lastMove = currentMove ? (() => {
    const from = parseSq(currentMove.from);
    const to = parseSq(currentMove.to);
    return from && to ? { from, to } : null;
  })() : null;

  if (!authLoading && guestBlocked) return <Navigate to="/register" replace />;

  if (loading) {
    return (
      <div className="analysis-page">
        <div className="analysis-container">
          <div className="loading-state">{t('analysis:loading')}</div>
        </div>
      </div>
    );
  }

  if (error || !analysis) {
    return (
      <div className="analysis-page">
        <div className="analysis-container">
          <BackButton to={id && isAIGameId(id) ? '/play-ai' : '/history'} />
          <div className="dashboard-error" role="alert">
            <span>{error || t('analysis:notFound')}</span>
          </div>
        </div>
      </div>
    );
  }

  const { qualityBreakdown, players, duration, totalMoves, result } = analysis;

  // Resultado contado a quien lo mira: Victoria / Derrota si jugó, o quién ganó si no.
  const winnerName = analysis.winnerName ?? (result === 'white' ? players.white : result === 'black' ? players.black : null);
  // Contra la IA siempre jugó quien mira (la partida solo existe en su dispositivo).
  const me = analysis.local && analysis.you ? players[analysis.you] : user?.username;
  const iPlayed = !!me && (me === players.white || me === players.black);
  const backTo = analysis.local ? '/play-ai' : '/history';
  let resultTone: 'win' | 'loss' | 'draw' | 'neutral' | 'ongoing';
  let resultLabel: string;
  let ResultIcon: React.ElementType;
  if (analysis.finished === false) {
    resultTone = 'ongoing'; resultLabel = t('analysis:result.ongoing'); ResultIcon = HourglassMedium;
  } else if (result === 'draw' || !winnerName) {
    resultTone = 'draw'; resultLabel = t('analysis:result.draw'); ResultIcon = Handshake;
  } else if (iPlayed && winnerName === me) {
    resultTone = 'win'; resultLabel = t('analysis:result.youWon'); ResultIcon = Trophy;
  } else if (iPlayed) {
    resultTone = 'loss'; resultLabel = t('analysis:result.youLost', { name: winnerName }); ResultIcon = SmileySad;
  } else {
    resultTone = 'neutral'; resultLabel = t('analysis:result.winner', { name: winnerName }); ResultIcon = Trophy;
  }
  const qualityRows = [
    { key: 'BOOK', label: t('analysis:moveQuality.book'), value: qualityBreakdown.book, percent: qualityBreakdown.bookPercent },
    { key: 'GOOD', label: t('analysis:moveQuality.good'), value: qualityBreakdown.good, percent: qualityBreakdown.goodPercent },
    { key: 'REGULAR', label: t('analysis:moveQuality.regular'), value: qualityBreakdown.regular, percent: qualityBreakdown.regularPercent },
    { key: 'MISTAKE', label: t('analysis:moveQuality.mistake'), value: qualityBreakdown.mistake, percent: qualityBreakdown.mistakePercent },
  ];
  const qualityLabel = (q: string | null) => {
    const row = qualityRows.find((r) => r.key === q);
    return row ? row.label : q;
  };

  // Cambio de rating de cada jugador. El jugador 1 es quien creó la sala, que no
  // siempre juega con blancas: se usa el nombre que manda el servidor.
  const rc: any = analysis.ratingChange;
  const unrated = !!rc && rc.rated === false;
  const ratingChips: Array<{ name: string; delta: number }> = [];
  if (rc && !unrated) {
    ratingChips.push({ name: rc.player1Name ?? players.white, delta: rc.player1 });
    if (rc.player2 !== null && rc.player2 !== undefined) {
      ratingChips.push({ name: rc.player2Name ?? players.black, delta: rc.player2 });
    }
  }

  return (
    <div className="analysis-page gp-embedded">
      <div className="gp-embedded-head">
        <BackButton to={backTo} />
      </div>

      <div className="an-top">
        <PageHeader
          icon={ChartBar}
          color="blue"
          kicker={t('common:pageKicker.analysis')}
          title={t('analysis:title')}
          subtitle={`${players.white} vs ${players.black}`}
        />

        <div className="an-summary">
          <div className={`an-result an-result--${resultTone}`} role="status">
            <ResultIcon size={22} weight="fill" />
            <span>{resultLabel}</span>
          </div>
          <div className="an-stat"><span>{t('analysis:duration')}</span><strong>{formatDuration(duration)}</strong></div>
          <div className="an-stat"><span>{t('analysis:moves')}</span><strong>{totalMoves}</strong></div>
          <div className="an-stat"><span>{t('analysis:captures')}</span><strong>{analysis.keyMoments.captures.length}</strong></div>
          {analysis.local && (
            <div className="an-stat"><span>{t('analysis:ratingLabel')}</span><strong>{t('analysis:aiUnrated')}</strong></div>
          )}
          {unrated && (
            <div className="an-stat"><span>{t('analysis:ratingLabel')}</span><strong>{t('analysis:unrated')}</strong></div>
          )}
          {ratingChips.map((r) => (
            <div key={r.name} className="an-stat">
              <span>{t('analysis:ratingOf', { name: r.name })}</span>
              <strong className={r.delta >= 0 ? 'rating-up' : 'rating-down'}>{r.delta >= 0 ? '+' : ''}{r.delta}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="gp-stage">
        <section className="gp-board-col" aria-label={t('analysis:replay.title')}>
          <PlayerStrip position="top" name={players.black} color="black" active={currentMove?.playerColor?.toLowerCase() === 'black'} />
          <div className="gp-board-area">
            <Board
              board={replayBoard}
              onSquareClick={() => {}}
              interactive={false}
              selectedPiece={null}
              validMoves={[]}
              playerColor="white"
              lastMove={lastMove}
            />
          </div>
          <PlayerStrip position="bottom" name={players.white} color="white" active={currentMove?.playerColor?.toLowerCase() === 'white'} />

          <div className="an-controls" role="group" aria-label={t('analysis:replay.title')}>
            <button type="button" className="an-ctrl" onClick={() => goTo(-1)} disabled={replayMoveIndex < 0} aria-label={t('analysis:replay.first')}>
              <CaretDoubleLeft size={20} weight="bold" />
            </button>
            <button type="button" className="an-ctrl" onClick={() => goTo(replayMoveIndex - 1)} disabled={replayMoveIndex < 0} aria-label={t('analysis:replay.prev')}>
              <CaretLeft size={20} weight="bold" />
            </button>
            <span className="an-counter" aria-live="polite">
              {replayMoveIndex >= 0 ? t('analysis:replay.moveXofY', { x: replayMoveIndex + 1, y: moves.length }) : t('analysis:replay.initialPosition')}
              {currentMove?.quality && (
                <span className="an-quality-badge" style={{ backgroundColor: QUALITY_COLORS[currentMove.quality] || QUALITY_COLORS.REGULAR }}>
                  {qualityLabel(currentMove.quality)}
                </span>
              )}
            </span>
            <button type="button" className="an-ctrl" onClick={() => goTo(replayMoveIndex + 1)} disabled={replayMoveIndex >= lastIndex} aria-label={t('analysis:replay.next')}>
              <CaretRight size={20} weight="bold" />
            </button>
            <button type="button" className="an-ctrl" onClick={() => goTo(lastIndex)} disabled={replayMoveIndex >= lastIndex} aria-label={t('analysis:replay.last')}>
              <CaretDoubleRight size={20} weight="bold" />
            </button>
          </div>
          <p className="an-hint">{t('analysis:replay.keyboardHint')}</p>
        </section>

        <aside className="gp-side an-side">
          <section className="an-panel">
            <h3 className="an-panel-title">{t('analysis:moveQuality.title')}</h3>
            <div className="an-quality-stack" aria-hidden="true">
              {qualityRows.map((q) => q.percent > 0 && (
                <span key={q.key} style={{ width: `${q.percent}%`, backgroundColor: QUALITY_COLORS[q.key] }} />
              ))}
            </div>
            <ul className="an-quality-list">
              {qualityRows.map((q) => (
                <li key={q.key}>
                  <span className="an-quality-dot" style={{ backgroundColor: QUALITY_COLORS[q.key] }} />
                  <span className="an-quality-label">{q.label}</span>
                  <strong>{q.value}</strong>
                  <span className="an-quality-pct">{q.percent}%</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="gp-history" aria-label={t('analysis:moves')}>
            <div className="gp-history-head">
              <span>{t('analysis:moves')}</span>
              <span className="gp-history-count">{moves.length}</span>
            </div>
            <ol className="gp-history-list" ref={listRef}>
              {moves.length === 0 && (
                <li className="gp-history-empty">{t('game:infoPanel.noMoves')}</li>
              )}
              {moves.map((m, i) => {
                const color = m.playerColor?.toLowerCase() === 'black' ? 'black' : 'white';
                const entry = {
                  kind: m.cardPlayed?.kind ?? 'move',
                  player: color,
                  piece: m.pieceType,
                  from: m.from,
                  to: m.to,
                  captured: m.captured,
                  restored: m.cardPlayed?.restored,
                  army: m.cardPlayed?.army,
                };
                return (
                  <li key={m.id} className={`gp-history-item an-move ${color === 'white' ? 'is-mine' : 'is-theirs'} ${i === replayMoveIndex ? 'is-current' : ''}${isSpecialMove(entry) ? ' is-special' : ''}`}>
                    <button type="button" className="an-move-btn" onClick={() => goTo(i)} aria-current={i === replayMoveIndex ? 'step' : undefined}>
                      <span className="gp-history-n">{i + 1}</span>
                      <MoveEntry move={entry} />
                      {m.quality && QUALITY_KEYS.includes(m.quality as any) && (
                        <span className="an-move-quality" style={{ backgroundColor: QUALITY_COLORS[m.quality] }} title={qualityLabel(m.quality) || ''} />
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>

          <button
            type="button"
            className="an-cta"
            onClick={() => { soundManager.play('button-click'); navigate(analysis.local ? '/play-ai' : '/dashboard'); }}
          >
            {t('analysis:playAgain')}
          </button>
          {analysis.local && <p className="an-hint">{t('analysis:aiTemporary')}</p>}
        </aside>
      </div>
    </div>
  );
};
