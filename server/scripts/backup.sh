#!/bin/bash
# Script de backup y restore para PostgreSQL
# Uso:
#   ./scripts/backup.sh backup    -> Crea un backup
#   ./scripts/backup.sh restore   -> Restaura desde el último backup

set -e

BACKUP_DIR="./backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/chessuno_backup_$TIMESTAMP.sql"

# Crear directorio de backups si no existe
mkdir -p "$BACKUP_DIR"

case "$1" in
  backup)
    echo "📦 Creando backup de la base de datos..."
    pg_dump "$DATABASE_URL" -f "$BACKUP_FILE" --no-owner --no-privileges
    echo "✅ Backup creado: $BACKUP_FILE"

    # Comprimir
    gzip "$BACKUP_FILE"
    echo "📦 Backup comprimido: ${BACKUP_FILE}.gz"

    # Limpiar backups antiguos (mantener últimos 7)
    ls -t "$BACKUP_DIR"/*.sql.gz 2>/dev/null | tail -n +8 | xargs -r rm
    echo "🧹 Backups antiguos limpiados"
    ;;

  restore)
    # Obtener el backup más reciente
    LATEST_BACKUP=$(ls -t "$BACKUP_DIR"/*.sql.gz 2>/dev/null | head -1)

    if [ -z "$LATEST_BACKUP" ]; then
      echo "❌ No se encontraron backups en $BACKUP_DIR"
      exit 1
    fi

    echo "⚠️  Restaurando desde: $LATEST_BACKUP"
    echo "⚠️  Esto SOBRESCRIBIRÁ los datos actuales."
    read -p "¿Continuar? (y/N): " confirm

    if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
      echo "Cancelado."
      exit 0
    fi

    # Descomprimir y restaurar
    gunzip -c "$LATEST_BACKUP" | psql "$DATABASE_URL"
    echo "✅ Restauración completada desde: $LATEST_BACKUP"
    ;;

  list)
    echo "📋 Backups disponibles:"
    ls -lh "$BACKUP_DIR"/*.sql.gz 2>/dev/null || echo "No hay backups."
    ;;

  *)
    echo "Uso: $0 {backup|restore|list}"
    exit 1
    ;;
esac
