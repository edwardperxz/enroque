-- Orden secreto del mazo de cada partida online (no se envía a los navegadores)
CREATE TABLE "game_deck_secrets" (
    "roomId" TEXT NOT NULL,
    "cards" TEXT NOT NULL,
    "pending" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "game_deck_secrets_pkey" PRIMARY KEY ("roomId")
);

ALTER TABLE "game_deck_secrets" ADD CONSTRAINT "game_deck_secrets_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "game_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
