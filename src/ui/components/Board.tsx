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
  /** Casillas que se señalan (tutorial), en notación "e2". */
  hintSquares?: string[];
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
  /** Superó el umbral: es un arrastre, no un clic. */
  moved: boolean;
  /** La pieza ya estaba seleccionada al presionar (soltar sin mover la deselecciona). */
  wasSelected: boolean;
}

// ---------- Anotaciones con clic derecho (estilo chess.com) ----------

/** Colores de las cartas: sin tecla = rojo, Shift = verde, Ctrl = azul, Alt = amarillo. */
export type MarkColor = 'red' | 'green' | 'blue' | 'yellow';

interface Arrow { from: string; to: string; color: MarkColor }
interface SquareMark { square: string; color: MarkColor }

interface RightDragState { from: string; pointerId: number; color: MarkColor }

const colorFromModifiers = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): MarkColor => {
  if (e.shiftKey) return 'green';
  if (e.ctrlKey || e.metaKey) return 'blue';
  if (e.altKey) return 'yellow';
  return 'red';
};

const MARK_VAR: Record<MarkColor, string> = {
  red: 'var(--color-card-red)',
  green: 'var(--color-card-green)',
  blue: 'var(--color-card-blue)',
  yellow: 'var(--color-card-yellow)',
};

/** Geometría de flecha en unidades de casilla (el tablero mide 8×8). */
const ARROW = { shaft: 0.2, headLen: 0.42, headWidth: 0.52, startOffset: 0.24, outline: 0.07 };

interface Pt { x: number; y: number }

/**
 * Puntos de una flecha: recta, o en "L" si es un salto de caballo
 * (primero el tramo largo, como en chess.com).
 */
const arrowPoints = (from: Pt, to: Pt): Pt[] => {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const isKnight = (dx === 1 && dy === 2) || (dx === 2 && dy === 1);
  if (!isKnight) return [from, to];
  const corner = dy > dx ? { x: from.x, y: to.y } : { x: to.x, y: from.y };
  return [from, corner, to];
};

const ArrowShape: React.FC<{ from: Pt; to: Pt; color: MarkColor; preview?: boolean }> = ({ from, to, color, preview }) => {
  const pts = arrowPoints(from, to);
  const unit = (a: Pt, b: Pt) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };
  const u0 = unit(pts[0], pts[1]);
  const start = { x: pts[0].x + u0.x * ARROW.startOffset, y: pts[0].y + u0.y * ARROW.startOffset };
  const tip = pts[pts.length - 1];
  const u = unit(pts[pts.length - 2], tip);
  const base = { x: tip.x - u.x * ARROW.headLen, y: tip.y - u.y * ARROW.headLen };
  // El astil entra un poco en la cabeza para que no quede rendija.
  const shaftEnd = { x: base.x + u.x * 0.04, y: base.y + u.y * 0.04 };
  const perp = { x: -u.y, y: u.x };
  const hw = ARROW.headWidth / 2;
  const head = [
    tip,
    { x: base.x + perp.x * hw, y: base.y + perp.y * hw },
    { x: base.x - perp.x * hw, y: base.y - perp.y * hw },
  ].map((p) => `${p.x},${p.y}`).join(' ');
  const shaft = [start, ...pts.slice(1, -1), shaftEnd].map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  const fill = MARK_VAR[color];

  return (
    <g className={`board-arrow${preview ? ' is-preview' : ''}`}>
      <path d={shaft} fill="none" stroke="var(--color-outline)" strokeWidth={ARROW.shaft + ARROW.outline * 2} strokeLinejoin="round" strokeLinecap="round" />
      <polygon points={head} fill="var(--color-outline)" stroke="var(--color-outline)" strokeWidth={ARROW.outline * 2} strokeLinejoin="round" />
      <path d={shaft} fill="none" stroke={fill} strokeWidth={ARROW.shaft} strokeLinejoin="round" strokeLinecap="round" />
      <polygon points={head} fill={fill} />
    </g>
  );
};

