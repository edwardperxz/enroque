import { Position } from '../../core/position';
import { PieceType, PieceFactory } from '../../core/piece';
import { ChessBoard } from '../../core/board';

/** Nombre visible de cada pieza, para mensajes y para el selector de coronación. */
export const PIECE_LABELS: Record<PieceType, string> = {
  king: 'common:pieces.king',
  queen: 'common:pieces.queen',
  rook: 'common:pieces.rook',
  bishop: 'common:pieces.bishop',
  knight: 'common:pieces.knight',
  pawn: 'common:pieces.pawn'
};

/** Helper to get translated piece label */
export const getPieceLabel = (t: (key: string) => string, type: PieceType): string => {
  return t(PIECE_LABELS[type] || `common:pieces.${type}`);
};

export const PROMOTION_CHOICES: PieceType[] = ['queen', 'rook', 'bishop', 'knight'];

/** Serializa el estado completo de la partida para enviarlo al servidor. */
export const serializeGameState = (state: any): string => {
  const piecesObj: any = {};
  // ChessBoard guarda las piezas en `pieces` (Map "file-rank" → pieza). Antes se leía un
  // inexistente `layers`, la serialización lanzaba y ninguna jugada online llegaba al servidor.
  for (const [key, piece] of state.board.pieces as Map<string, any>) {
    piecesObj[key] = {
      type: piece.type,
      color: piece.color,
      hasMoved: piece.hasMoved,
      position: piece.position
    };
  }

  const playersObj: any = {};
  for (const [color, player] of state.players) {
    playersObj[color] = {
      color: player.color,
      savedWild: player.savedWild
    };
  }

  const capturedPiecesObj: any = { white: [], black: [] };
  for (const color of ['white', 'black'] as const) {
    const captured = state.captureTracker.getCapturedPieces(color);
    capturedPiecesObj[color] = captured.map((p: any) => ({
      type: p.type,
      color: p.color,
      originalColor: p.originalColor,
      hasMoved: p.hasMoved,
      position: p.position
    }));
  }

  return JSON.stringify({
    board: { pieces: piecesObj },
    colorSwapped: state.colorSwapped,
    players: playersObj,
    capturedPieces: capturedPiecesObj,
    currentCard: state.currentCard,
    kingCaptureState: state.kingCaptureState,
    enPassant: state.enPassant,
    check: state.check,
    phase: state.phase,
    winner: state.winner,
    turnNumber: state.turnNumber,
    // Historial compartido: sin él cada jugador solo veía sus propias jugadas.
    moveHistory: state.moveHistory ?? [],
    deck: {
      cards: state.deck.getAllCards(),
      discardPile: state.deck.getDiscardPile()
    }
  });
};

/** Convierte "e4" en una posición del tablero. */
export const parseSquare = (square?: string): Position | null => {
  if (!square || square.length < 2) return null;
  const file = square[0] as Position['file'];
  const rank = Number(square.slice(1));
  if (file < 'a' || file > 'h' || !(rank >= 1 && rank <= 8)) return null;
  return { file, rank: rank as Position['rank'] };
};

/** Room data interface */
export interface RoomData {
  id: string;
  roomCode: string;
  status: string;
  player1Id: string;
  player1UserId?: string | null;
  player2UserId?: string | null;
  /** Motivo de fin (CHECKMATE, DRAW, SURRENDER, ABANDON, TIMEOUT, INACTIVITY). */
  endReason?: string | null;
  player2Id: string | null;
  player1Name: string;
  player2Name: string | null;
  player1Color: string;
  player2Color: string;
  currentTurn: string;
  boardState: string;
  cardState: string;
  movesRemaining: number;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  turnStartedAt: string | null;
  moves: any[];
}

/** Datos mínimos de un efecto de carta (ver CardEffect en game/turn-manager). */
interface EffectLike {
  type: string;
  moves?: number;
  restoredPieces?: unknown[];
  /** +2 con colocación a elegir: piezas que faltan por colocar. */
  pendingRestore?: number;
  army?: 'white' | 'black';
  description?: string;
}

