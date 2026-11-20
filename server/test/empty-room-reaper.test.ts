import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setupMocks } from './helpers.ts';

const updateMany = mock.fn(async (_a: any) => ({ count: 1 }));
setupMocks({ gameRoom: { updateMany } }, {});
const { startEmptyRoomReaper, EMPTY_ROOM_TIMEOUT_MS } = await import('../src/utils/empty-room-reaper.ts');

function fakeIo() {
  const adapter: any = new EventEmitter();
  adapter.rooms = new Map<string, Set<string>>();
  return { io: { of: () => ({ adapter }) } as any, adapter };
}

test('sala vacía 20s se cierra como ABANDONED', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  updateMany.mock.resetCalls();
  const { io, adapter } = fakeIo();
  startEmptyRoomReaper(io);
  adapter.emit('delete-room', 'game:g1');
  t.mock.timers.tick(EMPTY_ROOM_TIMEOUT_MS - 1);
  assert.equal(updateMany.mock.callCount(), 0);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(updateMany.mock.callCount(), 1);
  const arg = updateMany.mock.calls[0].arguments[0];
  assert.equal(arg.where.id, 'g1');
  assert.equal(arg.data.status, 'ABANDONED');
});

test('si alguien vuelve antes, no se cierra', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  updateMany.mock.resetCalls();
  const { io, adapter } = fakeIo();
  startEmptyRoomReaper(io);
  adapter.emit('delete-room', 'game:g2');
  t.mock.timers.tick(10_000);
  adapter.rooms.set('game:g2', new Set(['s1']));
  adapter.emit('join-room', 'game:g2');
  t.mock.timers.tick(EMPTY_ROOM_TIMEOUT_MS * 2);
  await Promise.resolve();
  assert.equal(updateMany.mock.callCount(), 0);
});
