-- Partidas unranked (sin ELO) y rivales automáticos del emparejamiento
ALTER TABLE "users" ADD COLUMN "unrankedPlayed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "isBot" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "users_isBot_idx" ON "users"("isBot");

-- Quien ya jugó partidas online antes de las unranked no tiene que volver a desbloquear las ranked.
UPDATE "users" SET "unrankedPlayed" = 5 WHERE "gamesPlayed" >= 5;
