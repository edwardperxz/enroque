/**
 * Conductor de las partidas contra rivales automáticos.
 *
 * Cada vez que cambia una sala con bot (jugada, carta, rescate, tiempo agotado) se
 * revisa a quién le toca. En su turno el bot hace lo mismo que el navegador de un
 * jugador: roba carta, piensa, juega sus movimientos de uno en uno y rescata a su
 * rey con el Wild. Todo pasa por utils/game-actions, igual que los sockets, con
 * pausas de persona (nunca responde al instante ni se agota el reloj).
 */

import { prisma, getIO } from '../index.js';
import logger from '../utils/logger.js';
import { processCard, processDraw, processMove, processTurnTimeout, processUpdate, TURN_TIME_LIMIT_MS } from '../utils/game-actions.js';
import { readSecret, saveDeckOrder } from '../utils/secret-deck.js';
import { TurnManager, oppositeColor, prepareSearchInput, toServerEvent, parseSquare } from './engine.js';
import type { Difficulty, GameCard, GameState } from './engine.js';
import { hydrateGameState, parseJson, serializeCardState, serializeGameState } from './state.js';
import { searchTurn } from './search.js';
import {
  holdBackEarlyKill,
  isNemesisName,
  leavesSafeCard,
  safestPlan,
  luckyDrawForBot,
  nemesisDifficulty,
  prepareDeckForHuman,
  rigNextHumanCard,
  simulateTurnEnd,
} from './nemesis.js';

interface BotGame {
  roomId: string;
  botUserId: string;
  difficulty: Difficulty;
  timer: ReturnType<typeof setTimeout> | null;
  busy: boolean;
  /** Llegó un cambio mientras el bot actuaba: se revisa otra vez al terminar. */
  dirty: boolean;
  /** Turnos seguidos que el jugador dejó agotar (para soltar partidas abandonadas). */
  humanTimeouts: number;
  /** Rival «némesis» de unranked (ver nemesis.ts): imposible de ganar. */
  nemesis: boolean;
}

const games = new Map<string, BotGame>();
/** Salas ya comprobadas que son entre personas (evita consultar en cada jugada). */
const humanRooms = new Set<string>();
const MAX_HUMAN_ROOMS_CACHE = 5000;

/** Espera tras un cambio antes de revisar la sala (deja asentarse las escrituras). */
const SETTLE_MS = 250;
/**
 * Tope de tiempo de búsqueda de la IA por turno (CPU del servidor). Los perfiles
 * altos llegan a 2,5 s; los bots no lo necesitan, y el némesis gana por la suerte
 * del mazo, no por pensar más.
 */
const BOT_SEARCH_MS = 700;
const NEMESIS_SEARCH_MS = 450;

/** Tras dos turnos agotados sin nadie mirando la partida, el bot deja de esperar. */
const ABANDON_AFTER_TIMEOUTS = 2;

/**
 * Escala de las pausas «humanas» del bot (1 = ritmo real). Solo para pruebas
 * automáticas: con 0.05 una partida entera dura segundos en vez de minutos.
 */
const DELAY_SCALE = Number(process.env.BOT_DELAY_SCALE) > 0 ? Number(process.env.BOT_DELAY_SCALE) : 1;

const tm = new TurnManager();
const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms * DELAY_SCALE));
type Army = 'WHITE' | 'BLACK';
const otherArmy = (a: Army): Army => (a === 'WHITE' ? 'BLACK' : 'WHITE');

/**
 * Nivel de juego según el rating del jugador. A veces un punto por debajo:
 * las personas no juegan siempre igual de bien.
 */
export function difficultyFor(rating: number): Difficulty {
  const levels: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];
  let i = rating < 450 ? 0 : rating < 800 ? 1 : rating < 1150 ? 2 : 3;
  if (i > 0 && Math.random() < 0.25) i--;
  return levels[i];
}

/** Bots con partida en curso (para no darle dos partidas al mismo). */
export const busyBots = (): Set<string> => new Set([...games.values()].map((g) => g.botUserId));

