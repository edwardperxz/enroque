import { GameState, MoveRecord, MoveQuality } from '../core/game-state';
import { Position, Rank } from '../core/position';
import { Piece, PieceType } from '../core/piece';
import { BoardFlipper } from './board-flipper';
import { GameCard } from '../cards/card';
import { MoveValidator } from '../chess/move-validator';
import { GAME_CONSTANTS } from '../config/constants';

/** Movimientos que concede cada carta especial. */
const REVERSE_MOVES = GAME_CONSTANTS.REVERSE_MOVES;
/** Si el mazo se agota del todo, el turno no puede quedarse sin jugar. */
const FALLBACK_MOVES = GAME_CONSTANTS.FALLBACK_MOVES;
/** Movimientos que concede una carta Wild. */
const WILD_CARD_MOVES = GAME_CONSTANTS.WILD_CARD_MOVES;
/** Piezas que restaura una carta +2. */
const DRAW_TWO_RESTORE = GAME_CONSTANTS.DRAW_TWO_RESTORE;

export class TurnManager {
  private boardFlipper: BoardFlipper = new BoardFlipper();
  private moveValidator: MoveValidator = new MoveValidator();

  startTurn(gameState: GameState): StartTurnResult {
    console.log('[TM] startTurn() - currentPlayer:', gameState.currentPlayer, '| phase:', gameState.phase, '| movesRemaining:', gameState.movesRemaining);
    // No sacar carta si el juego terminó o está en fase de captura de rey
    if (gameState.phase === 'finished') {
      console.log('[TM] startTurn SKIPPED - game finished');
      return { skipped: true, card: null, reason: 'El juego ha terminado' };
    }

    if (gameState.phase === 'king-captured') {
      console.log('[TM] startTurn SKIPPED - king-captured');
      return { skipped: true, card: null, reason: 'Resuelve la captura del rey primero' };
    }

    const player = gameState.players.get(gameState.currentPlayer)!;

    // Sacar UNA carta del stack
    const card = gameState.deck.draw();
    console.log('[TM] Drew card:', card ? `${card.type}(${card.color})` : 'null (deck empty)');
    if (!card) {
      // El mazo y el descarte están vacíos: en vez de bloquear la partida, el
      // jugador recibe un movimiento por defecto.
      gameState.currentCard = null;
      gameState.movesRemaining = FALLBACK_MOVES;
      console.log('[TM] Deck empty - fallback moves:', FALLBACK_MOVES);
      return {
        skipped: false,
        card: null,
        effect: {
          type: 'moves',
          moves: FALLBACK_MOVES,
          description: 'No quedan cartas: tienes 1 movimiento.'
        },
        reason: 'No quedan cartas: tienes 1 movimiento.'
      };
    }

    gameState.currentCard = card;

    // Si es wild, guardarlo como comodín y dar 2 movimientos
    if (card.type === 'wild') {
      if (!player.savedWild) {
        player.savedWild = card;
        // Dar 2 movimientos en lugar de terminar el turno
        gameState.movesRemaining = WILD_CARD_MOVES;
        return {
          skipped: false,
          card,
          effect: {
            type: 'save-wild',
            moves: WILD_CARD_MOVES,
            description: `¡Wild guardado! Escudo del rey activo. Tienes ${WILD_CARD_MOVES} movimientos.`
          },
          reason: `Wild guardado. Tienes ${WILD_CARD_MOVES} movimientos.`
        };
      } else {
        // Ya tiene un wild guardado, ejecutar efecto de movimientos
        gameState.movesRemaining = WILD_CARD_MOVES;
        return {
          skipped: false,
          card,
          effect: {
            type: 'moves',
            moves: WILD_CARD_MOVES,
            description: `Wild: ya tenías el escudo guardado. Tienes ${WILD_CARD_MOVES} movimientos.`
          },
          reason: `Ya tenías un wild, tienes ${WILD_CARD_MOVES} movimientos`
        };
      }
    }

    // Ejecutar efecto inmediato de la carta
    const effect = this.executeCardEffect(gameState, card);

    return {
      skipped: false,
      card,
      effect,
      reason: effect.description
    };
  }

