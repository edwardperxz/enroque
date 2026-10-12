import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Eliminando todos los usuarios de la base de datos...');

  try {
    // Delete in correct order to handle foreign key constraints
    await prisma.session.deleteMany();
    console.log('✓ Sesiones eliminadas');

    await prisma.move.deleteMany();
    console.log('✓ Movimientos eliminados');

    await prisma.gameRoom.deleteMany();
    console.log('✓ Salas de juego eliminadas');

    await prisma.friendship.deleteMany();
    console.log('✓ Amistades eliminadas');

    await prisma.userAchievement.deleteMany();
    console.log('✓ Logros de usuario eliminados');

    await prisma.notification.deleteMany();
    console.log('✓ Notificaciones eliminadas');

    await prisma.tournamentParticipant.deleteMany();
    console.log('✓ Participantes de torneos eliminados');

    await prisma.tournament.deleteMany();
    console.log('✓ Torneos eliminados');

    // Finally delete all users
    const result = await prisma.user.deleteMany();
    console.log(`✓ ${result.count} usuarios eliminados`);

    console.log('\n✅ Base de datos limpiada exitosamente');
  } catch (error) {
    console.error('❌ Error al limpiar la base de datos:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
