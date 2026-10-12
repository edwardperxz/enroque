import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import { Board } from '../components/Board';
import { ChessBoard } from '../../core/board';
import type { Position, File, Rank } from '../../core/position';
import { ChartBar, X } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';

interface AnalysisData {
  gameId: string;
  players: { white: string; black: string };
  result: 'white' | 'black' | 'draw';
  duration: number;
  totalMoves: number;
  qualityBreakdown: {
    book: number; good: number; regular: number; mistake: number;
    bookPercent: number; goodPercent: number; regularPercent: number; mistakePercent: number;
  };
  keyMoments: { captures: any[]; checks: any[] };
  moves: Array<{
    id: string; moveNumber: number; playerColor: string; pieceType: string | null;
    from: string | null; to: string; captured: string | null; quality: string | null;
    cardPlayed: any; timestamp: string;
  }>;
  ratingChange: {
    player1: number; player2: number | null;
    player1Rating: number; player2Rating: number | null;
  } | null;
}

const QUALITY_COLORS: Record<string, string> = {
  BOOK: 'var(--color-card-green)',
  GOOD: 'var(--color-card-blue)',
  REGULAR: 'var(--color-text-secondary)',
  MISTAKE: 'var(--color-card-red)',
};

const QUALITY_LABELS: Record<string, string> = {
  BOOK: 'Libro',
  GOOD: 'Buena',
  REGULAR: 'Normal',
  MISTAKE: 'Error',
};