  private executeCardEffect(gameState: GameState, card: GameCard): CardEffect {
    switch (card.type) {
      case 'number':
        gameState.movesRemaining = card.value!;
        return {
          type: 'moves',
          moves: card.value!,
          description: `Carta ${card.value}: Tienes ${card.value} movimientos`
        };

      case 'reverse': {
        this.boardFlipper.swapColors(gameState);
        gameState.movesRemaining = REVERSE_MOVES;
        const army = gameState.currentPlayer === 'white' ? 'blancas' : 'negras';
        const moveLabel = REVERSE_MOVES === 1 ? 'movimiento' : 'movimientos';
        return {
          type: 'flip',
          moves: REVERSE_MOVES,
          description: `Reverse: ¡Cambio de bando! Ahora juegas con las ${army} y tienes ${REVERSE_MOVES} ${moveLabel}.`
        };
      }

      // Skip castiga a quien la saca: pierde su turno sin mover.
      case 'skip':
        console.log('[TM] >>> SKIP card - setting movesRemaining=0 and calling endTurn');
        console.log('[TM] currentPlayer before endTurn:', gameState.currentPlayer);
        gameState.movesRemaining = 0;
        this.endTurn(gameState);
        console.log('[TM] currentPlayer after endTurn:', gameState.currentPlayer);
        return {
          type: 'skip',
          moves: 0,
          description: 'Skip: ¡Pierdes el turno!'
        };

      // +2 revive las dos últimas piezas que te comieron, y el turno termina.
      case 'draw-two': {
        console.log('[TM] >>> DRAW-TWO card - restoring pieces and calling endTurn');
        console.log('[TM] currentPlayer before endTurn:', gameState.currentPlayer);
        const restored = gameState.captureTracker.restorePieces(
          gameState.currentPlayer,
          DRAW_TWO_RESTORE,
          gameState.board
        );
        console.log('[TM] Restored', restored.length, 'pieces');
        gameState.movesRemaining = 0;
        this.endTurn(gameState);
        console.log('[TM] currentPlayer after endTurn:', gameState.currentPlayer);
        return {
          type: 'restore',
          moves: 0,
          restoredPieces: restored,
          description: restored.length > 0
            ? `+2: ¡Recuperas ${restored.length} pieza${restored.length > 1 ? 's' : ''}! Pierdes el turno.`
            : '+2: no tenías piezas comidas. Pierdes el turno.'
        };
      }

      default:
        return {
          type: 'none',
          description: 'Efecto desconocido'
        };
    }
  }

  /** Destinos legales de una pieza, teniendo en cuenta la captura al paso. */
  getValidMoves(gameState: GameState, from: Position): Position[] {
    const piece = gameState.board.getPieceAt(from);
    if (!piece) return [];
    return this.moveValidator.getValidMoves(gameState.board, piece, from, gameState.enPassant);
  }

  /** ¿Este movimiento corona un peón? Lo usa la UI para pedir la pieza. */
  isPromotion(gameState: GameState, from: Position, to: Position): boolean {
    const piece = gameState.board.getPieceAt(from);
    if (!piece || piece.type !== 'pawn') return false;
    return to.rank === MoveValidator.promotionRank(piece);
  }