export const Board: React.FC<BoardProps> = ({
  board, onSquareClick, validMoves, selectedPiece, playerColor = 'white',
  lastMove, checkSquare, interactive = true, onCancel, hintSquares,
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
  /** El puntero ya resolvió la jugada: el click que lanza el navegador se ignora. */
  const suppressClickRef = useRef(false);
  /** Un clic derecho canceló el arrastre: no abrir el menú contextual. */
  const suppressContextRef = useRef(false);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [ghostSize, setGhostSize] = useState<number | null>(null);

  // ---------- Anotaciones (clic derecho) ----------
  const rightRef = useRef<RightDragState | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [marks, setMarks] = useState<SquareMark[]>([]);
  const [arrowPreview, setArrowPreview] = useState<Arrow | null>(null);

  const validSet = new Set((validMoves ?? []).map(keyOf));

  // Siempre la última versión de los callbacks/props (los listeners viven en window).
  const latest = useRef({ onSquareClick, selectedPiece, onCancel, validSet });
  latest.current = { onSquareClick, selectedPiece, onCancel, validSet };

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
    // El click sintético llega justo después del pointerup: se libera en el siguiente tick.
    setTimeout(() => { suppressClickRef.current = false; }, 0);
  }, []);

  const clearAnnotations = useCallback(() => {
    setArrows((a) => (a.length ? [] : a));
    setMarks((m) => (m.length ? [] : m));
  }, []);

  /** Clic derecho soltado: misma casilla = marca, otra casilla = flecha. Repetir la quita. */
  const toggleAnnotation = useCallback((from: string, to: string, color: MarkColor) => {
    if (from === to) {
      setMarks((list) => {
        const prev = list.find((m) => m.square === from);
        const rest = list.filter((m) => m.square !== from);
        return prev?.color === color ? rest : [...rest, { square: from, color }];
      });
      return;
    }
    setArrows((list) => {
      const prev = list.find((a) => a.from === from && a.to === to);
      const rest = list.filter((a) => !(a.from === from && a.to === to));
      return prev?.color === color ? rest : [...rest, { from, to, color }];
    });
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const r = rightRef.current;
      if (r && e.pointerId === r.pointerId) {
        const over = squareAtPoint(e.clientX, e.clientY);
        const to = over ? keyOf(over) : null;
        setArrowPreview((p) => {
          if (!to || to === r.from) return null;
          if (p && p.to === to && p.color === r.color) return p;
          return { from: r.from, to, color: r.color };
        });
      }

      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) >= DRAG_THRESHOLD) d.moved = true;
      e.preventDefault();
      moveGhost(e.clientX, e.clientY);
      const over = squareAtPoint(e.clientX, e.clientY);
      const key = over ? keyOf(over) : null;
      setDragOver((prev) => (prev === key ? prev : key));
    };

    const onUp = (e: PointerEvent) => {
      const r = rightRef.current;
      if (r && e.pointerId === r.pointerId && e.button === 2) {
        rightRef.current = null;
        setArrowPreview(null);
        const over = squareAtPoint(e.clientX, e.clientY);
        if (over) toggleAnnotation(r.from, keyOf(over), r.color);
        return;
      }

      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      const { onSquareClick: click, onCancel: cancel, validSet: valid } = latest.current;
      const target = squareAtPoint(e.clientX, e.clientY);

      if (target && PositionUtils.equals(target, d.from)) {
        // Soltar en el origen: un clic sobre la pieza ya elegida la suelta;
        // si se arrastró y se devolvió, queda seleccionada para mover con clic.
        if (!d.moved && d.wasSelected) cancel?.();
      } else if (target && valid.has(keyOf(target))) {
        click(target);
      } else if (target) {
        // Casilla no válida: la pieza vuelve a su sitio y se deselecciona.
        cancel?.();
      }
      // Fuera del tablero: la pieza vuelve y sigue seleccionada.
      endDrag();
    };

    const onCancelPointer = (e: PointerEvent) => {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) endDrag();
      if (rightRef.current && e.pointerId === rightRef.current.pointerId) {
        rightRef.current = null;
        setArrowPreview(null);
      }
    };

    // Con el botón izquierdo pulsado, el derecho no lanza pointerdown (botones
    // "en acorde"), así que se escucha mousedown: cancela el arrastre como en chess.com.
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 2 || !dragRef.current) return;
      e.preventDefault();
      suppressContextRef.current = true;
      dragRef.current = null;
      setDragFrom(null);
      setDragOver(null);
      suppressClickRef.current = true;
      latest.current.onCancel?.();
    };

    const onContextMenu = (e: MouseEvent) => {
      if (!suppressContextRef.current) return;
      suppressContextRef.current = false;
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !dragRef.current) return;
      dragRef.current = null;
      setDragFrom(null);
      setDragOver(null);
      suppressClickRef.current = true;
      latest.current.onCancel?.();
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancelPointer);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancelPointer);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moveGhost, endDrag, toggleAnnotation]);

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

  const draggedPiece = dragFrom ? board.getPieceAt(parseKey(dragFrom)!) : null;
  const markBySquare = new Map(marks.map((m) => [m.square, m.color]));

  /** Centro de una casilla en coordenadas del SVG (0..8), según la orientación. */
  const squareCenter = (key: string): Pt => {
    const pos = parseKey(key)!;
    const file = PositionUtils.fileToNumber(pos.file);
    const col = displayedIsFlipped ? 8 - file : file - 1;
    const row = displayedIsFlipped ? pos.rank - 1 : 8 - pos.rank;
    return { x: col + 0.5, y: row + 0.5 };
  };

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
    const mark = markBySquare.get(square);

    const classes = ['square', (file + rank) % 2 === 0 ? 'dark' : 'light'];
    if (isValidMove) classes.push('valid-move', piece ? 'has-piece' : 'is-empty');
    if (isSelected) classes.push('selected');
    if (isLastMoveFrom || isLastMoveTo) classes.push('last-move');
    if (isLastMoveTo) classes.push('last-move-to');
    if (isCheckSquare) classes.push('check-square');
    if (hintSquares?.includes(square)) classes.push('tutorial-hint');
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
        if (isSelected) onCancel?.();
        else onSquareClick(pos);
      } else if (e.key === 'Escape') {
        latest.current.onCancel?.();
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        arrowKeyNavigation(e.key, pos, displayedIsFlipped, handleKeyboardNavigate);
      }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      // Clic derecho: empieza una flecha (o una marca si se suelta aquí mismo).
      if (e.pointerType === 'mouse' && e.button === 2) {
        e.preventDefault();
        rightRef.current = { from: square, pointerId: e.pointerId, color: colorFromModifiers(e) };
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // Clic izquierdo en cualquier parte del tablero borra flechas y marcas.
      clearAnnotations();
      if (!interactive || isAnimating) return;
      // Destino válido de la pieza elegida: lo resuelve el click (mover).
      if (selectedPiece && isValidMove) return;
      if (!isOwn) return;

      // Pieza propia: se elige y se levanta al instante, pegada al cursor.
      if (!isSelected) onSquareClick(pos);
      setFocusedSquare(pos);
      suppressClickRef.current = true;
      dragRef.current = {
        from: pos, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
        moved: false, wasSelected: isSelected,
      };
      setGhostSize(e.currentTarget.getBoundingClientRect().width * 1.15);
      setDragFrom(square);
    };

    const handleClick = () => {
      if (suppressClickRef.current) return;
      setFocusedSquare(pos);
      // Clic sobre la pieza ya elegida: se suelta (como en chess.com).
      if (isSelected) onCancel?.();
      else onSquareClick(pos);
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
        {mark && <span className={`square-mark mark-${mark}`} aria-hidden="true" />}
        {isValidMove && !piece && <span className="valid-move-dot" aria-hidden="true" />}
      </div>
    );
  };

  const shownArrows = arrowPreview
    ? [...arrows.filter((a) => !(a.from === arrowPreview.from && a.to === arrowPreview.to)), arrowPreview]
    : arrows;

  return (
    <div className="board-wrapper" ref={wrapperRef} onContextMenu={(e) => e.preventDefault()}>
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

        {shownArrows.length > 0 && (
          <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true">
            {shownArrows.map((a) => (
              <ArrowShape
                key={`${a.from}-${a.to}`}
                from={squareCenter(a.from)}
                to={squareCenter(a.to)}
                color={a.color}
                preview={a === arrowPreview}
              />
            ))}
          </svg>
        )}
      </div>

      {draggedPiece && (
        <div
          className="board-drag-ghost"
          ref={ghostRef}
          aria-hidden="true"
          style={ghostSize ? { width: ghostSize, height: ghostSize } : undefined}
        >
          <PieceSvg piece={draggedPiece} />
        </div>
      )}
    </div>
  );
};
