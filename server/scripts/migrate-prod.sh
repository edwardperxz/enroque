#!/bin/bash
# Script de migración automática para producción
# Ejecutar durante el deploy: npm run migrate:prod

set -e

echo "🔄 Iniciando migración de base de datos..."

# Verificar que DATABASE_URL está configurado
if [ -z "$DATABASE_URL" ]; then
  echo "❌ ERROR: DATABASE_URL no está configurada"
  exit 1
fi

# Verificar conectividad a PostgreSQL
echo "📡 Verificando conexión a PostgreSQL..."
npx prisma db execute --file ./scripts/healthcheck.sql 2>/dev/null || {
  echo "❌ ERROR: No se puede conectar a la base de datos"
  exit 1
}

# Ejecutar migraciones
echo "🚀 Ejecutando migraciones de Prisma..."
npx prisma migrate deploy

# Generar cliente de Prisma
echo "📦 Generando cliente de Prisma..."
npx prisma generate

# Seed de datos iniciales (logros por defecto)
echo "🌱 Ejecutando seed de datos..."
npx prisma db seed || echo "⚠️  Seed falló (puede ser intencional si ya existen datos)"

echo "✅ Migración completada exitosamente"