  makeMove(
    gameState: GameState,
    from: Position,
    to: Position,
    promotionType: PieceType = 'queen'
  ): MoveResult {
    if (gameState.movesRemaining <= 0) {
      return { success: false, reason: 'No hay movimientos restantes' };
    }

    // No permitir movimientos si el juego terminó o está en fase de captura
    if (gameState.phase === 'finished' || gameState.phase === 'king-captured') {
      return { success: false, reason: 'El juego no está en estado de juego' };
    }

    const piece = gameState.board.getPieceAt(from);
    if (!piece) {
      return { success: false, reason: 'No hay pieza en la posición origen' };
    }

    // Validar que la pieza sea del jugador actual
    if (piece.color !== gameState.currentPlayer) {
      return { success: false, reason: 'No puedes mover piezas del oponente' };
    }

    // Validar el movimiento con las reglas de ajedrez
    const targetPiece = gameState.board.getPieceAt(to);
    const isCapture = !!targetPiece && targetPiece.color !== piece.color;

    const validation = this.moveValidator.validate({
      board: gameState.board,
      piece,
      from,
      to,
      isCapture,
      enPassant: gameState.enPassant
    });

    if (!validation.valid) {
      return { success: false, reason: validation.reason || 'Movimiento inválido' };
    }

    // Captura al paso: el peón comido no está en la casilla de destino.
    let enPassantCaptured: Piece | undefined;
    if (validation.enPassantVictim) {
      enPassantCaptured = gameState.board.removePiece(validation.enPassantVictim);
    }

    const wasDoubleStep = piece.type === 'pawn' && Math.abs(to.rank - from.rank) === 2;
    const result = gameState.board.movePiece(from, to);

    if (!result.success) {
      return result;
    }

    const captured = result.captured || enPassantCaptured;

    // Enroque: la torre acompaña al rey.
    if (validation.castle) {
      gameState.board.movePiece(validation.castle.rookFrom, validation.castle.rookTo);
    }

    // Coronación.
    let promoted: PieceType | undefined;
    if (validation.promotion) {
      const chosen: PieceType = promotionType === 'king' || promotionType === 'pawn'
        ? 'queen'
        : promotionType;
      piece.type = chosen;
      promoted = chosen;
    }

    this.updateEnPassant(gameState, piece, from, to, wasDoubleStep);

    gameState.movesRemaining--;

    // Detectar jaque al rey contrario tras el movimiento.
    const enemyColor = gameState.currentPlayer === 'white' ? 'black' : 'white';
    const inCheck = MoveValidator.isKingInCheck(gameState.board, enemyColor);
    gameState.check = inCheck ? { color: enemyColor } : null;

    // Si está en jaque y no tiene movimientos legales: jaque mate.
    let isCheckmate = false;
    if (inCheck && !MoveValidator.hasLegalMoves(gameState.board, enemyColor, gameState.enPassant)) {
      isCheckmate = true;
      gameState.phase = 'finished';
      gameState.winner = gameState.currentPlayer;
      gameState.movesRemaining = 0;
    }

    // NOTA: El stalemate (tablas por ahogado) se verifica en endTurn(), no aquí.
    // En ENROQUE un turno puede tener varios movimientos, y el oponente podría
    // recibir movimientos extras de una carta especial. Verificar stalemate después
    // de cada movimiento individual causaría tablas prematuras.

    const quality = this.evaluateMoveQuality(gameState, piece, from, to, captured, promoted);

    // Registrar movimiento en historial
    const moveRecord: MoveRecord = {
      player: gameState.currentPlayer,
      card: gameState.currentCard || { id: 'unknown', color: 'red', type: 'number', value: 1 },
      from: `${from.file}${from.rank}`,
      to: `${to.file}${to.rank}`,
      piece: piece.type,
      captured: captured?.type,
      quality,
      turnNumber: gameState.turnNumber
    };
    gameState.moveHistory.push(moveRecord);

    // Verificar si el rey fue capturado
    if (captured && captured.type === 'king') {
      gameState.captureTracker.addCapturedPiece(captured);

      const victim = gameState.players.get(captured.color)!;

      // Sin wild guardado no hay rescate posible: la partida acaba aquí mismo.
      if (!victim.savedWild) {
        gameState.phase = 'finished';
        gameState.winner = piece.color;
        gameState.movesRemaining = 0;
        gameState.kingCaptureState = null;
        return {
          success: true,
          captured,
          quality,
          kingCaptured: true,
          gameOver: true,
          winner: piece.color,
          check: inCheck,
          checkmate: isCheckmate
        };
      }

      gameState.kingCaptureState = {
        capturedKing: {
          color: captured.color,
          // Tras movePiece el atacante ocupa la casilla del rey, así que las
          // dos posiciones son la misma.
          position: { file: to.file, rank: to.rank },
          capturedBy: { file: to.file, rank: to.rank },
          capturedByPiece: piece.type
        },
        awaitingRescue: true
      };

      gameState.phase = 'king-captured';
      // El turno pasa a quien debe decidir el rescate, y sin movimientos
      // pendientes para que el servidor también cambie de turno.
      gameState.movesRemaining = 0;
      gameState.currentPlayer = captured.color;

      return {
        success: true,
        captured,
        quality,
        kingCaptured: true,
        gameResult: null,
        check: inCheck,
        checkmate: isCheckmate
      };
    }

    // Registrar captura si hubo
    if (captured) {
      gameState.captureTracker.addCapturedPiece(captured);
    }

    // Si no quedan movimientos, descartar carta y terminar turno
    if (gameState.movesRemaining === 0) {
      this.endTurn(gameState);
    }

    return { success: true, captured, quality, promoted, check: inCheck, checkmate: isCheckmate };
  }