const formatDuration = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s}s`;
};

export const PostGameAnalysis: React.FC = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Replay state
  const [replayMoveIndex, setReplayMoveIndex] = useState(-1);
  const [replayBoard, setReplayBoard] = useState<any>(null);

  useEffect(() => {
    soundManager.init();
    if (!id) return;
    loadAnalysis(id);
  }, [id]);

  const loadAnalysis = async (gameId: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/users/game/${gameId}/analysis`);
      if (!res.ok) {
        throw new Error('No se pudo cargar el anlisis');
      }
      const data = await res.json();
      setAnalysis(data);
      setReplayMoveIndex(-1);
      setReplayBoard(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const buildBoardAtMove = useCallback((moveIndex: number) => {
    if (!analysis) return;

    // Start from initial position
    const board = new ChessBoard();

    // Apply moves up to moveIndex
    const movesToApply = analysis.moves.slice(0, moveIndex + 1);

    for (const m of movesToApply) {
      if (m.from && m.to) {
        const fromPos: Position = { file: m.from as File, rank: parseInt(m.from.slice(-1)) as Rank };
        const toPos: Position = { file: m.to.charAt(0) as File, rank: parseInt(m.to.charAt(1)) as Rank };
        const piece = board.getPieceAt(fromPos);
        if (piece) {
          board.setPiece(piece, toPos);
          board.removePiece(fromPos);
        }
      }
    }

    setReplayBoard(board);
  }, [analysis]);

  const goPrev = () => {
    if (replayMoveIndex > 0) {
      const newIndex = replayMoveIndex - 1;
      setReplayMoveIndex(newIndex);
      buildBoardAtMove(newIndex);
    } else if (replayMoveIndex === 0) {
      setReplayMoveIndex(-1);
      setReplayBoard(null);
    }
  };

  const goNext = () => {
    if (analysis && replayMoveIndex < analysis.moves.length - 1) {
      const newIndex = replayMoveIndex + 1;
      setReplayMoveIndex(newIndex);
      buildBoardAtMove(newIndex);
    }
  };

  const currentMove = analysis && replayMoveIndex >= 0 ? analysis.moves[replayMoveIndex] : null;
  const currentQuality = currentMove?.quality || null;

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
          <BackButton to="/history" />
          <div className="dashboard-error" role="alert">
            <span>{error || 'No se encontr el anlisis'}</span>
          </div>
        </div>
      </div>
    );
  }

  const { qualityBreakdown, players, duration, totalMoves, moves } = analysis;

  return (
    <div className="analysis-page">
      <div className="analysis-container">
        <BackButton to="/history" />

        <div className="analysis-header">
          <h1><ChartBar size={28} weight="fill" /> {t('analysis:title')}</h1>
          <p className="analysis-subtitle">
            {players.white} vs {players.black}
          </p>
        </div>

        {/* Summary cards */}
        <div className="analysis-summary">
          <div className="summary-card">
            <span className="summary-label">{t('analysis:duration')}</span>
            <span className="summary-value">{formatDuration(duration)}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('analysis:moves')}</span>
            <span className="summary-value">{totalMoves}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('analysis:captures')}</span>
            <span className="summary-value">{analysis.keyMoments.captures.length}</span>
          </div>
          {analysis.ratingChange && (
            <>
              <div className="summary-card">
                <span className="summary-label">Rating {players.white}</span>
                <span className={`summary-value ${analysis.ratingChange.player1 >= 0 ? 'rating-up' : 'rating-down'}`}>
                  {analysis.ratingChange.player1 >= 0 ? '+' : ''}{analysis.ratingChange.player1}
                </span>
              </div>
              {analysis.ratingChange.player2 !== null && analysis.ratingChange.player2 !== undefined && (
                <div className="summary-card">
                  <span className="summary-label">Rating {players.black}</span>
                  <span className={`summary-value ${(analysis.ratingChange.player2 as number) >= 0 ? 'rating-up' : 'rating-down'}`}>
                    {(analysis.ratingChange.player2 as number) >= 0 ? '+' : ''}{analysis.ratingChange.player2 as number}
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Quality breakdown */}
        <div className="quality-breakdown">
          <h3>{t('analysis:moveQuality.title')}</h3>
          <div className="quality-bars">
            {[
              { label: t('analysis:moveQuality.book') + ' (BOOK)', value: qualityBreakdown.book, percent: qualityBreakdown.bookPercent, color: QUALITY_COLORS.BOOK },
              { label: t('analysis:moveQuality.good') + ' (GOOD)', value: qualityBreakdown.good, percent: qualityBreakdown.goodPercent, color: QUALITY_COLORS.GOOD },
              { label: t('analysis:moveQuality.regular'), value: qualityBreakdown.regular, percent: qualityBreakdown.regularPercent, color: QUALITY_COLORS.REGULAR },
              { label: t('analysis:moveQuality.mistake') + ' (MISTAKE)', value: qualityBreakdown.mistake, percent: qualityBreakdown.mistakePercent, color: QUALITY_COLORS.MISTAKE },
            ].map((q) => (
              <div key={q.label} className="quality-row">
                <span className="quality-label">{q.label}</span>
                <div className="quality-bar-container">
                  <div
                    className="quality-bar-fill"
                    style={{ width: `${q.percent}%`, backgroundColor: q.color }}
                  />
                </div>
                <span className="quality-count">{q.value} ({q.percent}%)</span>
              </div>
            ))}
          </div>
        </div>

        {/* Move replay */}
        <div className="replay-section">
          <h3>{t('analysis:replay.title')}</h3>
          <div className="replay-controls">
            <button
              className="replay-btn"
              onClick={goPrev}
              disabled={replayMoveIndex < 0}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <span className="replay-counter">
              {replayMoveIndex >= 0 ? t('analysis:replay.moveXofY', { x: replayMoveIndex + 1, y: moves.length }) : t('analysis:replay.initialPosition')}
            </span>
            <button
              className="replay-btn"
              onClick={goNext}
              disabled={replayMoveIndex >= moves.length - 1}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
            {currentQuality && (
              <span
                className="quality-badge"
                style={{ backgroundColor: QUALITY_COLORS[currentQuality] || QUALITY_COLORS.REGULAR }}
              >
                {QUALITY_LABELS[currentQuality] || currentQuality}
              </span>
            )}
          </div>

          {replayBoard && (
            <div className="replay-board-wrapper">
              <Board
                board={replayBoard}
                onSquareClick={() => {}}
                selectedPiece={null}
                validMoves={[]}
                playerColor="white"
                lastMove={currentMove?.from && currentMove?.to
                  ? {
                      from: { file: currentMove.from.charAt(0) as File, rank: parseInt(currentMove.from.charAt(1)) as Rank },
                      to: { file: currentMove.to.charAt(0) as File, rank: parseInt(currentMove.to.charAt(1)) as Rank },
                    }
                  : undefined}
              />
            </div>
          )}
        </div>

        {/* Full move list */}
        <div className="move-list-section">
          <h3>{t('analysis:moves')}</h3>
          <div className="move-list">
            {moves.map((m, i) => (
              <div
                key={m.id}
                className={`move-list-item ${i === replayMoveIndex ? 'move-active' : ''}`}
                onClick={() => {
                  setReplayMoveIndex(i);
                  buildBoardAtMove(i);
                }}
              >
                <span className="move-list-number">{m.moveNumber}.</span>
                <span className="move-list-color">{m.playerColor}</span>
                <span className="move-list-piece">{m.pieceType || '?'}</span>
                <span className="move-list-squares">{m.from || '?'}→{m.to}</span>
                {m.captured && <span className="move-list-capture" title={`Captur ${m.captured}`}><X size={14} weight="bold" /> {m.captured}</span>}
                {m.quality && (
                  <span
                    className="move-list-quality"
                    style={{ color: QUALITY_COLORS[m.quality] || QUALITY_COLORS.REGULAR }}
                  >
                    {QUALITY_LABELS[m.quality] || m.quality}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <button
          className="analysis-cta-btn"
          onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
        >
          {t('analysis:playAgain')}
        </button>
      </div>
    </div>
  );
};
