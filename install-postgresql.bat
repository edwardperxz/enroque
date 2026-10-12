@echo off
echo ============================================
echo  ENROQUE - Instalacion de PostgreSQL
echo ============================================
echo.
echo 1. Descarga PostgreSQL desde:
echo    https://www.postgresql.org/download/windows/
echo    O usa EDB Installer:
echo    https://sbp.enterprisedb.com/
echo.
echo 2. Durante la instalacion:
echo    - Puerto: 5432
echo    - Password: postgres
echo.
echo 3. Abre pgAdmin o SQL Shell y ejecuta:
echo    CREATE DATABASE chessuno;
echo.
echo 4. Luego en esta terminal:
echo    cd server
echo    npx prisma migrate dev
echo    npm run dev
echo.
pause
