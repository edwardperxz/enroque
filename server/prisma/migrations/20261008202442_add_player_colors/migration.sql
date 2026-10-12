-- AlterTable
ALTER TABLE "game_rooms" ADD COLUMN     "player1Color" TEXT NOT NULL DEFAULT 'WHITE',
ADD COLUMN     "player2Color" TEXT NOT NULL DEFAULT 'BLACK';
