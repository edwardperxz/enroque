import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { setupMocks } from './helpers.ts';

const updateMany = mock.fn(async (_a: any) => ({ count: 0 }));
const findUnique = mock.fn(async (_a: any) => null);
const prisma = { gameRoom: { updateMany, findUnique }, user: { findUnique }, matchHistory: { findUnique } };
const emit = mock.fn();
setupMocks(prisma, { to: () => ({ emit }) });
const { endGame } = await import('../src/utils/game-finalizer.ts');

test('endGame con count 0 no finaliza (sin doble rating)', async () => {
  const r = await endGame('g1', 'u1', 'test');
  assert.equal(r, false);
  assert.equal(findUnique.mock.callCount(), 0); // finalizeGame lee la sala con findUnique
  assert.equal(emit.mock.callCount(), 0);
});

test('endGame con count 1 sí finaliza', async () => {
  updateMany.mock.mockImplementationOnce(async () => ({ count: 1 }));
  const r = await endGame('g1', 'u1', 'test');
  assert.equal(r, true);
  assert.ok(findUnique.mock.callCount() >= 1);
});
