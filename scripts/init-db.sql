-- Script de inicialización de PostgreSQL para ENROQUE
-- Ejecutado automáticamente por docker-compose al crear el contenedor

-- Crear extensión UUID (necesaria para @default(uuid()) en Prisma)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Crear esquema public si no existe
CREATE SCHEMA IF NOT EXISTS public;

-- Otorgar permisos
GRANT ALL PRIVILEGES ON SCHEMA public TO postgres;
