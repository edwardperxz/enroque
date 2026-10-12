-- Script de migración manual para el sistema de salas con códigos
-- Ejecutar este script en la base de datos SQLite

-- Eliminar tablas antiguas
DROP TABLE IF EXISTS "moves";
DROP TABLE IF EXISTS "games";
DROP TABLE IF EXISTS "users";

-- Crear tabla de salas de juego
CREATE TABLE "game_rooms" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roomCode" TEXT NOT NULL UNIQUE,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "player1Id" TEXT NOT NULL,
    "player2Id" TEXT,
    "player1Name" TEXT NOT NULL DEFAULT 'Jugador 1',
    "player2Name" TEXT,
    "currentTurn" TEXT NOT NULL DEFAULT 'WHITE',
    "boardState" TEXT NOT NULL,
    "cardState" TEXT NOT NULL,
    "movesRemaining" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "winnerId" TEXT
);

-- Crear tabla de movimientos
CREATE TABLE "moves" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "roomId" TEXT NOT NULL,
    "moveNumber" INTEGER NOT NULL,
    "playerColor" TEXT NOT NULL,
    "pieceType" TEXT,
    "from" TEXT,
    "to" TEXT NOT NULL,
    "captured" TEXT,
    "cardPlayed" TEXT,
    "quality" TEXT NOT NULL DEFAULT 'REGULAR',
    "timestamp" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "moves_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "game_rooms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Crear índices para mejor performance
CREATE INDEX "game_rooms_roomCode_idx" ON "game_rooms"("roomCode");
CREATE INDEX "game_rooms_status_idx" ON "game_rooms"("status");
CREATE INDEX "moves_roomId_idx" ON "moves"("roomId");

-- Insertar registro de migración
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "checksum" TEXT NOT NULL,
    "finished_at" DATETIME,
    "migration_name" TEXT NOT NULL,
    "logs" TEXT,
    "rolled_back_at" DATETIME,
    "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "applied_steps_count" INTEGER NOT NULL DEFAULT 0
);

INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name", "started_at", "finished_at", "applied_steps_count")
VALUES (
    'manual_migration_rooms_system',
    'manual_checksum',
    'rooms_system',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    1
);
