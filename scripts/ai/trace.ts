import { GameManager } from '../../src/core/game-state';
import { TurnManager } from '../../src/game/turn-manager';
import { computeDecision } from '../../src/ai/ai-player';
import { Difficulty } from '../../src/ai/types';
import { mulberry32 } from './arena-lib';

const args = process.argv.slice(2).filter(a => a !== '--');
const [a, b] = [args[0] as Difficulty, args[1] as Difficulty];
const seed = Number(args[2] ?? 1);
const gs = new GameManager().getState();
const tm = new TurnManager();
const rng = mulberry32(seed);
const cards = gs.deck.getAllCards();
for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
gs.deck.setCards(cards);
for (let t = 0; t < 60 && gs.phase !== 'finished' && gs.phase !== 'draw'; t++) {
  if (gs.phase === 'king-captured') { console.log('  rescate', tm.attemptKingRescue(gs).reason); continue; }
  const st = tm.startTurn(gs);
  const who = (gs.currentPlayer === 'white') !== gs.colorSwapped ? `A(${a})` : `B(${b})`;
  console.log(`T${t} ${gs.currentPlayer} ${who} carta=${st.card?.type}${st.card?.value ?? ''} moves=${gs.movesRemaining} wilds W=${!!gs.players.get('white')!.savedWild} B=${!!gs.players.get('black')!.savedWild}`);
  if (st.skipped || gs.movesRemaining === 0) continue;
  const d = computeDecision(gs, ((gs.currentPlayer === 'white') !== gs.colorSwapped ? a : b));
  for (const m of d.moves) {
    const r = tm.makeMove(gs, { file: m.from[0] as any, rank: +m.from[1] as any }, { file: m.to[0] as any, rank: +m.to[1] as any }, 'queen');
    console.log(`   ${m.pieceType} ${m.from}-${m.to}${r.captured ? ' x' + r.captured.type : ''}${r.check ? '+' : ''}${r.success ? '' : ' FALLO ' + r.reason}`);
  }
  if (gs.phase === 'playing' && gs.movesRemaining > 0) tm.endTurn(gs);
}
console.log('fin', gs.phase, gs.winner);