/** Empieza a conducir la partida recién creada contra `botUserId`. */
export function startBotGame(roomId: string, botUserId: string, humanRating: number, nemesis = false): void {
  const game: BotGame = {
    roomId,
    botUserId,
    difficulty: nemesis ? 'expert' : difficultyFor(humanRating),
    timer: null,
    busy: false,
    dirty: false,
    humanTimeouts: 0,
    nemesis,
  };
  games.set(roomId, game);
  // El jugador tarda un poco en ver el enfrentamiento y cargar el tablero.
  schedule(game, randInt(3500, 6000) * DELAY_SCALE);
}

/** Aviso de cambio en una sala (lo llama utils/game-actions tras cada acción). */
export function onRoomChanged(roomId: string): void {
  const game = games.get(roomId);
  if (game) {
    schedule(game, SETTLE_MS);
    return;
  }
  if (humanRooms.has(roomId)) return;
  // Sala desconocida: puede ser una partida con bot que se soltó (abandono) o
  // de antes de un reinicio y que vuelve a moverse.
  adopt(roomId).catch((error) => logger.error('Error al revisar una sala:', error));
}

async function adopt(roomId: string, delay = SETTLE_MS): Promise<void> {
  const room = await prisma.gameRoom.findUnique({
    where: { id: roomId },
    select: {
      status: true,
      matchType: true,
      player1User: { select: { id: true, isBot: true, rating: true, username: true } },
      player2User: { select: { id: true, isBot: true, rating: true, username: true } },
    },
  });
  if (!room || games.has(roomId)) return;
  const bot = room.player1User?.isBot ? room.player1User : room.player2User?.isBot ? room.player2User : null;
  if (!bot) {
    if (humanRooms.size >= MAX_HUMAN_ROOMS_CACHE) humanRooms.clear();
    humanRooms.add(roomId);
    return;
  }
  if (room.status !== 'PLAYING') return;
  const human = bot === room.player1User ? room.player2User : room.player1User;
  const nemesis = room.matchType === 'UNRANKED' && isNemesisName(bot.username);
  const game: BotGame = {
    roomId,
    botUserId: bot.id,
    difficulty: nemesis ? 'expert' : difficultyFor(human?.rating ?? 300),
    timer: null,
    busy: false,
    dirty: false,
    humanTimeouts: 0,
    nemesis,
  };
  games.set(roomId, game);
  schedule(game, delay);
}

/** Al arrancar el servidor: retoma las partidas con bot que quedaron en curso. */
export async function resumeBotGames(): Promise<void> {
  const rooms = await prisma.gameRoom.findMany({
    where: {
      status: 'PLAYING',
      OR: [{ player1User: { isBot: true } }, { player2User: { isBot: true } }],
    },
    select: { id: true },
  });
  for (const r of rooms) await adopt(r.id, randInt(2000, 5000));
  if (rooms.length > 0) logger.info(`🤖 ${rooms.length} partidas automáticas retomadas`);
}

function stop(game: BotGame): void {
  if (game.timer) clearTimeout(game.timer);
  game.timer = null;
  games.delete(game.roomId);
}

function schedule(game: BotGame, delay: number): void {
  if (game.busy) {
    game.dirty = true;
    return;
  }
  if (game.timer) clearTimeout(game.timer);
  game.timer = setTimeout(() => void run(game), delay);
}

async function run(game: BotGame): Promise<void> {
  game.timer = null;
  game.busy = true;
  game.dirty = false;
  try {
    await step(game);
  } catch (error) {
    logger.error(`Error del rival automático en la sala ${game.roomId}:`, error);
  } finally {
    game.busy = false;
    if (game.dirty && games.get(game.roomId) === game) schedule(game, SETTLE_MS);
  }
}

const loadRoom = (roomId: string) => prisma.gameRoom.findUnique({ where: { id: roomId } });
type Room = NonNullable<Awaited<ReturnType<typeof loadRoom>>>;

/** Color con el que empezó el bot (su asiento). */
function botStartArmy(game: BotGame, room: Room): Army {
  const seatColor = String(room.player1UserId === game.botUserId ? room.player1Color : room.player2Color).toUpperCase();
  return seatColor === 'BLACK' ? 'BLACK' : 'WHITE';
}

