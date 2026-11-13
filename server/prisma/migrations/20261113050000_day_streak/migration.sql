-- Racha de días con al menos una partida online
ALTER TABLE "users" ADD COLUMN "dayStreak" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "bestDayStreak" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lastPlayedDay" TEXT;

-- Rellena las rachas con el historial ya jugado (hora de Panamá, igual que STREAK_TZ por defecto).
-- Huecos e islas: días consecutivos comparten (día - nº de fila).
WITH plays AS (
  SELECT "player1Id" AS user_id, "playedAt" FROM "match_history" WHERE "player2Id" IS NOT NULL
  UNION ALL
  SELECT "player2Id" AS user_id, "playedAt" FROM "match_history" WHERE "player2Id" IS NOT NULL
),
days AS (
  SELECT DISTINCT user_id, (("playedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Panama')::date AS d FROM plays
),
grp AS (
  SELECT user_id, d, d - (ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY d))::int AS g FROM days
),
runs AS (
  SELECT user_id, COUNT(*)::int AS len, MAX(d) AS last_d FROM grp GROUP BY user_id, g
),
agg AS (
  SELECT user_id,
         MAX(len) AS best,
         (ARRAY_AGG(len ORDER BY last_d DESC))[1] AS cur,
         MAX(last_d) AS last_d
  FROM runs GROUP BY user_id
)
UPDATE "users" u
SET "dayStreak" = agg.cur,
    "bestDayStreak" = agg.best,
    "lastPlayedDay" = to_char(agg.last_d, 'YYYY-MM-DD')
FROM agg
WHERE u."id" = agg.user_id;