/**
 * Mensaje traducido del efecto de una carta. El motor devuelve el texto en
 * español; aquí se reconstruye con i18n a partir del tipo de efecto.
 */
export const describeCardEffect = (
  t: (key: string, opts?: Record<string, unknown>) => string,
  effect?: EffectLike | null,
  card?: { type?: string; value?: number } | null,
): string => {
  if (!effect) return '';
  const moves = effect.moves ?? 0;
  const youHave = moves > 0 ? ' ' + t('game:effects.youHave', { count: moves }) : '';
  switch (effect.type) {
    case 'moves':
      if (card?.type === 'wild') return t('game:effects.wildAgain') + youHave;
      if (card?.type === 'draw-two') return t('game:noPiecesToRestore') + '.' + youHave;
      return t('game:effects.number', { value: card?.value ?? moves, count: moves });
    case 'save-wild':
      return t('game:wildSaved') + '.' + youHave;
    case 'flip':
      return effect.army
        ? t('game:reverseEffect', { army: t(`game:effects.army.${effect.army}`) }) + '.' + youHave
        : t('game:effects.flip') + youHave;
    case 'skip':
      return t('game:skipTurn');
    case 'restore': {
      if (effect.pendingRestore) return t('game:restoreChoose', { count: effect.pendingRestore });
      const n = effect.restoredPieces?.length ?? 0;
      const base = n > 0 ? t('game:restorePieces', { count: n }) : t('game:noPiecesToRestore');
      return base + ' ' + t('game:effects.turnEnds');
    }
    default:
      return effect.description ?? '';
  }
};

/** Mensajes del motor (en español) -> clave i18n del namespace game. */
const ENGINE_REASON_KEYS: Record<string, string> = {
  "Captura diagonal requiere pieza enemiga": 'reasons.pawnDiagonalNeedsEnemy',
  "El alfil solo se mueve en diagonal": 'reasons.bishopDiagonal',
  "El camino está bloqueado": 'reasons.pathBlocked',
  "Hay piezas bloqueando el camino": 'reasons.pathBlocked',
  "Hay una pieza bloqueando el camino": 'reasons.pathBlocked',
  "El juego ha terminado": 'gameEnded',
  "El juego no está en estado de juego": 'gameEnded',
  "El rey no está en su casilla inicial": 'reasons.castleKingNotHome',
  "El rey no puede moverse a una casilla atacada (jaque)": 'reasons.kingIntoCheck',
  "El rey no puede pasar ni terminar en jaque durante el enroque": 'reasons.castleThroughCheck',
  "El rey ya se movió: no puedes enrocar": 'reasons.castleKingMoved',
  "Hay piezas entre el rey y la torre": 'reasons.castleBlocked',
  "La pieza ya está en esa casilla": 'reasons.sameSquare',
  "La torre solo se mueve en línea recta": 'reasons.rookStraight',
  "La torre ya se movió: no puedes enrocar": 'reasons.castleRookMoved',
  "Movimiento de caballo inválido": 'invalidMove',
  "Movimiento de peón inválido": 'invalidMove',
  "Movimiento de reina inválido": 'invalidMove',
  "Movimiento de rey inválido": 'invalidMove',
  "Posición fuera del tablero": 'invalidMove',
  "Tipo de pieza desconocido": 'invalidMove',
  "No hay movimientos restantes": 'noMovesLeft',
  "No hay pieza en la posición origen": 'reasons.noPiece',
  "No hay rey capturado": 'reasons.noKingCaptured',
  "No hay torre para enrocar": 'reasons.castleNoRook',
  "No puedes capturar tus propias piezas": 'reasons.ownPiece',
  "No puedes dejar a tu rey en jaque": 'reasons.leavesKingInCheck',
  "Con esa jugada ya no podrías salir del jaque este turno": 'reasons.cantEscapeCheck',
  "No puedes enrocar estando en jaque": 'reasons.castleInCheck',
  "No puedes mover piezas del oponente": 'cantMoveOpponentPieces',
  "No quedan cartas. ¡Tablas!": 'reasons.noCardsDraw',
  "No tienes wild guardado. ¡Juego terminado!": 'noWildToRescue',
  "Resuelve la captura del rey primero": 'resolveCaptureFirst',
  "¡Rey rescatado! La pieza atacante fue eliminada.": 'reasons.kingRescuedFull',
};