/** Ejército que controla el bot ahora mismo (cada Reverse lo cambia). */
function botArmy(game: BotGame, room: Room): Army {
  const start = botStartArmy(game, room);
  return parseJson(room.boardState)?.colorSwapped ? otherArmy(start) : start;
}

const lower = (a: Army) => a.toLowerCase() as 'white' | 'black';

/** ¿Sigue siendo turno del bot con ese ejército? (el jugador pudo rendirse mientras pensaba) */
async function stillBotTurn(game: BotGame, army: Army): Promise<Room | null> {
  const room = await loadRoom(game.roomId);
  if (!room || room.status !== 'PLAYING' || room.currentTurn !== army) return null;
  return room;
}

/** Igual que stillBotTurn pero sin leer el estado (entre jugada y jugada). */
async function stillBotTurnLight(game: BotGame, army: Army): Promise<boolean> {
  const room = await prisma.gameRoom.findUnique({
    where: { id: game.roomId },
    select: { status: true, currentTurn: true },
  });
  return !!room && room.status === 'PLAYING' && room.currentTurn === army;
}

/** El némesis trabaja con el orden real del mazo (el estado guardado solo tiene el público). */
async function withRealDeck(game: BotGame, gs: GameState, boardState: string): Promise<void> {
  const secret = await readSecret(game.roomId, boardState);
  gs.deck.setCards(secret.cards);
}

async function step(game: BotGame): Promise<void> {
  const room = await loadRoom(game.roomId);
  if (!room || room.status !== 'PLAYING') {
    stop(game);
    return;
  }

  const army = botArmy(game, room);
  const full = parseJson(room.boardState);
  const phase: string = full?.phase ?? 'playing';
  if (phase === 'finished' || phase === 'draw') return;

  if (room.currentTurn !== army) {
    watchHumanTurn(game, room);
    return;
  }

  if (phase === 'king-captured') {
    const victim = String(full?.kingCaptureState?.capturedKing?.color ?? '').toUpperCase();
    if (victim === army) await rescueKing(game, army);
    else await humanDidNotRescue(game, army);
    return;
  }

  if (room.movesRemaining <= 0) await drawCard(game, army);
  else await playMoves(game, army);
}

/**
 * Turno del jugador: si deja agotar el reloj, el bot lo avisa como haría el
 * navegador del rival. Si además nadie está mirando la partida, se suelta.
 */
function watchHumanTurn(game: BotGame, room: Room): void {
  // Robó carta: está jugando.
  if (room.movesRemaining > 0) game.humanTimeouts = 0;
  const started = room.turnStartedAt?.getTime() ?? Date.now();
  const wait = Math.max(1000, started + TURN_TIME_LIMIT_MS + randInt(800, 2500) - Date.now());
  const turn = room.currentTurn;
  if (game.timer) clearTimeout(game.timer);
  game.timer = setTimeout(() => {
    game.timer = null;
    const watchers = getIO().sockets.adapter.rooms.get(`game:${game.roomId}`)?.size ?? 0;
    if (game.humanTimeouts >= ABANDON_AFTER_TIMEOUTS && watchers === 0) {
      logger.info(`🤖 Partida ${game.roomId} abandonada por el jugador: el rival deja de esperar`);
      stop(game);
      return;
    }
    game.humanTimeouts++;
    processTurnTimeout({ gameId: game.roomId, playerColor: turn }).catch((error) =>
      logger.error('Error al avisar del tiempo agotado:', error)
    );
  }, wait);
}

/** Pausa antes de cada acción, como alguien mirando el tablero. */
const thinkPause = () => randInt(1100, 3600) + (Math.random() < 0.12 ? randInt(2500, 8000) : 0);

