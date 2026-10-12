import { GameState, oppositeColor } from '../core/game-state';

export class BoardFlipper {
  /**
   * Reverse: los dos jugadores intercambian de bando.
   *
   * No se mueve ni se repinta ninguna pieza: lo que cambia es de quién es cada
   * ejército. Quien saca la carta se queda con su turno, pero a partir de ahora
   * juega con el ejército contrario (y con el escudo y las piezas comidas que
   * venían con él), así que el turno actual pasa al color opuesto.
   *
   * Como cada cliente dibuja el tablero desde el punto de vista de su color
   * efectivo, el cambio de bando ya gira la vista por sí solo.
   */
  swapColors(gameState: GameState): void {
    gameState.colorSwapped = !gameState.colorSwapped;

    // El mismo jugador sigue jugando; ahora le tocan las piezas del otro color.
    gameState.currentPlayer = oppositeColor(gameState.currentPlayer);

    // La casilla al paso quedó a nombre del bando anterior: ya no aplica.
    gameState.enPassant = null;
  }
}
