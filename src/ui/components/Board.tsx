import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { ChessBoard } from '../../core/board';
import { Position, PositionUtils, Rank } from '../../core/position';
import { PieceSvg } from './PieceSvg';
import { useTranslation } from 'react-i18next';
import './board.css';

interface BoardProps {
  board: ChessBoard;
  onSquareClick: (pos: Position) => void;
  validMoves?: Position[];
  selectedPiece?: Position | null;
  playerColor?: 'white' | 'black';
  lastMove?: { from: Position; to: Position } | null;
  /** Posición del rey en jaque (si hay jaque). */
  checkSquare?: Position | null;
  /** Se pueden seleccionar/arrastrar piezas (false en espectador y análisis). */
  interactive?: boolean;
  /** Escape: deseleccionar. */
  onCancel?: () => void;
}

const ANIMATION_DURATION = 700;
/** Distancia (px) a partir de la cual un toque se convierte en arrastre. */
const DRAG_THRESHOLD = 6;

const keyOf = (pos: Position) => `${pos.file}${pos.rank}`;

const parseKey = (key: string | undefined | null): Position | null => {
  if (!key || key.length !== 2) return null;
  const file = key[0];
  const rank = Number(key[1]);
  if (file < 'a' || file > 'h' || !(rank >= 1 && rank <= 8)) return null;
  return { file: file as Position['file'], rank: rank as Rank };
};

/** Casilla bajo un punto de pantalla (usa data-square). */
const squareAtPoint = (x: number, y: number): Position | null => {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const sq = el?.closest<HTMLElement>('[data-square]');
  return parseKey(sq?.dataset.square);
};

/** Navegación del tablero con flechas del teclado. */
const arrowKeyNavigation = (
  key: string,
  currentPos: Position,
  isFlipped: boolean,
  onNavigate: (pos: Position) => void
) => {
  const fileNum = PositionUtils.fileToNumber(currentPos.file);
  let newFile = fileNum;
  let newRank: number = currentPos.rank;

  // Las flechas se interpretan desde la perspectiva visual del jugador
  switch (key) {
    case 'ArrowUp': newRank += isFlipped ? -1 : 1; break;
    case 'ArrowDown': newRank += isFlipped ? 1 : -1; break;
    case 'ArrowLeft': newFile += isFlipped ? 1 : -1; break;
    case 'ArrowRight': newFile += isFlipped ? -1 : 1; break;
    default: return;
  }

  if (newRank < 1 || newRank > 8 || newFile < 1 || newFile > 8) return;
  onNavigate({ file: PositionUtils.numberToFile(newFile), rank: newRank as Rank });
};

interface DragState {
  from: Position;
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
}

