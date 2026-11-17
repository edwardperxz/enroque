/**
 * Prueba de humo del motor de reglas: se ejecuta con
 *   npx tsx scripts/smoke-rules.ts
 * No sustituye a la prueba manual en el navegador, pero cubre las reglas
 * nuevas (coronación, enroque, al paso, Skip, +2, escudo del rey).
 */
import { GameManager } from '../src/core/game-state';
import { TurnManager } from '../src/game/turn-manager';
import { GameDeck } from '../src/cards/deck';
import { PieceFactory } from '../src/core/piece';
import { Position } from '../src/core/position';
import { GameCardFactory } from '../src/cards/card';

let failures = 0;
const check = (name: string, condition: boolean, detail = '') => {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.log(`  FALLA ${name} ${detail}`);
  }
};

const sq = (s: string): Position => ({ file: s[0] as any, rank: Number(s[1]) as any });

// ---------------------------------------------------------------- mazo
console.log('\nMazo');
{
  const deck = new GameDeck();
  const cards = deck.getAllCards();
  const count = (fn: (c: any) => boolean) => cards.filter(fn).length;

  check('42 cartas en total', cards.length === 42, `(hay ${cards.length})`);
  check('28 numéricas', count(c => c.type === 'number') === 28);
  check('solo números 1-5', cards.every(c => c.type !== 'number' || (c.value! >= 1 && c.value! <= 5)));
  check('4 Skip', count(c => c.type === 'skip') === 4);
  check('4 Reverse', count(c => c.type === 'reverse') === 4);
  check('4 +2', count(c => c.type === 'draw-two') === 4);
  check('2 Wild (cada jugador empieza con 1 guardado)', count(c => c.type === 'wild') === 2);
}

// ------------------------------------------------------------ coronación
console.log('\nCoronación');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  state.board.pieces.clear();
  state.board.setPiece(PieceFactory.create('pawn', 'white', sq('a7')), sq('a7'));
  state.board.setPiece(PieceFactory.create('king', 'white', sq('e1')), sq('e1'));
  state.board.setPiece(PieceFactory.create('king', 'black', sq('e8')), sq('e8'));
  state.movesRemaining = 2;

  check('el motor detecta la coronación', tm.isPromotion(state, sq('a7'), sq('a8')));
  const result = tm.makeMove(state, sq('a7'), sq('a8'), 'knight');
  check('el movimiento a la última fila es legal', result.success, result.reason || '');
  check('el peón se convierte en la pieza elegida',
    state.board.getPieceAt(sq('a8'))?.type === 'knight',
    `(es ${state.board.getPieceAt(sq('a8'))?.type})`);
}

// --------------------------------------------------------------- enroque
console.log('\nEnroque');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  // Vaciar f1/g1 y b1/c1/d1 para poder enrocar a los dos lados.
  for (const s of ['b1', 'c1', 'd1', 'f1', 'g1']) state.board.removePiece(sq(s));
  state.movesRemaining = 2;

  const short = tm.makeMove(state, sq('e1'), sq('g1'));
  check('enroque corto permitido', short.success, short.reason || '');
  check('la torre salta a f1', state.board.getPieceAt(sq('f1'))?.type === 'rook');
  check('el rey queda en g1', state.board.getPieceAt(sq('g1'))?.type === 'king');

  // Enroque largo con un rey que ya movió: debe rechazarse.
  const gm2 = new GameManager();
  const state2 = gm2.getState();
  for (const s of ['b1', 'c1', 'd1']) state2.board.removePiece(sq(s));
  state2.board.getPieceAt(sq('e1'))!.hasMoved = true;
  state2.movesRemaining = 1;
  const denied = tm.makeMove(state2, sq('e1'), sq('c1'));
  check('no se puede enrocar con el rey ya movido', !denied.success);
}

// -------------------------------------------------------------- al paso
console.log('\nCaptura al paso');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  state.board.pieces.clear();
  state.board.setPiece(PieceFactory.create('pawn', 'white', sq('e2')), sq('e2'));
  state.board.setPiece(PieceFactory.create('pawn', 'black', sq('d4')), sq('d4'));
  state.movesRemaining = 1;

  tm.makeMove(state, sq('e2'), sq('e4'));
  check('el salto doble deja casilla al paso', state.enPassant?.target.file === 'e' && state.enPassant?.target.rank === 3);

  state.currentPlayer = 'black';
  state.movesRemaining = 1;
  const ep = tm.makeMove(state, sq('d4'), sq('e3'));
  check('el rival captura al paso', ep.success, ep.reason || '');
  check('el peón saltado desaparece', !state.board.getPieceAt(sq('e4')));
  check('la captura se registra', ep.captured?.type === 'pawn');
}

