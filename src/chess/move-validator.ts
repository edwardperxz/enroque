import { ChessBoard } from '../core/board';
import { Piece } from '../core/piece';
import { File, Position, PositionUtils, Rank } from '../core/position';

/**
 * Casilla de captura al paso disponible.
 *
 * `target` es la casilla que el peón saltó (donde aterriza quien captura),
 * `victim` es la casilla donde está realmente el peón que se come y `byColor`
 * es el color que hizo el salto doble: la captura solo la puede hacer el rival.
 */
export interface EnPassantState {
  target: Position;
  victim: Position;
  byColor: 'white' | 'black';
}

export interface MoveValidationContext {
  board: ChessBoard;
  piece: Piece;
  from: Position;
  to: Position;
  isCapture: boolean;
  enPassant?: EnPassantState | null;
  /**
   * No exigir que el propio rey quede a salvo tras ESTA jugada. Lo usa
   * TurnManager estando en jaque: en ENROQUE basta con poder salir del jaque
   * con las jugadas que quedan en el turno (o, si no hay salida, se juega
   * libremente). Ver TurnManager.legalMovesInCheck.
   */
  relaxKingSafety?: boolean;
}

export interface MoveValidationResult {
  valid: boolean;
  reason?: string;
  /** El peón llega a la última fila y hay que coronarlo. */
  promotion?: boolean;
  /** El movimiento es una captura al paso; hay que retirar el peón de `victim`. */
  enPassantVictim?: Position;
  /** El movimiento es un enroque; hay que mover también la torre. */
  castle?: { rookFrom: Position; rookTo: Position };
}

export class MoveValidator {
  validate(ctx: MoveValidationContext): MoveValidationResult {
    // Validaciones básicas
    if (!PositionUtils.isValid(ctx.to)) {
      return { valid: false, reason: 'Posición fuera del tablero' };
    }

    if (PositionUtils.equals(ctx.from, ctx.to)) {
      return { valid: false, reason: 'La pieza ya está en esa casilla' };
    }

    const targetPiece = ctx.board.getPieceAt(ctx.to);
    if (targetPiece && targetPiece.color === ctx.piece.color) {
      return { valid: false, reason: 'No puedes capturar tus propias piezas' };
    }

    // Validar según tipo de pieza
    switch (ctx.piece.type) {
      case 'pawn': return this.validatePawnMove(ctx);
      case 'rook': return this.validateRookMove(ctx);
      case 'knight': return this.validateKnightMove(ctx);
      case 'bishop': return this.validateBishopMove(ctx);
      case 'queen': return this.validateQueenMove(ctx);
      case 'king': return this.validateKingMove(ctx);
      default: return { valid: false, reason: 'Tipo de pieza desconocido' };
    }
  }

  /** Sentido de avance del peón. El Reverse solo gira la cámara, no las piezas. */
  static pawnDirection(piece: Piece): 1 | -1 {
    return piece.color === 'white' ? 1 : -1;
  }

  /** Fila de coronación del peón. */
  static promotionRank(piece: Piece): Rank {
    return piece.color === 'white' ? 8 : 1;
  }

  // ---------------------------------------------------------------------------
  // Detección de jaque
  // ---------------------------------------------------------------------------

  /** Encuentra al rey del color dado. Devuelve null si no existe (capturado). */
  static findKing(board: ChessBoard, color: 'white' | 'black'): Position | null {
    for (const [, piece] of board.pieces) {
      if (piece.type === 'king' && piece.color === color) {
        return piece.position;
      }
    }
    return null;
  }

  /** ¿La casilla `pos` está atacada por alguna pieza del color `byColor`? */
  static isSquareAttackedBy(
    board: ChessBoard,
    pos: Position,
    byColor: 'white' | 'black'
  ): boolean {
    for (const [, attacker] of board.pieces) {
      if (attacker.color !== byColor) continue;

      const fileDiff = Math.abs(
        PositionUtils.fileToNumber(pos.file) - PositionUtils.fileToNumber(attacker.position!.file)
      );
      const rankDiff = Math.abs(pos.rank - attacker.position!.rank);

      switch (attacker.type) {
        case 'pawn': {
          const dir = MoveValidator.pawnDirection(attacker);
          if (fileDiff === 1 && pos.rank === attacker.position!.rank + dir) return true;
          break;
        }
        case 'knight':
          if ((fileDiff === 2 && rankDiff === 1) || (fileDiff === 1 && rankDiff === 2)) return true;
          break;
        case 'bishop':
          if (fileDiff === rankDiff && fileDiff > 0) {
            if (MoveValidator.checkPathClear(board, attacker.position!, pos).valid) return true;
          }
          break;
        case 'rook':
          if ((fileDiff === 0 || rankDiff === 0) && (fileDiff + rankDiff > 0)) {
            if (MoveValidator.checkPathClear(board, attacker.position!, pos).valid) return true;
          }
          break;
        case 'queen':
          if ((fileDiff === 0 || rankDiff === 0 || fileDiff === rankDiff) && (fileDiff + rankDiff > 0)) {
            if (MoveValidator.checkPathClear(board, attacker.position!, pos).valid) return true;
          }
          break;
        case 'king':
          if (fileDiff <= 1 && rankDiff <= 1 && (fileDiff + rankDiff > 0)) return true;
          break;
      }
    }
    return false;
  }