/** Traduce un mensaje del motor del juego; si no se conoce, lo devuelve tal cual. */
export const translateReason = (
  t: (key: string, opts?: Record<string, unknown>) => string,
  reason?: string | null,
): string => {
  if (!reason) return '';
  const key = ENGINE_REASON_KEYS[reason];
  if (key) return t(`game:${key}`);
  if (reason.startsWith('Wild guardado')) return t('game:wildSaved');
  if (reason.startsWith('Ya tenías un wild')) return t('game:effects.wildAgain');
  return reason;
};

/**
 * Reconstruye un ChessBoard a partir del boardState serializado del servidor
 * (claves "e-4" o "e4"). Lo usan las vistas que solo muestran la partida.
 */
export const boardFromServer = (boardData: any): ChessBoard => {
  const board = new ChessBoard();
  // Acepta el tablero suelto ({ pieces }) y el estado completo que guardan los
  // jugadores ({ board: { pieces }, ... }); antes el espectador veía el tablero vacío
  // en cuanto se hacía la primera jugada.
  const pieces = boardData?.pieces ?? boardData?.board?.pieces;
  if (!pieces || typeof pieces !== 'object' || Array.isArray(pieces)) return board;
  for (const [key, raw] of Object.entries(pieces)) {
    const pd = raw as any;
    const [file, rankStr] = key.includes('-') ? key.split('-') : [key.charAt(0), key.substring(1)];
    const pos = pd.position || { file, rank: parseInt(rankStr) };
    if (!pos.file || isNaN(pos.rank)) continue;
    const piece = PieceFactory.create(pd.type, pd.color, { file: pos.file, rank: pos.rank });
    piece.hasMoved = pd.hasMoved || false;
    board.pieces.set(`${pos.file}-${pos.rank}`, piece);
  }
  return board;
};

/**
 * Jugada de carta especial (Reverse, Skip, +2, rescate con Wild) tal como se
 * envía al servidor para guardarla en el historial de la partida.
 * `moveNumber` es la posición en el historial (1, 2, 3…), así el orden es estable
 * aunque haya varias jugadas en el mismo turno.
 */
export const toServerEvent = (record: any, moveNumber: number) => ({
  moveNumber,
  kind: record.kind,
  player: String(record.player || '').toUpperCase(),
  piece: record.piece || null,
  to: record.to || '',
  captured: record.captured || null,
  quality: String(record.quality || 'regular').toUpperCase(),
  card: record.card ?? null,
  restored: record.restored ?? [],
  army: record.army ?? null,
});

/** Fila `moves` del servidor → entrada del historial (con su tipo de jugada). */
export const moveFromServerRow = (m: any) => {
  let extra: any = null;
  if (m?.cardPlayed) {
    try {
      extra = typeof m.cardPlayed === 'string' ? JSON.parse(m.cardPlayed) : m.cardPlayed;
    } catch {
      extra = null;
    }
  }
  const kind = extra?.kind || 'move';
  return {
    kind,
    turnNumber: m.moveNumber,
    piece: m.pieceType || (kind === 'move' ? 'pawn' : ''),
    from: m.from || '',
    to: m.to || '',
    captured: m.captured || undefined,
    player: String(m.playerColor || '').toLowerCase(),
    quality: String(m.quality || 'REGULAR').toLowerCase(),
    card: extra?.card ?? null,
    restored: extra?.restored ?? undefined,
    army: extra?.army ? String(extra.army).toLowerCase() : undefined,
  };
};
