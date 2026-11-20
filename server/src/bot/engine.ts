/**
 * Puente al motor del juego del cliente (src/ en la raíz del repo).
 *
 * El rival automático juega con las mismas reglas (GameManager + TurnManager) y la
 * misma IA que la partida contra la máquina, así que sus jugadas, cartas y estados
 * serializados son idénticos a los de un jugador con el navegador abierto.
 * En producción esbuild empaqueta estos módulos dentro de dist/ (ver build.mjs).
 */

import { GameManager, oppositeColor } from '../../../src/core/game-state';
import type { GameState, PlayerColor } from '../../../src/core/game-state';
import { TurnManager } from '../../../src/game/turn-manager';
import { PieceFactory } from '../../../src/core/piece';
import type { PieceType } from '../../../src/core/piece';
import { ChessBoard } from '../../../src/core/board';
import { serializeGameState, toServerEvent, parseSquare } from '../../../src/ui/pages/game-utils';
import { prepareSearchInput, decideFromInput } from '../../../src/ai/ai-player';
import type { SearchInput } from '../../../src/ai/ai-player';
import type { Difficulty, AIMove } from '../../../src/ai/types';
import { fromGameState, sideOf, genLegal, makeMove as engineMove } from '../../../src/ai/engine/board';
import type { EngineState, Side } from '../../../src/ai/engine/board';
import { findKingRaid } from '../../../src/ai/engine/raid';
import { PROFILES } from '../../../src/ai/engine/profiles';

export {
  PROFILES,
  fromGameState,
  sideOf,
  genLegal,
  engineMove,
  findKingRaid,
  GameManager,
  oppositeColor,
  TurnManager,
  PieceFactory,
  ChessBoard,
  serializeGameState,
  toServerEvent,
  parseSquare,
  prepareSearchInput,
  decideFromInput,
};
export type { GameCard } from '../../../src/cards/card';
export type { EngineState, Side, GameState, PlayerColor, PieceType, SearchInput, Difficulty, AIMove };
