// Quita de _prisma_migrations el registro FALLIDO de una migración (no toca las aplicadas),
// para que `prisma migrate deploy` pueda volver a ejecutarla ya corregida.
// Uso: node scripts/clear-failed-migration.mjs <nombre_migracion>
import { PrismaClient } from '@prisma/client';

const name = process.argv[2];
const prisma = new PrismaClient();
try {
  const n = await prisma.$executeRaw`
    DELETE FROM "_prisma_migrations"
    WHERE migration_name = ${name} AND finished_at IS NULL AND rolled_back_at IS NULL`;
  console.error(`[start] registros fallidos eliminados de ${name}: ${n}`);
} catch (e) {
  console.error('[start] no se pudo limpiar la migración fallida:', e?.message ?? e);
} finally {
  await prisma.$disconnect();
}
