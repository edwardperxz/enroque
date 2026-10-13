import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChessBoard } from '../../core/board';
import { Position, PositionUtils, Rank } from '../../core/position';
import { Piece } from '../../core/piece';
import { PieceSvg } from './PieceSvg';

interface BoardProps {
  board: ChessBoard;
  onSquareClick: (pos: Position) => void;
  validMoves?: Position[];
  selectedPiece?: Position | null;
  playerColor?: 'white' | 'black';
  lastMove?: { from: Position; to: Position } | null;
  /** Posición del rey en jaque (si hay jaque). */
  checkSquare?: Position | null;
}

const PieceIcon: React.FC<{ piece: Piece }> = ({ piece }) => {
  return <PieceSvg piece={piece} />;
};

const ANIMATION_DURATION = 700;

/** Navegación del tablero con flechas del teclado. */
const arrowKeyNavigation = (
  e: React.KeyboardEvent<HTMLDivElement>,
  currentPos: Position,
  isFlipped: boolean,
  onNavigate: (pos: Position) => void
) => {
  const fileNum = PositionUtils.fileToNumber(currentPos.file);
  let newFile = fileNum;
  let newRank = currentPos.rank;

  // Las flechas se interpretan desde la perspectiva visual del jugador
  switch (e.key) {
    case 'ArrowUp':
      newRank = isFlipped ? (currentPos.rank - 1 as Rank) : (currentPos.rank + 1 as Rank);
      break;
    case 'ArrowDown':
      newRank = isFlipped ? (currentPos.rank + 1 as Rank) : (currentPos.rank - 1 as Rank);
      break;
    case 'ArrowLeft':
      newFile = isFlipped ? fileNum + 1 : fileNum - 1;
      break;
    case 'ArrowRight':
      newFile = isFlipped ? fileNum - 1 : fileNum + 1;
      break;
    default:
      return;
  }

  // Limitar al tablero
  if (newRank < 1 || newRank > 8 || newFile < 1 || newFile > 8) return;

  onNavigate({
    file: PositionUtils.numberToFile(newFile),
    rank: newRank as Rank
  });
};

export const Board: React.FC<BoardProps> = ({ board, onSquareClick, validMoves, selectedPiece, playerColor = 'white', lastMove, checkSquare }) => {
  // Cada jugador ve su ejército abajo. Tras un Reverse cambia el color que
  // maneja, así que el tablero gira solo por este cambio de punto de vista.
  const targetIsFlipped = playerColor === 'black';

  const [displayedIsFlipped, setDisplayedIsFlipped] = useState(targetIsFlipped);
  const [isAnimating, setIsAnimating] = useState(false);
  const animatingRef = useRef(false);
  const [focusedSquare, setFocusedSquare] = useState<Position>({ file: 'e', rank: playerColor === 'white' ? 1 : 8 });
  const squareRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    const key = `${focusedSquare.file}-${focusedSquare.rank}`;
    const el = squareRefs.current.get(key);
    el?.focus();
  }, [focusedSquare]);

  useEffect(() => {
    if (targetIsFlipped !== displayedIsFlipped && !animatingRef.current) {
      animatingRef.current = true;
      setIsAnimating(true);

      const midpointTimer = setTimeout(() => {
        setDisplayedIsFlipped(targetIsFlipped);
      }, ANIMATION_DURATION / 2);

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

  const handleKeyboardNavigate = useCallback((pos: Position) => {
    setFocusedSquare(pos);
  }, []);

  const renderSquare = (fileIdx: number, rankIdx: number) => {
    const file = displayedIsFlipped ? 8 - fileIdx : fileIdx + 1;
    const rank = displayedIsFlipped ? rankIdx + 1 : 8 - rankIdx;

    const pos = {
      file: PositionUtils.numberToFile(file),
      rank: rank as Rank
    };
    const piece = board.getPieceAt(pos);
    const isValidMove = validMoves?.some(m =>
      m.file === pos.file && m.rank === pos.rank
    );
    const isSelected = selectedPiece && PositionUtils.equals(selectedPiece, pos);
    const isLastMoveFrom = lastMove && PositionUtils.equals(lastMove.from, pos);
    const isLastMoveTo = lastMove && PositionUtils.equals(lastMove.to, pos);
    const isCheckSquare = checkSquare && PositionUtils.equals(checkSquare, pos);

    let className = `square ${(file + rank) % 2 === 0 ? 'light' : 'dark'}`;
    if (isValidMove) {
      className += ' valid-move';
      if (piece) className += ' has-piece';
    }
    if (isSelected) className += ' selected';
    if (isLastMoveFrom || isLastMoveTo) className += ' last-move';
    if (isCheckSquare) className += ' check-square';

    // Mostrar coordenadas en los bordes del tablero
    // Files (a-h) en la fila inferior (rank 1) o superior (rank 8) según flipped
    // Ranks (1-8) en la columna izquierda (file 1) o derecha (file 8) según flipped
    const showRank = true; // Mostrar todos los ranks en la columna izquierda/derecha
    const showFile = true; // Mostrar todos los files en la fila inferior/superior

    // Solo mostrar en los bordes correctos
    const isLeftBorder = displayedIsFlipped ? file === 8 : file === 1;
    const isBottomBorder = displayedIsFlipped ? rank === 8 : rank === 1;

    const pieceLabel = (type: string): string => {
      const labels: Record<string, string> = {
        king: 'Rey', queen: 'Dama', rook: 'Torre',
        bishop: 'Alfil', knight: 'Caballo', pawn: 'Peón'
      };
      return labels[type] || type;
    };

    const colorLabel = piece?.color === 'white' ? 'blanca' : 'negra';
    const ariaLabel = piece
      ? `${pos.file}${pos.rank} ${pieceLabel(piece.type)} ${colorLabel}`
      : `${pos.file}${pos.rank} vacía`;

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSquareClick(pos);
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        arrowKeyNavigation(e, pos, displayedIsFlipped, handleKeyboardNavigate);
      }
    };

    const isFocused = PositionUtils.equals(focusedSquare, pos);

    return (
      <div
        key={`${fileIdx}-${rankIdx}`}
        className={`${className} ${isFocused ? 'focused-square' : ''}`}
        onClick={() => onSquareClick(pos)}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        role="gridcell"
        aria-label={ariaLabel}
        ref={(el: HTMLDivElement | null) => {
          const key = `${pos.file}-${pos.rank}`;
          if (el) squareRefs.current.set(key, el);
          else squareRefs.current.delete(key);
        }}
      >
        {piece && (
          <span className="piece-wrapper">
            <PieceIcon piece={piece} />
          </span>
        )}
        {isValidMove && !piece && <span className="valid-move-dot"></span>}
        {showRank && isLeftBorder && <span className="board-coordinates coord-rank">{rank}</span>}
        {showFile && isBottomBorder && <span className="board-coordinates coord-file">{PositionUtils.numberToFile(file)}</span>}
      </div>
    );
  };

  return (
    <div className="board-wrapper">
      <div
        className={`board ${isAnimating ? 'rotating' : ''}`}
        role="grid"
        aria-label="Tablero de ajedrez"
      >
        {Array.from({ length: 8 }, (_, rankIdx) => (
          <div key={rankIdx} className="rank">
            {Array.from({ length: 8 }, (_, fileIdx) => renderSquare(fileIdx, rankIdx))}
          </div>
        ))}
      </div>
    </div>
  );
};
