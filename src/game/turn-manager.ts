import { GameState, MoveRecord, MoveQuality, PlayerColor, oppositeColor } from '../core/game-state';
import { Position, Rank } from '../core/position';
import { Piece, PieceType } from '../core/piece';
import { BoardFlipper } from './board-flipper';
import { GameCard } from '../cards/card';
import { MoveValidator } from '../chess/move-validator';
import { GAME_CONSTANTS } from '../config/constants';

/** Movimientos que concede cada carta especial. */
const REVERSE_MOVES = GAME_CONSTANTS.REVERSE_MOVES;
/** Movimientos que concede una carta Wild. */
const WILD_CARD_MOVES = GAME_CONSTANTS.WILD_CARD_MOVES;
/** Piezas que restaura una carta +2. */
const DRAW_TWO_RESTORE = GAME_CONSTANTS.DRAW_TWO_RESTORE;
/**
 * Al juzgar al rival antes de que saque carta se supone que podrá tener varios
 * movimientos: con la regla del rey con turnos extra, una carta de 2 o más
 * puede salvar a un rey que solo podía capturar una pieza defendida. Si luego
 * la carta no le da para tanto, startTurn declara el mate o el ahogado.
 */
const OPPONENT_LOOKAHEAD_MOVES = 2;

/** Valor material clásico (el rey no cuenta: perderlo decide la partida). */
const PIECE_VALUE: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

/** Material de un ejército sobre el tablero. */
const materialOn = (gameState: GameState, color: PlayerColor): number => {
  let total = 0;
  for (const [, p] of gameState.board.pieces) {
    if (p.color === color) total += PIECE_VALUE[p.type] ?? 0;
  }
  return total;
};

export class TurnManager {
  private boardFlipper: BoardFlipper = new BoardFlipper();
  private moveValidator: MoveValidator = new MoveValidator();