// ------------------------------------------------------ salto doble tras revivir
console.log('\nSalto doble');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  const revived = PieceFactory.create('pawn', 'white', sq('a2'));
  revived.hasMoved = true;               // como lo deja restorePieces
  state.board.removePiece(sq('a2'));
  state.board.setPiece(revived, sq('a2'));
  state.movesRemaining = 1;

  const dbl = tm.makeMove(state, sq('a2'), sq('a4'));
  check('un peón revivido no recupera el salto doble', !dbl.success);
}

// ----------------------------------------------------------------- Skip
console.log('\nCarta Skip');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  state.deck.setCards([GameCardFactory.createSkip('red')]);
  const result = tm.startTurn(state);

  check('Skip no da movimientos', state.movesRemaining === 0);
  check('Skip hace perder el turno a quien la saca', state.currentPlayer === 'black');
  check('el mensaje lo explica', /pierdes el turno/i.test(result.effect?.description || ''));
}

// ------------------------------------------------------------------ +2
console.log('\nCarta +2');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  // Simular dos piezas blancas comidas.
  const lost1 = PieceFactory.create('knight', 'white', sq('b1'));
  const lost2 = PieceFactory.create('bishop', 'white', sq('c1'));
  state.board.removePiece(sq('b1'));
  state.board.removePiece(sq('c1'));
  state.captureTracker.addCapturedPiece(lost1);
  state.captureTracker.addCapturedPiece(lost2);

  state.deck.setCards([GameCardFactory.createDrawTwo('blue')]);
  tm.startTurn(state);

  check('+2 revive el caballo', state.board.getPieceAt(sq('b1'))?.type === 'knight');
  check('+2 revive el alfil', state.board.getPieceAt(sq('c1'))?.type === 'bishop');
  check('+2 hace perder el turno', state.currentPlayer === 'black' && state.movesRemaining === 0);
  check('el montón de comidas queda vacío', state.captureTracker.getCapturedPieces('white').length === 0);

  // Sin piezas comidas no debe romper nada.
  const gm2 = new GameManager();
  const state2 = gm2.getState();
  state2.deck.setCards([GameCardFactory.createDrawTwo('blue')]);
  const r2 = tm.startTurn(state2);
  check('+2 sin piezas comidas avisa', /no tenías piezas/i.test(r2.effect?.description || ''));

  // Colocación a elegir: el jugador decide la casilla de cada pieza, una a una.
  const gm3 = new GameManager();
  const s3 = gm3.getState();
  s3.board.removePiece(sq('b1'));
  s3.board.removePiece(sq('a2'));
  s3.captureTracker.addCapturedPiece(PieceFactory.create('knight', 'white', sq('b1')));
  s3.captureTracker.addCapturedPiece(PieceFactory.create('pawn', 'white', sq('a2')));
  s3.deck.setCards([GameCardFactory.createDrawTwo('blue')]);
  const r3 = tm.startTurn(s3, { chooseRestoreSquares: true });
  check('+2 a elegir deja la colocación pendiente', !!s3.pendingRestore && r3.effect?.pendingRestore === 2);
  check('+2 a elegir no pasa el turno todavía', s3.currentPlayer === 'white');
  check('primero va el peón (la última comida)', tm.getNextRestorePiece(s3) === 'pawn');
  const pawnSquares = tm.getRestoreSquares(s3).map((p) => `${p.file}${p.rank}`);
  check('el peón solo puede ir a la segunda fila', pawnSquares.length === 1 && pawnSquares[0] === 'a2', pawnSquares.join(','));
  check('el peón no puede ir a la primera fila', !tm.placeRestoredPiece(s3, sq('b1')).success);
  check('no se puede mover mientras se colocan', !tm.makeMove(s3, sq('e2'), sq('e4')).success);
  check('el peón se coloca en a2', tm.placeRestoredPiece(s3, sq('a2')).success && s3.board.getPieceAt(sq('a2'))?.type === 'pawn');
  const knightSquares = tm.getRestoreSquares(s3).map((p) => `${p.file}${p.rank}`);
  check('el caballo puede ir a la casilla libre de la primera fila', knightSquares.join(',') === 'b1', knightSquares.join(','));
  check('fuera de las dos primeras filas no vale', !tm.placeRestoredPiece(s3, sq('d4')).success);
  const last = tm.placeRestoredPiece(s3, sq('b1'));
  check('la última pieza cierra el +2', last.success && last.done && !s3.pendingRestore);
  check('y el turno pasa al rival', s3.currentPlayer === 'black' && s3.movesRemaining === 0);
  check('el historial registra las casillas elegidas',
    s3.moveHistory.at(-1)?.restored?.map((p) => p.square).join(',') === 'a2,b1');
}

