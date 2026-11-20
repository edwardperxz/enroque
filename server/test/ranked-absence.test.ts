import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { setupMocks } from './helpers.ts';

let present: string[] = [];
let isBot = false;
const updateMany = mock.fn(async (_a: any) => ({ count: 0 })); // count 0 => endGame corta; basta para detectarlo
const room = (matchType: string) => ({
  id: 'g1', status: 'PLAYING', currentTurn: 'WHITE', matchType, player1Color: 'WHITE',
  player1UserId: 'p1', player2UserId: 'p2', boardState: '{}', turnStartedAt: new Date(0),
});
let current: any;
const prisma = {
  gameRoom: { findUnique: async () => current, update: async () => ({}), updateMany },
  user: { findUnique: async () => ({ isBot }) },
};
const io = {
  to: () => ({ emit() {} }),
  in: () => ({ fetchSockets: async () => present.map((id) => ({ userId: id })) }),
};
setupMocks(prisma, io);
const { processTurnTimeout, RANKED_ABSENCE_FORFEIT_MS } = await import('../src/utils/game-actions.ts');

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
async function run(t: any, matchType: string, opts: { present?: string[]; bot?: boolean; returnAt?: number } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  t.mock.timers.setTime(1_000_000);
  updateMany.mock.resetCalls();
  present = opts.present ?? [];
  isBot = !!opts.bot;
  current = room(matchType);
  await processTurnTimeout({ gameId: 'g1', playerColor: 'WHITE' });
  await flush();
  if (opts.returnAt !== undefined) {
    t.mock.timers.tick(opts.returnAt);
    present = ['p1'];
  }
  t.mock.timers.tick(RANKED_ABSENCE_FORFEIT_MS);
  await flush();
}

test('ranked: ausente 30s -> endGame (rival p2 gana)', async (t) => {
  await run(t, 'MATCHMAKED');
  assert.equal(updateMany.mock.callCount(), 1);
  assert.equal(updateMany.mock.calls[0].arguments[0].data.winnerId, 'p2');
});
test('ranked: si vuelve antes, no se cierra', async (t) => {
  await run(t, 'MATCHMAKED', { returnAt: 10_000 });
  assert.equal(updateMany.mock.callCount(), 0);
});
test('unranked: no aplica', async (t) => {
  await run(t, 'UNRANKED');
  assert.equal(updateMany.mock.callCount(), 0);
});
test('bot ausente: no aplica', async (t) => {
  await run(t, 'MATCHMAKED', { bot: true });
  assert.equal(updateMany.mock.callCount(), 0);
});
