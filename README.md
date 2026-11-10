# ENROQUE ♟️🃏

Ajedrez con un mazo de cartas. Cada turno robas una carta y ella decide cuántos movimientos haces, si cambias de bando, si pierdes el turno o si recuperas piezas. Juega en tiempo real contra amigos, contra rivales por emparejamiento ELO o contra la IA.

## Cómo se juega

- **Cartas numéricas (1–5):** tantos movimientos de ajedrez como indique el número.
- **Reverse:** los jugadores intercambian de bando. Sigues tú, pero mandas sobre el otro ejército (con su escudo y sus piezas comidas) y juegas 1 movimiento.
- **Skip:** pierdes tu turno sin mover.
- **+2:** recuperas tus 2 últimas piezas comidas y pierdes el turno.
- **Wild:** se guarda como escudo del rey. Si te comen el rey, gastas el Wild para revivirlo y eliminar al atacante. Cada jugador empieza con uno guardado y solo hay 2 en el mazo.

El resto es ajedrez normal: el jaque importa (no puedes dejar a tu rey en jaque), y existen jaque mate, ahogado, enroque, captura al paso y coronación. Se gana por jaque mate o capturando el rey de un rival sin escudo. Si se agotan el mazo y el descarte, la partida termina en tablas.

## Funcionalidades

- Cuentas con sesión persistente (access token + refresh token en cookie httpOnly).
- Partidas privadas por código, emparejamiento por rating y modo espectador.
- IA con 4 niveles (fácil, medio, difícil, experto).
- Rankings ELO, historial, análisis post-partida, logros, amigos, notificaciones y torneos.
- Chat en partida, efectos de sonido, interfaz en español e inglés y diseño responsive.

## Stack

| Capa | Tecnologías |
| --- | --- |
| Frontend | React 18, TypeScript, Vite 5, React Router 7, i18next, Socket.IO client, Phosphor Icons |
| Backend | Node.js (≥ 20.6), Express 4, Socket.IO 4, Prisma 5, PostgreSQL, Zod, JWT, bcrypt, Helmet |
| Tests | Vitest (motor de juego e IA) y scripts de humo (`scripts/smoke-*.{ts,mjs}`) |

## Puesta en marcha local

Requisitos: Node.js 20.6 o superior y PostgreSQL 16 (o Docker).

```bash
# 1. Base de datos (opcional si ya tienes PostgreSQL)
docker compose up -d postgres

# 2. Backend
cd server
cp .env.example .env          # ajusta DATABASE_URL y genera JWT_SECRET (openssl rand -hex 32)
npm install
npx prisma migrate deploy
npm run dev                    # http://localhost:3000

# 3. Frontend (en otra terminal, desde la raíz)
cp .env.example .env
npm install
npm run dev                    # http://localhost:5173 (proxy de /api y /socket.io al backend)
```

## Scripts y verificación

```bash
# Frontend (raíz)
npm run build        # typecheck + build de producción
npm run lint
npx vitest run       # tests del motor y de la IA

# Backend (server/)
npm run build
npm run lint

# Pruebas de humo (con el backend levantado y la BD migrada)
npx tsx scripts/smoke-rules.ts     # reglas del motor
node scripts/smoke-api.mjs         # API REST autenticada
node scripts/smoke-socket.mjs      # sincronización por WebSocket
```

## Despliegue

`railway.json` construye el frontend, copia `dist/` al servidor y arranca con `prisma migrate deploy && npm start`. En producción Express sirve la SPA y la API en el mismo origen; el healthcheck es `GET /api/health`.

Variables necesarias en producción: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (fuerte y distinto al de desarrollo), `CLIENT_URL` y, si hay varios orígenes, `CORS_ALLOWED_ORIGINS`.

## Estructura

```
src/            Frontend: core/ (tablero, piezas, estado), chess/ (validación), cards/ (mazo),
                game/ (turnos, Reverse, capturas), ai/, ui/ (páginas, layouts, componentes),
                services/ (API, sockets, sonido), i18n/ (es, en), index.css
server/         Backend: src/ (Express + Socket.IO), prisma/ (esquema y migraciones)
brand/          Identidad visual: tokens.css (fuente de verdad de la paleta), logos y brandbook
scripts/        Pruebas de humo y utilidades de entrenamiento de la IA
```

La paleta, tipografías (Lilita One + Nunito), radios y sombras están definidos en `brand/tokens.css`; `src/index.css` solo consume esos tokens.

## Licencia

MIT — ver [LICENSE](LICENSE).