// -------------------------------------------------------------- Reverse
console.log('\nCarta Reverse');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  state.deck.setCards([GameCardFactory.createReverse('green')]);
  tm.startTurn(state);

  check('Reverse intercambia los bandos', state.colorSwapped === true);
  check('Reverse pasa el mando al otro ejército', state.currentPlayer === 'black');
  check('Reverse no reubica las piezas', state.board.getPieceAt(sq('e1'))?.type === 'king');
  check('Reverse no repinta las piezas', state.board.getPieceAt(sq('e1'))?.color === 'white');
  check('Reverse da 1 movimiento', state.movesRemaining === 1);

  // Ahora quien sacó la carta mueve las negras, y los peones siguen avanzando
  // en el mismo sentido de siempre.
  const ownPieces = tm.makeMove(state, sq('e2'), sq('e3'));
  check('ya no puede mover su antiguo ejército', !ownPieces.success);

  const fwd = tm.makeMove(state, sq('e7'), sq('e6'));
  check('los peones siguen moviéndose tras el Reverse', fwd.success, fwd.reason || '');

  // Al agotar el movimiento el turno vuelve al otro jugador, que ahora
  // maneja las blancas.
  tm.makeMove(state, sq('d7'), sq('d6'));
  check('tras el Reverse el turno vuelve al rival', state.currentPlayer === 'white');
  check('el intercambio de bandos se mantiene', state.colorSwapped === true);

  // Un segundo Reverse deshace el intercambio.
  state.deck.setCards([GameCardFactory.createReverse('red')]);
  tm.startTurn(state);
  check('dos Reverse devuelven los bandos originales', state.colorSwapped === false);
  check('y el mando vuelve a las negras', state.currentPlayer === 'black');
}

// ------------------------------------------------------- rey y escudo Wild
console.log('\nCaptura del rey');
{
  // Sin escudo: la partida termina en el acto.
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  state.board.pieces.clear();
  state.board.setPiece(PieceFactory.create('queen', 'white', sq('d1')), sq('d1'));
  state.board.setPiece(PieceFactory.create('king', 'black', sq('d8')), sq('d8'));
  state.players.get('black')!.savedWild = null; // los jugadores empiezan con escudo
  state.movesRemaining = 1;

  const kill = tm.makeMove(state, sq('d1'), sq('d8'));
  check('comer el rey sin escudo termina la partida', state.phase === 'finished');
  check('gana quien comió el rey', state.winner === 'white', `(winner=${state.winner})`);
  check('no queda la fase bloqueante', state.kingCaptureState === null);
  check('el resultado lo indica', kill.gameOver === true);

  // Con escudo: hay rescate.
  const gm2 = new GameManager();
  const state2 = gm2.getState();
  state2.board.pieces.clear();
  state2.board.setPiece(PieceFactory.create('queen', 'white', sq('d1')), sq('d1'));
  state2.board.setPiece(PieceFactory.create('king', 'black', sq('d8')), sq('d8'));
  state2.players.get('black')!.savedWild = GameCardFactory.createWild(0);
  state2.movesRemaining = 1;

  tm.makeMove(state2, sq('d1'), sq('d8'));
  check('con escudo se abre la fase de rescate', state2.phase === 'king-captured');
  check('decide el dueño del rey', state2.currentPlayer === 'black');
  check('sin movimientos pendientes (el servidor cambia de turno)', state2.movesRemaining === 0);

  const rescue = tm.attemptKingRescue(state2);
  check('el rescate funciona', rescue.success, rescue.reason);
  check('el rey vuelve a d8', state2.board.getPieceAt(sq('d8'))?.type === 'king');
  check('el atacante muere', state2.board.getPieceAt(sq('d1')) === undefined);
  check('el escudo se gasta', state2.players.get('black')!.savedWild === null);
  check('la partida continúa', state2.phase === 'playing');
  check('el turno pasa al atacante', state2.currentPlayer === 'white');
}

// --------------------------------------------------------- mazo agotado
console.log('\nMazo agotado');
{
  const gm = new GameManager();
  const state = gm.getState();
  const tm = new TurnManager();

  state.deck.setCards([]);
  state.deck.setDiscardPile([]);
  const r = tm.startTurn(state);

  check('la partida termina en tablas', state.phase === 'draw' && state.movesRemaining === 0);
  check('lo explica al jugador', /no quedan cartas/i.test(r.reason || ''));
}

console.log(failures === 0 ? '\nTodo correcto.\n' : `\n${failures} comprobaciones fallidas.\n`);
if (failures > 0) process.exit(1);
process.exit(failures === 0 ? 0 : 1);
