/**
 * Sistema de ELO para ENROQUE
 *
 * Fórmula ELO estándar:
 * - Factor K = 32 (estándar FIDE para jugadores nuevos)
 * - Rating mínimo = 100 (no puede bajar más)
 * - Rating inicial = 300
 *
 * Cálculo:
 * 1. Calcular expectativa de victoria para cada jugador
 * 2. Comparar resultado real vs expectativa
 * 3. Ajustar rating según la diferencia
 *
 * Si ganas contra jugador más fuerte: ganas más puntos
 * Si ganas contra jugador más débil: ganas menos puntos
 * Si pierdes contra jugador más fuerte: pierdes menos puntos
 * Si pierdes contra jugador más débil: pierdes más puntos
 */

const K_FACTOR = 32;
const MIN_RATING = 100;
const INITIAL_RATING = 300;

/**
 * Calcula la expectativa de victoria de un jugador
 * @param rating1 Rating del jugador
 * @param rating2 Rating del oponente
 * @returns Expectativa de victoria (0 a 1)
 */
function calculateExpectation(rating1: number, rating2: number): number {
  return 1 / (1 + Math.pow(10, (rating2 - rating1) / 400));
}

/**
 * Calcula el cambio de rating para un jugador
 * @param playerRating Rating actual del jugador
 * @param opponentRating Rating del oponente
 * @param result 1 = victoria, 0.5 = tablas, 0 = derrota
 * @returns Cambio de rating (puede ser negativo)
 */
function calculateRatingChange(
  playerRating: number,
  opponentRating: number,
  result: number
): number {
  const expectation = calculateExpectation(playerRating, opponentRating);
  const change = Math.round(K_FACTOR * (result - expectation));
  return change;
}

/**
 * Aplica el cambio de rating asegurando que no baje del mínimo
 * @param currentRating Rating actual
 * @param change Cambio de rating
 * @returns Nuevo rating
 */
function applyRatingChange(currentRating: number, change: number): number {
  const newRating = currentRating + change;
  return Math.max(MIN_RATING, newRating);
}

/**
 * Calcula los nuevos ratings después de una partida
 * @param player1Rating Rating del jugador 1
 * @param player2Rating Rating del jugador 2
 * @param winnerId ID del ganador (null si tablas)
 * @param player1Id ID del jugador 1
 * @param player2Id ID del jugador 2
 * @returns Objeto con cambios de rating y nuevos ratings
 */
export function calculateNewRatings(
  player1Rating: number,
  player2Rating: number,
  winnerId: string | null,
  player1Id: string,
  player2Id: string
): {
  ratingChange1: number;
  ratingChange2: number;
  newRating1: number;
  newRating2: number;
} {
  // Determinar resultado para cada jugador
  let result1: number;
  let result2: number;

  if (!winnerId) {
    // Tablas
    result1 = 0.5;
    result2 = 0.5;
  } else if (winnerId === player1Id) {
    // Jugador 1 gana
    result1 = 1;
    result2 = 0;
  } else {
    // Jugador 2 gana
    result1 = 0;
    result2 = 1;
  }

  // Calcular cambios de rating
  const ratingChange1 = calculateRatingChange(player1Rating, player2Rating, result1);
  const ratingChange2 = calculateRatingChange(player2Rating, player1Rating, result2);

  // Aplicar cambios asegurando mínimo
  const newRating1 = applyRatingChange(player1Rating, ratingChange1);
  const newRating2 = applyRatingChange(player2Rating, ratingChange2);

  return {
    ratingChange1,
    ratingChange2,
    newRating1,
    newRating2,
  };
}

/**
 * Obtiene el rating inicial para nuevos jugadores
 */
export function getInitialRating(): number {
  return INITIAL_RATING;
}

/**
 * Obtiene el rating mínimo permitido
 */
export function getMinRating(): number {
  return MIN_RATING;
}