async function drawCard(game: BotGame, army: Army): Promise<void> {
  await sleep(randInt(900, 3200));
  const room = await stillBotTurn(game, army);
  if (!room || room.movesRemaining > 0) return;

  const gs = hydrateGameState(room);
  if (gs.phase !== 'playing') return;
  const botStart = lower(botStartArmy(game, room));

  // Roba como un jugador: el servidor saca la carta de su mazo secreto. El némesis
  // ordena antes ese mazo real a su favor.
  const reorder = game.nemesis
    ? (cards: GameCard[], discard: GameCard[]) => {
        gs.deck.setCards(cards);
        gs.deck.setDiscardPile(discard);
        luckyDrawForBot(gs, botStart);
        return { cards: gs.deck.getAllCards(), discard: gs.deck.getDiscardPile() };
      }
    : undefined;
  const drawn = await processDraw({ gameId: game.roomId, playerColor: army }, game.botUserId, reorder);
  // Sin carta: el servidor ya cerró la partida en tablas.
  if (!drawn.success || !drawn.card) return;

  // Igual que el navegador: la carta encima del mazo público y se aplica su efecto.
  gs.deck.setCards([...(drawn.deck ?? []), drawn.card]);
  gs.deck.setDiscardPile(drawn.discardPile ?? []);
  const historyBefore = gs.moveHistory.length;
  const result = tm.startTurn(gs);
  if (result.skipped) return;

  // Skip (o +2 que cierra el turno): el jugador roba ya, se le prepara la carta.
  if (game.nemesis && gs.phase === 'playing' && gs.movesRemaining === 0 && gs.currentPlayer !== army.toLowerCase()) {
    await withRealDeck(game, gs, room.boardState);
    prepareDeckForHuman(gs);
    rigNextHumanCard(gs, gs, botStart);
    await saveDeckOrder(game.roomId, room.boardState, gs.deck.getAllCards());
  }

  const event =
    gs.moveHistory.length > historyBefore
      ? toServerEvent(gs.moveHistory[gs.moveHistory.length - 1], gs.moveHistory.length)
      : undefined;

  await processCard(
    {
      gameId: game.roomId,
      playerColor: army,
      card: {
        card: result.card,
        newCardState: serializeCardState(gs),
        newBoardState: serializeGameState(gs),
        movesRemaining: gs.movesRemaining,
        currentTurn: gs.currentPlayer.toUpperCase(),
        event,
      },
    },
    game.botUserId
  );
}

async function playMoves(game: BotGame, army: Army): Promise<void> {
  const room = await stillBotTurn(game, army);
  if (!room || room.movesRemaining <= 0) return;
  const gs = hydrateGameState(room);
  if (gs.phase !== 'playing' || gs.currentPlayer !== army.toLowerCase()) return;

  const botStart = lower(botStartArmy(game, room));
  const difficulty = game.nemesis ? nemesisDifficulty(gs, botStart) : game.difficulty;
  const budget = game.nemesis ? NEMESIS_SEARCH_MS : BOT_SEARCH_MS;
  const [planned] = await Promise.all([searchTurn(prepareSearchInput(gs, difficulty), budget), sleep(thinkPause())]);
  let moves = planned;

  // Némesis: el plan no puede dejar al jugador sin ninguna carta segura (si no,
  // prueba a jugar menos o un plan alternativo) y antes de mover deja preparada la
  // carta que robará el jugador (las jugadas no tocan el mazo, así que cada estado
  // enviado ya la lleva).
  if (game.nemesis) {
    await withRealDeck(game, gs, room.boardState);
    prepareDeckForHuman(gs);
    moves = holdBackEarlyKill(gs, planned, botStart, parseSquare);
    if (!leavesSafeCard(simulateTurnEnd(gs, moves, parseSquare), botStart)) {
      const alt = holdBackEarlyKill(gs, await searchTurn(prepareSearchInput(gs, 'hard'), NEMESIS_SEARCH_MS), botStart, parseSquare);
      moves = safestPlan(gs, [moves, alt], botStart, parseSquare).moves;
    }
    rigNextHumanCard(gs, simulateTurnEnd(gs, moves, parseSquare), botStart);
    await saveDeckOrder(game.roomId, room.boardState, gs.deck.getAllCards());
  }

  for (let i = 0; i < moves.length; i++) {
    if (gs.phase !== 'playing' || gs.movesRemaining <= 0) return;
    if (!(await stillBotTurnLight(game, army))) return;

    const from = parseSquare(moves[i].from);
    const to = parseSquare(moves[i].to);
    if (!from || !to) break;
    const pieceType = gs.board.getPieceAt(from)?.type || 'pawn';
    const result = tm.makeMove(gs, from, to, 'queen');
    if (!result.success) break;

    const sent = await processMove(
      {
        gameId: game.roomId,
        playerColor: army,
        move: {
          moveNumber: gs.moveHistory.length,
          pieceType,
          from: `${from.file}${from.rank}`,
          to: `${to.file}${to.rank}`,
          captured: result.captured?.type,
          quality: String(result.quality || 'regular').toUpperCase(),
          newBoardState: serializeGameState(gs),
          newCardState: serializeCardState(gs),
          movesRemaining: gs.movesRemaining,
        },
      },
      game.botUserId
    );
    if (!sent.success) {
      logger.warn(`Jugada del rival automático rechazada en ${game.roomId}: ${sent.error}`);
      await endTurnEarly(game, army);
      return;
    }

    if (i < moves.length - 1) await sleep(randInt(1100, 3800));
  }

  // Sobran jugadas (sin movimientos útiles o una falló): se cierra el turno.
  if (gs.phase === 'playing' && gs.currentPlayer === army.toLowerCase() && gs.movesRemaining > 0) {
    await endTurnEarly(game, army, gs);
  }
}

