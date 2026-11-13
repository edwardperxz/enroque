-- Nombres de usuario y emails sin distinguir mayúsculas: "carlos" y "Carlos" son el mismo.
-- citext es una extensión estándar de PostgreSQL (de confianza desde PG 13).
CREATE EXTENSION IF NOT EXISTS citext;

-- Emails guardados en minúsculas y sin espacios
UPDATE "users" SET "email" = lower(trim("email"));

-- Los índices únicos existentes (users_username_key, users_email_key) pasan a ser
-- insensibles a mayúsculas al cambiar el tipo de la columna.
ALTER TABLE "users" ALTER COLUMN "username" SET DATA TYPE CITEXT,
ALTER COLUMN "email" SET DATA TYPE CITEXT;