  startTurn(gameState: GameState): StartTurnResult {
    // No sacar carta si el juego terminó o está en fase de captura de rey
    if (gameState.phase === 'finished') {
      return { skipped: true, card: null, reason: 'El juego ha terminado' };
    }

    if (gameState.phase === 'king-captured') {
      return { skipped: true, card: null, reason: 'Resuelve la captura del rey primero' };
    }

    const player = gameState.players.get(gameState.currentPlayer)!;

    // Sacar UNA carta del stack
    const card = gameState.deck.draw();
    if (!card) {
      // El mazo y el descarte están vacíos: la partida termina en tablas
      gameState.phase = 'draw';
      gameState.currentCard = null;
      gameState.movesRemaining = 0;
      return {
        skipped: true,
        card: null,
        effect: {
          type: 'none',
          moves: 0,
          description: 'No quedan cartas. ¡Tablas!'
        },
        reason: 'No quedan cartas. ¡Tablas!'
      };
    }

    gameState.currentCard = card;

    // Si es wild, guardarlo como comodín y dar 2 movimientos
    if (card.type === 'wild') {
      if (!player.savedWild) {
        player.savedWild = card;
        // Dar 2 movimientos en lugar de terminar el turno
        gameState.movesRemaining = WILD_CARD_MOVES;
        this.resolveNoLegalMoves(gameState, true);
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
        this.resolveNoLegalMoves(gameState, true);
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
    // Una carta que da movimientos (número o Reverse) puede dejar al jugador
    // sin ninguna jugada legal: hay que cerrar la partida en vez de bloquearla.
    this.resolveNoLegalMoves(gameState, true);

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
        const before = gameState.currentPlayer;
        // Material de cada bando antes del cambio: el Reverse afecta a los dos jugadores.
        const delta = materialOn(gameState, oppositeColor(before)) - materialOn(gameState, before);
        this.boardFlipper.swapColors(gameState);
        this.recordEvent(gameState, {
          kind: 'reverse',
          player: before,
          army: gameState.currentPlayer,
          quality: this.qualityFromDelta(delta),
        });
        gameState.movesRemaining = REVERSE_MOVES;
        const army = gameState.currentPlayer === 'white' ? 'blancas' : 'negras';
        const moveLabel = REVERSE_MOVES === 1 ? 'movimiento' : 'movimientos';
        return {
          type: 'flip',
          moves: REVERSE_MOVES,
          army: gameState.currentPlayer,
          description: `Reverse: ¡Cambio de bando! Ahora juegas con las ${army} y tienes ${REVERSE_MOVES} ${moveLabel}.`
        };
      }

      // Skip castiga a quien la saca: pierde su turno sin mover.
      case 'skip':
        gameState.movesRemaining = 0;
        // Pierde el turno sin jugar: la peor carta posible para quien la saca.
        this.recordEvent(gameState, { kind: 'skip', player: gameState.currentPlayer, quality: 'mistake' });
        this.endTurn(gameState);
        return {
          type: 'skip',
          moves: 0,
          description: 'Skip: ¡Pierdes el turno!'
        };

      // +2 revive las dos últimas piezas que el rival te comió (piezas del
      // ejército que controlas ahora, también tras un Reverse), y el turno termina.
      case 'draw-two': {
        const restored = gameState.captureTracker.restorePieces(
          gameState.currentPlayer,
          DRAW_TWO_RESTORE,
          gameState.board
        );
        gameState.movesRemaining = 0;
        const restoredValue = restored.reduce((sum, p) => sum + (PIECE_VALUE[p.type] ?? 0), 0);
        this.recordEvent(gameState, {
          kind: 'restore',
          player: gameState.currentPlayer,
          restored: restored.map((p) => ({
            type: p.type,
            color: p.color,
            square: p.position ? `${p.position.file}${p.position.rank}` : '',
          })),
          // Sin nada que recuperar es un turno perdido; recuperar una pieza mayor, jugada de libro.
          quality: restored.length === 0 ? 'mistake' : restoredValue >= 5 ? 'book' : 'good',
        });
        this.endTurn(gameState);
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
    return this.moveValidator.getValidMoves(
      gameState.board, piece, from, gameState.enPassant, gameState.movesRemaining
    );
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
      enPassant: gameState.enPassant,
      movesRemaining: gameState.movesRemaining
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
      // Guardar el tipo original antes de coronar (para +2)
      if (!piece.originalType) {
        piece.originalType = piece.type;
      }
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
    if (inCheck && !MoveValidator.hasLegalMoves(gameState.board, enemyColor, gameState.enPassant, OPPONENT_LOOKAHEAD_MOVES)) {
      isCheckmate = true;
      gameState.phase = 'finished';
      gameState.winner = gameState.currentPlayer;
      gameState.movesRemaining = 0;
    }

    // NOTA: El stalemate (tablas por ahogado) se verifica en endTurn(), no aquí.
    // En ENROQUE un turno puede tener varios movimientos, y el oponente podría
    // recibir movimientos extras de una carta especial. Verificar stalemate después
    // de cada movimiento individual causaría tablas prematuras.

    const quality = this.evaluateMoveQuality(gameState, piece, from, to, captured, promoted, inCheck);

    // Registrar movimiento en historial
    const moveRecord: MoveRecord = {
      kind: 'move',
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
    } else {
      // Le quedan movimientos pero quizá ninguna jugada legal: pasa el turno.
      this.resolveNoLegalMoves(gameState, false);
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
    const wildCard = kingPlayer.savedWild;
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

    // Registro: el Wild revive al rey en su casilla y elimina a quien lo capturó.
    this.recordEvent(gameState, {
      kind: 'rescue',
      player: capturedKingColor,
      card: wildCard ?? undefined,
      piece: 'king',
      to: `${kingPos.file}${kingPos.rank}`,
      captured: capturerPiece?.type,
      quality: 'book',
    });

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

  /**
   * Calidad de un movimiento de pieza.
   *  - book:    coronar, capturar dama o rey, o dar jaque mate.
   *  - good:    capturar una pieza menor o mayor, dar jaque, o ocupar el centro en la apertura.
   *  - mistake: terminar el turno dejando la pieza atacada y sin defensa cuando
   *             no se ganó al menos lo mismo (en ENROQUE se juzga al cerrar el turno,
   *             porque con más movimientos aún se puede poner a salvo).
   *  - regular: el resto.
   */
  private evaluateMoveQuality(
    gameState: GameState,
    piece: Piece,
    _from: Position,
    to: Position,
    captured?: Piece,
    promoted?: PieceType,
    givesCheck = false
  ): MoveQuality {
    if (promoted) return 'book';
    if (gameState.phase === 'finished') return 'book';

    const capturedValue = captured ? (captured.type === 'king' ? 100 : PIECE_VALUE[captured.type] ?? 0) : 0;
    const pieceValue = piece.type === 'king' ? 100 : PIECE_VALUE[piece.type] ?? 0;

    // ¿Queda colgada al acabar el turno?
    const enemy = oppositeColor(piece.color);
    if (gameState.movesRemaining === 0 && piece.type !== 'king') {
      const attacked = MoveValidator.isSquareAttackedBy(gameState.board, to, enemy);
      const defended = MoveValidator.isSquareAttackedBy(gameState.board, to, piece.color);
      if (attacked && !defended && capturedValue < pieceValue) return 'mistake';
    }

    if (captured) {
      if (captured.type === 'queen' || captured.type === 'king') return 'book';
      if (capturedValue >= 3) return 'good';
    }

    if (givesCheck) return 'good';

    if (captured) return 'regular';

    // Ocupar el centro en la apertura es buen juego.
    const centerSquares = ['d4', 'd5', 'e4', 'e5'];
    if (gameState.turnNumber <= 10 && centerSquares.includes(`${to.file}${to.rank}`)) {
      if (piece.type === 'pawn' || piece.type === 'knight') return 'good';
    }

    return 'regular';
  }

  /** Calidad de un Reverse según el material que se gana o se pierde con el cambio. */
  private qualityFromDelta(delta: number): MoveQuality {
    if (delta >= 3) return 'book';
    if (delta > 0) return 'good';
    if (delta > -3) return 'regular';
    return 'mistake';
  }

  /** Añade al historial una jugada de carta especial (Reverse, Skip, +2, rescate). */
  private recordEvent(
    gameState: GameState,
    data: Partial<MoveRecord> & Pick<MoveRecord, 'kind' | 'player' | 'quality'>
  ): void {
    gameState.moveHistory.push({
      card: data.card ?? gameState.currentCard ?? { id: 'unknown', color: 'red', type: 'number', value: 1 },
      from: '',
      to: '',
      piece: '',
      turnNumber: gameState.turnNumber,
      ...data,
    } as MoveRecord);
  }

  /**
   * Red de seguridad contra partidas bloqueadas: si al jugador le quedan
   * movimientos pero no tiene ninguna jugada legal, la partida no puede
   * quedarse esperando.
   *  - En jaque y sin jugadas: jaque mate, gana el otro ejército.
   *  - Al empezar el turno sin jaque y sin jugadas: tablas por ahogado.
   *  - A mitad de turno sin jugadas: se pierden los movimientos que sobran y
   *    el turno pasa al rival (endTurn ya mira si el rival está ahogado).
   */
  private resolveNoLegalMoves(gameState: GameState, atTurnStart: boolean): void {
    if (gameState.phase !== 'playing' || gameState.movesRemaining <= 0) return;
    const color = gameState.currentPlayer;
    if (MoveValidator.hasLegalMoves(gameState.board, color, gameState.enPassant, gameState.movesRemaining)) return;

    if (MoveValidator.isKingInCheck(gameState.board, color)) {
      if (gameState.currentCard) gameState.deck.discard(gameState.currentCard);
      gameState.currentCard = null;
      gameState.phase = 'finished';
      gameState.winner = oppositeColor(color);
      gameState.check = { color };
      gameState.movesRemaining = 0;
      return;
    }

    if (atTurnStart) {
      if (gameState.currentCard) gameState.deck.discard(gameState.currentCard);
      gameState.currentCard = null;
      gameState.phase = 'draw';
      gameState.movesRemaining = 0;
      return;
    }

    this.endTurn(gameState);
  }

  endTurn(gameState: GameState): void {
    // Descartar la carta actual antes de cambiar de turno
    if (gameState.currentCard) {
      gameState.deck.discard(gameState.currentCard);
    }
    gameState.movesRemaining = 0;
    gameState.currentCard = null;

    // Verificar stalemate (tablas por ahogado) solo cuando el turno realmente termina
    // y se va a dar el turno al oponente
    const nextPlayer = gameState.currentPlayer === 'white' ? 'black' : 'white';
    const inCheck = MoveValidator.isKingInCheck(gameState.board, nextPlayer);
    const hasLegal = MoveValidator.hasLegalMoves(
      gameState.board, nextPlayer, gameState.enPassant, OPPONENT_LOOKAHEAD_MOVES
    );

    if (inCheck && !hasLegal) {
      // Jaque mate al pasar el turno (p. ej. una pieza devuelta por +2 da jaque).
      gameState.phase = 'finished';
      gameState.winner = gameState.currentPlayer;
      gameState.check = { color: nextPlayer };
      gameState.currentPlayer = nextPlayer;
      gameState.turnNumber++;
      return;
    }

    if (!inCheck && !hasLegal) {
      // Tablas por ahogado: el siguiente jugador no tiene movimientos legales y no está en jaque
      gameState.phase = 'draw';
      gameState.currentPlayer = nextPlayer;
      gameState.turnNumber++;
      return;
    }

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
  /** Ejército que controla el jugador tras un Reverse (solo en 'flip'). */
  army?: 'white' | 'black';
  /** Texto en español generado por el motor; la UI usa describeCardEffect() para traducirlo. */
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
