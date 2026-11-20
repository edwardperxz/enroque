import { mock } from 'node:test';

/** Mocks compartidos: prisma + getIO (módulo index) y el driver del bot. */
export function setupMocks(prisma: any, io: any) {
  mock.module('../src/index.ts', { namedExports: { prisma, getIO: () => io } });
  mock.module('../src/bot/driver.ts', { namedExports: { onRoomChanged: () => {} } });
}