  /**
   * La casilla de captura al paso solo vive hasta que el rival haya jugado.
   * Como aquí un turno puede tener varios movimientos, no basta con limpiarla
   * en cada jugada: se conserva hasta que mueva una pieza del color contrario.
   */
  private updateEnPassant(
    gameState: GameState,
    piece: Piece,
    from: Position,
    to: Position,
    wasDoubleStep: boolean
  ): void {
    if (gameState.enPassant && gameState.enPassant.byColor !== piece.color) {
      gameState.enPassant = null;
    }

    if (wasDoubleStep) {
      const direction = MoveValidator.pawnDirection(piece);
      gameState.enPassant = {
        target: { file: from.file, rank: (from.rank + direction) as Rank },
        victim: { file: to.file, rank: to.rank },
        byColor: piece.color
      };
    }
  }

  // Intentar rescatar el rey con wild
  attemptKingRescue(gameState: GameState): RescueResult {
    if (gameState.phase !== 'king-captured' || !gameState.kingCaptureState) {
      return { success: false, reason: 'No hay rey capturado' };
    }

    const capturedKingColor = gameState.kingCaptureState.capturedKing.color;
    const kingPlayer = gameState.players.get(capturedKingColor)!;

    if (!kingPlayer.savedWild) {
      // Red de seguridad: makeMove ya cierra la partida cuando no hay wild.
      const winner = capturedKingColor === 'white' ? 'black' : 'white';
      gameState.phase = 'finished';
      gameState.winner = winner;
      gameState.kingCaptureState = null;
      return {
        success: false,
        reason: 'No tienes wild guardado. ¡Juego terminado!',
        gameOver: true,
        winner
      };
    }

    // Usar el wild para rescatar al rey
    kingPlayer.savedWild = null;

    const kingState = gameState.kingCaptureState.capturedKing;
    const kingPos = {
      file: kingState.position.file as Position['file'],
      rank: kingState.position.rank as Rank
    };
    const capturerPos = {
      file: kingState.capturedBy.file as Position['file'],
      rank: kingState.capturedBy.rank as Rank
    };

    // Primero: eliminar la pieza que mató al rey (ocupa la casilla del rey).
    const capturerPiece = gameState.board.getPieceAt(capturerPos);
    if (capturerPiece) {
      gameState.board.removePiece(capturerPos);
      gameState.captureTracker.addCapturedPiece(capturerPiece);
    }

    // Segundo: devolver el rey a la casilla donde lo comieron.
    const king = gameState.captureTracker.removeLastCaptured(capturedKingColor);
    if (king) {
      king.position = kingPos;
      gameState.board.setPiece(king, kingPos);
    }

    gameState.kingCaptureState = null;
    gameState.phase = 'playing';
    gameState.enPassant = null;

    // El turno pasa al atacante; el rescatado gastó su turno en el rescate.
    gameState.movesRemaining = 0;
    gameState.currentCard = null;
    gameState.currentPlayer = capturedKingColor === 'white' ? 'black' : 'white';
    gameState.turnNumber++;

    return {
      success: true,
      reason: '¡Rey rescatado! La pieza atacante fue eliminada.',
      rescued: true
    };
  }