/** Cierra el turno del bot aunque le queden jugadas (como «terminar turno» en el cliente). */
async function endTurnEarly(game: BotGame, army: Army, local?: GameState): Promise<void> {
  let gs = local;
  if (!gs) {
    const room = await stillBotTurn(game, army);
    if (!room) return;
    gs = hydrateGameState(room);
  }
  if (gs.phase !== 'playing') return;
  tm.endTurn(gs);
  await processUpdate(
    {
      gameId: game.roomId,
      playerColor: army,
      update: {
        newBoardState: serializeGameState(gs),
        newCardState: serializeCardState(gs),
        movesRemaining: gs.movesRemaining,
        currentTurn: gs.currentPlayer.toUpperCase(),
      },
    },
    game.botUserId
  );
}

/** El jugador le comió el rey al bot: con el Wild guardado, lo rescata. */
async function rescueKing(game: BotGame, army: Army): Promise<void> {
  await sleep(randInt(1500, 4000));
  const room = await stillBotTurn(game, army);
  if (!room) return;
  const gs = hydrateGameState(room);
  if (gs.phase !== 'king-captured') return;

  const historyBefore = gs.moveHistory.length;
  tm.attemptKingRescue(gs);
  const event =
    gs.moveHistory.length > historyBefore
      ? toServerEvent(gs.moveHistory[gs.moveHistory.length - 1], gs.moveHistory.length)
      : undefined;

  await processUpdate(
    {
      gameId: game.roomId,
      playerColor: army,
      update: {
        newBoardState: serializeGameState(gs),
        newCardState: serializeCardState(gs),
        movesRemaining: gs.movesRemaining,
        currentTurn: gs.currentPlayer.toUpperCase(),
        event,
      },
    },
    game.botUserId
  );
}

/**
 * El jugador dejó agotar el tiempo con su rey comido sin usar el Wild: equivale a
 * no rescatarlo, así que la partida termina (si no, quedaría bloqueada).
 */
async function humanDidNotRescue(game: BotGame, army: Army): Promise<void> {
  const room = await stillBotTurn(game, army);
  if (!room) return;
  const gs = hydrateGameState(room);
  if (gs.phase !== 'king-captured' || !gs.kingCaptureState) return;
  const victim = gs.kingCaptureState.capturedKing.color;
  gs.phase = 'finished';
  gs.winner = oppositeColor(victim);
  gs.kingCaptureState = null;
  gs.movesRemaining = 0;
  await processUpdate(
    {
      gameId: game.roomId,
      playerColor: army,
      update: { newBoardState: serializeGameState(gs), movesRemaining: 0 },
    },
    game.botUserId
  );
}