  /** ¿El rey de `color` está en jaque? */
  static isKingInCheck(board: ChessBoard, color: 'white' | 'black'): boolean {
    const kingPos = MoveValidator.findKing(board, color);
    if (!kingPos) return false;
    const enemy = color === 'white' ? 'black' : 'white';
    return MoveValidator.isSquareAttackedBy(board, kingPos, enemy);
  }

  /**
   * Simula un movimiento sobre una copia del tablero y devuelve true si el
   * resultado deja al rey de `color` en jaque. Se usa para filtrar movimientos
   * ilegales (los que dejan al propio rey en jaque).
   */
  private static simulatesMoveLeavesKingInCheck(
    board: ChessBoard,
    from: Position,
    to: Position,
    color: 'white' | 'black',
    enPassantVictim?: Position
  ): boolean {
    // Clon superficial suficiente: las piezas se reasignan pero no se mutan.
    const simBoard = new ChessBoard();
    for (const [key, piece] of board.pieces) {
      simBoard.pieces.set(key, { ...piece, position: piece.position ? { ...piece.position } : null });
    }

    const piece = simBoard.getPieceAt(from);
    if (!piece) return true; // no debería pasar

    const captured = simBoard.getPieceAt(to);
    if (captured) simBoard.removePiece(to);

    if (enPassantVictim) simBoard.removePiece(enPassantVictim);

    simBoard.removePiece(from);
    simBoard.setPiece(piece, to);

    return MoveValidator.isKingInCheck(simBoard, color);
  }

  // ---------------------------------------------------------------------------
  // Validación de jugadas por pieza
  // ---------------------------------------------------------------------------