export const Board: React.FC<BoardProps> = ({
  board, onSquareClick, validMoves, selectedPiece, playerColor = 'white',
  lastMove, checkSquare, interactive = true, onCancel,
}) => {
  const { t } = useTranslation();
  // Cada jugador ve su ejército abajo. Tras un Reverse cambia el color que
  // maneja, así que el tablero gira solo por este cambio de punto de vista.
  const targetIsFlipped = playerColor === 'black';

  const [displayedIsFlipped, setDisplayedIsFlipped] = useState(targetIsFlipped);
  const [isAnimating, setIsAnimating] = useState(false);
  const animatingRef = useRef(false);
  const [focusedSquare, setFocusedSquare] = useState<Position>({ file: 'e', rank: playerColor === 'white' ? 1 : 8 });
  const squareRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  /** Solo se mueve el foco del DOM cuando navega el teclado (no al montar). */
  const keyboardNavRef = useRef(false);

  // ---------- Arrastrar y soltar ----------
  const wrapperRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  /** Tras un arrastre el navegador lanza un click: se ignora una vez. */
  const suppressClickRef = useRef(false);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  // Siempre la última versión de los callbacks/props (los listeners viven en window).
  const latest = useRef({ onSquareClick, selectedPiece, onCancel });
  latest.current = { onSquareClick, selectedPiece, onCancel };

  useEffect(() => {
    if (!keyboardNavRef.current) return;
    keyboardNavRef.current = false;
    squareRefs.current.get(keyOf(focusedSquare))?.focus();
  }, [focusedSquare]);

  useEffect(() => {
    if (targetIsFlipped !== displayedIsFlipped && !animatingRef.current) {
      animatingRef.current = true;
      setIsAnimating(true);

      const midpointTimer = setTimeout(() => setDisplayedIsFlipped(targetIsFlipped), ANIMATION_DURATION / 2);
      const endTimer = setTimeout(() => {
        animatingRef.current = false;
        setIsAnimating(false);
      }, ANIMATION_DURATION);

      return () => {
        clearTimeout(midpointTimer);
        clearTimeout(endTimer);
        animatingRef.current = false;
      };
    }
  }, [targetIsFlipped, displayedIsFlipped]);

  const moveGhost = useCallback((x: number, y: number) => {
    const ghost = ghostRef.current;
    const wrap = wrapperRef.current;
    if (!ghost || !wrap) return;
    const r = wrap.getBoundingClientRect();
    ghost.style.transform = `translate(${x - r.left}px, ${y - r.top}px) translate(-50%, -62%)`;
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
    setDragFrom(null);
    setDragOver(null);
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return;
        d.active = true;
        const { selectedPiece: sel, onSquareClick: click } = latest.current;
        if (!sel || !PositionUtils.equals(sel, d.from)) click(d.from);
        setDragFrom(keyOf(d.from));
      }
      e.preventDefault();
      moveGhost(e.clientX, e.clientY);
      const over = squareAtPoint(e.clientX, e.clientY);
      setDragOver(over ? keyOf(over) : null);
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (d.active) {
        suppressClickRef.current = true;
        setTimeout(() => { suppressClickRef.current = false; }, 0);
        const target = squareAtPoint(e.clientX, e.clientY);
        if (target && !PositionUtils.equals(target, d.from)) {
          latest.current.onSquareClick(target);
        }
      }
      endDrag();
    };

    const onCancelPointer = (e: PointerEvent) => {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) endDrag();
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancelPointer);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancelPointer);
    };
  }, [moveGhost, endDrag]);

  // Colocar el fantasma en cuanto aparece (antes de pintar).
  useLayoutEffect(() => {
    if (!dragFrom || !dragRef.current) return;
    const d = dragRef.current;
    moveGhost(d.startX, d.startY);
  }, [dragFrom, moveGhost]);

  const handleKeyboardNavigate = useCallback((pos: Position) => {
    keyboardNavRef.current = true;
    setFocusedSquare(pos);
  }, []);

  const validSet = new Set((validMoves ?? []).map(keyOf));
  const draggedPiece = dragFrom ? board.getPieceAt(parseKey(dragFrom)!) : null;

  const renderSquare = (fileIdx: number, rankIdx: number) => {
    const file = displayedIsFlipped ? 8 - fileIdx : fileIdx + 1;
    const rank = (displayedIsFlipped ? rankIdx + 1 : 8 - rankIdx) as Rank;
    const pos: Position = { file: PositionUtils.numberToFile(file), rank };
    const square = keyOf(pos);
    const piece = board.getPieceAt(pos);

    const isValidMove = validSet.has(square);
    const isSelected = !!selectedPiece && PositionUtils.equals(selectedPiece, pos);
    const isLastMoveFrom = !!lastMove && PositionUtils.equals(lastMove.from, pos);
    const isLastMoveTo = !!lastMove && PositionUtils.equals(lastMove.to, pos);
    const isCheckSquare = !!checkSquare && PositionUtils.equals(checkSquare, pos);
    const isOwn = !!piece && piece.color === playerColor;
    const isDragSource = dragFrom === square;

    const classes = ['square', (file + rank) % 2 === 0 ? 'dark' : 'light'];
    if (isValidMove) classes.push('valid-move', piece ? 'has-piece' : 'is-empty');
    if (isSelected) classes.push('selected');
    if (isLastMoveFrom || isLastMoveTo) classes.push('last-move');
    if (isLastMoveTo) classes.push('last-move-to');
    if (isCheckSquare) classes.push('check-square');
    if (interactive && isOwn) classes.push('is-own');
    if (dragOver === square && dragFrom) classes.push(isValidMove ? 'drag-over' : 'drag-over-bad');

    let ariaLabel = piece
      ? t('common:accessibility.squarePiece', {
          square,
          piece: t(`common:pieces.${piece.type}`),
          color: t(`common:colors.${piece.color}`),
        })
      : t('common:accessibility.squareEmpty', { square });
    if (isValidMove) ariaLabel += `, ${t('common:accessibility.validMove')}`;

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSquareClick(pos);
      } else if (e.key === 'Escape') {
        latest.current.onCancel?.();
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        arrowKeyNavigation(e.key, pos, displayedIsFlipped, handleKeyboardNavigate);
      }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!interactive || isAnimating || !isOwn) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragRef.current = { from: pos, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false };
    };

    const handleClick = () => {
      if (suppressClickRef.current) return;
      setFocusedSquare(pos);
      onSquareClick(pos);
    };

    // Coordenadas pegadas al borde visual: números a la izquierda, letras abajo.
    const showRank = fileIdx === 0;
    const showFile = rankIdx === 7;

    return (
      <div
        key={square}
        className={classes.join(' ')}
        data-square={square}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onKeyDown={handleKeyDown}
        tabIndex={PositionUtils.equals(focusedSquare, pos) ? 0 : -1}
        role="gridcell"
        aria-label={ariaLabel}
        aria-selected={isSelected || undefined}
        ref={(el: HTMLDivElement | null) => {
          if (el) squareRefs.current.set(square, el);
          else squareRefs.current.delete(square);
        }}
      >
        {showRank && <span className="board-coord coord-rank" aria-hidden="true">{rank}</span>}
        {showFile && <span className="board-coord coord-file" aria-hidden="true">{pos.file}</span>}
        {piece && (
          <span
            key={piece.id ?? piece.type}
            className={`piece-wrapper${isDragSource ? ' is-dragging' : ''}`}
          >
            <PieceSvg piece={piece} grounded />
          </span>
        )}
        {isValidMove && !piece && <span className="valid-move-dot" aria-hidden="true" />}
      </div>
    );
  };

  return (
    <div className="board-wrapper" ref={wrapperRef}>
      <div
        className={`board${isAnimating ? ' rotating' : ''}${dragFrom ? ' is-drag' : ''}${interactive ? ' is-interactive' : ''}`}
        role="grid"
        aria-label={t('common:accessibility.board')}
      >
        {Array.from({ length: 8 }, (_, rankIdx) => (
          <div key={rankIdx} className="rank" role="row">
            {Array.from({ length: 8 }, (_, fileIdx) => renderSquare(fileIdx, rankIdx))}
          </div>
        ))}
      </div>

      {draggedPiece && (
        <div className="board-drag-ghost" ref={ghostRef} aria-hidden="true">
          <PieceSvg piece={draggedPiece} />
        </div>
      )}
    </div>
  );
};