  private evaluateMoveQuality(
    gameState: GameState,
    piece: Piece,
    _from: Position,
    to: Position,
    captured?: Piece,
    promoted?: PieceType
  ): MoveQuality {
    if (promoted) return 'book';

    if (captured) {
      if (captured.type === 'queen' || captured.type === 'king') return 'book';
      if (captured.type === 'rook' || captured.type === 'bishop' || captured.type === 'knight') return 'good';
      return 'regular';
    }

    // Ocupar el centro en la apertura es buen juego; el resto es "regular".
    const centerSquares = ['d4', 'd5', 'e4', 'e5'];
    if (gameState.turnNumber <= 10 && centerSquares.includes(`${to.file}${to.rank}`)) {
      if (piece.type === 'pawn' || piece.type === 'knight') return 'good';
    }

    return 'regular';
  }

  endTurn(gameState: GameState): void {
    console.log('[TM] endTurn() - currentPlayer:', gameState.currentPlayer, '| movesRemaining:', gameState.movesRemaining, '| phase:', gameState.phase);
    // Descartar la carta actual antes de cambiar de turno
    if (gameState.currentCard) {
      console.log('[TM] Discarding card:', gameState.currentCard.type, '(', gameState.currentCard.color, ')');
      gameState.deck.discard(gameState.currentCard);
    }
    gameState.movesRemaining = 0;
    gameState.currentCard = null;

    // Verificar stalemate (tablas por ahogado) solo cuando el turno realmente termina
    // y se va a dar el turno al oponente
    const nextPlayer = gameState.currentPlayer === 'white' ? 'black' : 'white';
    console.log('[TM] nextPlayer:', nextPlayer);
    const inCheck = MoveValidator.isKingInCheck(gameState.board, nextPlayer);
    const hasLegal = MoveValidator.hasLegalMoves(gameState.board, nextPlayer, gameState.enPassant);
    console.log('[TM] nextPlayer inCheck:', inCheck, '| hasLegalMoves:', hasLegal);

    if (!inCheck && !hasLegal) {
      // Tablas por ahogado: el siguiente jugador no tiene movimientos legales y no está en jaque
      console.log('[TM] >>> STALEMATE - setting phase=draw');
      gameState.phase = 'draw';
      gameState.currentPlayer = nextPlayer;
      gameState.turnNumber++;
      return;
    }

    console.log('[TM] Switching currentPlayer from', gameState.currentPlayer, 'to', nextPlayer);
    gameState.currentPlayer = nextPlayer;
    gameState.turnNumber++;
  }
}

export interface StartTurnResult {
  skipped: boolean;
  card: GameCard | null;
  effect?: CardEffect;
  reason?: string;
}

export interface CardEffect {
  type: 'moves' | 'flip' | 'skip' | 'restore' | 'save-wild' | 'none';
  moves?: number;
  restoredPieces?: Piece[];
  description: string;
}

export interface MoveResult {
  success: boolean;
  captured?: Piece;
  quality?: MoveQuality;
  reason?: string;
  gameResult?: string | null;
  kingCaptured?: boolean;
  gameOver?: boolean;
  winner?: string;
  promoted?: PieceType;
  /** El oponente quedó en jaque. */
  check?: boolean;
  /** El oponente quedó en jaque mate (sin movimientos legales y en jaque). */
  checkmate?: boolean;
}

export interface RescueResult {
  success: boolean;
  reason: string;
  rescued?: boolean;
  gameOver?: boolean;
  winner?: string;
}