  private validatePawnMove(ctx: MoveValidationContext): MoveValidationResult {
    const direction = MoveValidator.pawnDirection(ctx.piece);
    const promotionRank = MoveValidator.promotionRank(ctx.piece);

    const fileDiff = Math.abs(
      PositionUtils.fileToNumber(ctx.to.file) -
      PositionUtils.fileToNumber(ctx.from.file)
    );
    const rankDiff = ctx.to.rank - ctx.from.rank;
    const promotion = ctx.to.rank === promotionRank;

    // Movimiento normal hacia adelante
    if (fileDiff === 0 && rankDiff === direction) {
      if (ctx.board.getPieceAt(ctx.to)) {
        return { valid: false, reason: 'Hay una pieza bloqueando el camino' };
      }
      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color)) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
      return { valid: true, promotion };
    }

    // Salto inicial de dos casillas
    if (fileDiff === 0 && rankDiff === 2 * direction && !ctx.piece.hasMoved) {
      const intermediatePos: Position = {
        file: ctx.from.file,
        rank: (ctx.from.rank + direction) as Rank
      };
      if (ctx.board.getPieceAt(intermediatePos) || ctx.board.getPieceAt(ctx.to)) {
        return { valid: false, reason: 'Hay piezas bloqueando el camino' };
      }
      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color)) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
      return { valid: true };
    }

    // Captura diagonal (normal o al paso)
    if (fileDiff === 1 && rankDiff === direction) {
      let epVictim: Position | undefined;

      if (ctx.isCapture) {
        epVictim = undefined;
      } else {
        const ep = ctx.enPassant;
        if (ep && ep.byColor !== ctx.piece.color && PositionUtils.equals(ep.target, ctx.to)) {
          epVictim = ep.victim;
        } else {
          return { valid: false, reason: 'Captura diagonal requiere pieza enemiga' };
        }
      }

      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color, epVictim)) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
      return { valid: true, promotion, enPassantVictim: epVictim };
    }

    return { valid: false, reason: 'Movimiento de peón inválido' };
  }

  private validateRookMove(ctx: MoveValidationContext): MoveValidationResult {
    const fileDiff = Math.abs(
      PositionUtils.fileToNumber(ctx.to.file) -
      PositionUtils.fileToNumber(ctx.from.file)
    );
    const rankDiff = Math.abs(ctx.to.rank - ctx.from.rank);

    if (fileDiff === 0 || rankDiff === 0) {
      const path = MoveValidator.checkPathClear(ctx.board, ctx.from, ctx.to);
      if (!path.valid) return path;
      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color)) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
      return { valid: true };
    }

    return { valid: false, reason: 'La torre solo se mueve en línea recta' };
  }

  private validateKnightMove(ctx: MoveValidationContext): MoveValidationResult {
    const fileDiff = Math.abs(
      PositionUtils.fileToNumber(ctx.to.file) -
      PositionUtils.fileToNumber(ctx.from.file)
    );
    const rankDiff = Math.abs(ctx.to.rank - ctx.from.rank);

    if ((fileDiff === 2 && rankDiff === 1) || (fileDiff === 1 && rankDiff === 2)) {
      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color)) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
      return { valid: true };
    }

    return { valid: false, reason: 'Movimiento de caballo inválido' };
  }

  private validateBishopMove(ctx: MoveValidationContext): MoveValidationResult {
    const fileDiff = Math.abs(
      PositionUtils.fileToNumber(ctx.to.file) -
      PositionUtils.fileToNumber(ctx.from.file)
    );
    const rankDiff = Math.abs(ctx.to.rank - ctx.from.rank);

    if (fileDiff === rankDiff) {
      const path = MoveValidator.checkPathClear(ctx.board, ctx.from, ctx.to);
      if (!path.valid) return path;
      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color)) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
      return { valid: true };
    }

    return { valid: false, reason: 'El alfil solo se mueve en diagonal' };
  }

  private validateQueenMove(ctx: MoveValidationContext): MoveValidationResult {
    const fileDiff = Math.abs(
      PositionUtils.fileToNumber(ctx.to.file) -
      PositionUtils.fileToNumber(ctx.from.file)
    );
    const rankDiff = Math.abs(ctx.to.rank - ctx.from.rank);

    if (fileDiff === 0 || rankDiff === 0 || fileDiff === rankDiff) {
      const path = MoveValidator.checkPathClear(ctx.board, ctx.from, ctx.to);
      if (!path.valid) return path;
      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color)) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
      return { valid: true };
    }

    return { valid: false, reason: 'Movimiento de reina inválido' };
  }

  private validateKingMove(ctx: MoveValidationContext): MoveValidationResult {
    const fileDiff = Math.abs(
      PositionUtils.fileToNumber(ctx.to.file) -
      PositionUtils.fileToNumber(ctx.from.file)
    );
    const rankDiff = Math.abs(ctx.to.rank - ctx.from.rank);

    // Movimiento normal de una casilla: el rey NO puede ir a casilla atacada.
    // Se simula la jugada (el rey deja su casilla) para que no pueda quedarse
    // en la misma línea de la torre o el alfil que le da jaque.
    if (fileDiff <= 1 && rankDiff <= 1) {
      // Los reyes nunca se tocan, ni siquiera jugando libremente en jaque: un
      // rey no puede comerse al otro (con Wild, el rescate eliminaría a un rey).
      const enemyKing = MoveValidator.findKing(ctx.board, ctx.piece.color === 'white' ? 'black' : 'white');
      if (enemyKing &&
          Math.abs(PositionUtils.fileToNumber(enemyKing.file) - PositionUtils.fileToNumber(ctx.to.file)) <= 1 &&
          Math.abs(enemyKing.rank - ctx.to.rank) <= 1) {
        return { valid: false, reason: 'El rey no puede moverse a una casilla atacada (jaque)' };
      }
      if (!ctx.relaxKingSafety && MoveValidator.simulatesMoveLeavesKingInCheck(ctx.board, ctx.from, ctx.to, ctx.piece.color)) {
        return { valid: false, reason: 'El rey no puede moverse a una casilla atacada (jaque)' };
      }
      return { valid: true };
    }

    // Enroque: el rey no puede enrocar si está en jaque, ni pasar ni terminar
    // en casilla atacada.
    if (rankDiff === 0 && fileDiff === 2) {
      return this.validateCastle(ctx);
    }

    return { valid: false, reason: 'Movimiento de rey inválido' };
  }

  private validateCastle(ctx: MoveValidationContext): MoveValidationResult {
    const homeRank: Rank = ctx.piece.color === 'white' ? 1 : 8;
    const enemy = ctx.piece.color === 'white' ? 'black' : 'white';

    if (ctx.piece.hasMoved) {
      return { valid: false, reason: 'El rey ya se movió: no puedes enrocar' };
    }
    if (ctx.from.rank !== homeRank || ctx.from.file !== 'e') {
      return { valid: false, reason: 'El rey no está en su casilla inicial' };
    }

    // No se puede enrocar estando en jaque.
    if (MoveValidator.isSquareAttackedBy(ctx.board, ctx.from, enemy)) {
      return { valid: false, reason: 'No puedes enrocar estando en jaque' };
    }

    const kingSide = ctx.to.file === 'g';
    const rookFile: File = kingSide ? 'h' : 'a';
    const rookFrom: Position = { file: rookFile, rank: homeRank };
    const rookTo: Position = { file: kingSide ? 'f' : 'd', rank: homeRank };

    const rook = ctx.board.getPieceAt(rookFrom);
    if (!rook || rook.type !== 'rook' || rook.color !== ctx.piece.color) {
      return { valid: false, reason: 'No hay torre para enrocar' };
    }
    if (rook.hasMoved) {
      return { valid: false, reason: 'La torre ya se movió: no puedes enrocar' };
    }

    const betweenFiles: File[] = kingSide ? ['f', 'g'] : ['b', 'c', 'd'];
    for (const file of betweenFiles) {
      if (ctx.board.getPieceAt({ file, rank: homeRank })) {
        return { valid: false, reason: 'Hay piezas entre el rey y la torre' };
      }
    }

    // El rey no pasa ni termina en casilla atacada.
    const kingPassFiles: File[] = kingSide ? ['f', 'g'] : ['c', 'd'];
    for (const file of kingPassFiles) {
      const stepPos: Position = { file, rank: homeRank };
      if (MoveValidator.isSquareAttackedBy(ctx.board, stepPos, enemy)) {
        return { valid: false, reason: 'El rey no puede pasar ni terminar en jaque durante el enroque' };
      }
    }

    return { valid: true, castle: { rookFrom, rookTo } };
  }

  /** Expone checkPathClear como método estático para los helpers de jaque. */
  static checkPathClear(board: ChessBoard, from: Position, to: Position): MoveValidationResult {
    const fileStep = Math.sign(
      PositionUtils.fileToNumber(to.file) -
      PositionUtils.fileToNumber(from.file)
    );
    const rankStep = Math.sign(to.rank - from.rank);

    let currentFile = PositionUtils.fileToNumber(from.file) + fileStep;
    let currentRank = from.rank + rankStep;

    while (currentFile !== PositionUtils.fileToNumber(to.file) ||
           currentRank !== to.rank) {
      const pos = {
        file: PositionUtils.numberToFile(currentFile),
        rank: currentRank as Rank
      };
      if (board.getPieceAt(pos)) {
        return { valid: false, reason: 'El camino está bloqueado' };
      }
      currentFile += fileStep;
      currentRank += rankStep;
    }

    return { valid: true };
  }

  /**
   * Única fuente de verdad de los destinos legales de una pieza: la UI y el
   * `TurnManager` llaman aquí en vez de reimplementar el barrido del tablero.
   */
  getValidMoves(
    board: ChessBoard,
    piece: Piece,
    from: Position,
    enPassant?: EnPassantState | null,
    relaxKingSafety = false
  ): Position[] {
    const validMoves: Position[] = [];

    for (let file = 1; file <= 8; file++) {
      for (let rank = 1; rank <= 8; rank++) {
        const to: Position = {
          file: PositionUtils.numberToFile(file),
          rank: rank as Rank
        };

        if (PositionUtils.equals(from, to)) continue;

        const targetPiece = board.getPieceAt(to);
        const isCapture = !!targetPiece && targetPiece.color !== piece.color;

        const validation = this.validate({
          board,
          piece,
          from,
          to,
          isCapture,
          enPassant,
          relaxKingSafety
        });

        if (validation.valid) {
          validMoves.push(to);
        }
      }
    }

    return validMoves;
  }

  /**
   * "Jaque sin salida": en jaque y sin ninguna jugada que lo salve de una vez.
   * En ENROQUE no es derrota: con una carta de varias jugadas puede escapar
   * (TurnManager decide qué jugadas valen estando en jaque).
   */
  static isKingTrapped(board: ChessBoard, color: 'white' | 'black', enPassant?: EnPassantState | null): boolean {
    return MoveValidator.isKingInCheck(board, color) && !MoveValidator.hasLegalMoves(board, color, enPassant);
  }

  /** ¿El jugador tiene al menos un movimiento legal? (regla normal, sin relajar) */
  static hasLegalMoves(board: ChessBoard, color: 'white' | 'black', enPassant?: EnPassantState | null): boolean {
    const validator = new MoveValidator();
    for (const [, piece] of board.pieces) {
      if (piece.color !== color || !piece.position) continue;
      const moves = validator.getValidMoves(board, piece, piece.position, enPassant);
      if (moves.length > 0) return true;
    }
    return false;
  }
}
