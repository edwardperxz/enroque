# ENROQUE ♟️🃏

Ajedrez con un mazo de cartas. Cada turno robas una carta y ella decide cuántos movimientos haces, si cambias de bando, si pierdes el turno o si recuperas piezas. Juega en tiempo real contra amigos, contra rivales por emparejamiento ELO o contra la IA.

## Cómo se juega

- **Cartas numéricas (1–5):** tantos movimientos de ajedrez como indique el número.
- **Reverse:** los jugadores intercambian de bando. Sigues tú, pero mandas sobre el otro ejército (con su escudo y sus piezas comidas) y juegas 1 movimiento.
- **Skip:** pierdes tu turno sin mover.
- **+2:** recuperas tus 2 últimas piezas comidas y pierdes el turno. Eliges tú, una a una, en qué casilla libre de tus dos primeras filas reaparece cada pieza (los peones, solo en la segunda fila).
- **Wild:** se guarda como escudo del rey. Si te comen el rey, gastas el Wild para revivirlo y eliminar al atacante. Cada jugador empieza con uno guardado y solo hay 2 en el mazo.

El resto es ajedrez normal: el jaque importa (no puedes dejar a tu rey en jaque), y existen ahogado, enroque, captura al paso y coronación. **El jaque mate no termina la partida: decide la carta.** Como el rival no responde hasta que acabas el turno, en jaque no hace falta salir a la primera: vale cualquier jugada mientras aún puedas salir del jaque con las que te quedan (acercar una pieza y comerte al atacante, abrir hueco a tu rey…). Si ninguna combinación te salva, mueves libremente y tu rey queda a tiro. Solo se gana capturando el rey de un rival sin escudo. Si se agotan el mazo y el descarte, la partida termina en tablas.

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

## IA

La IA (`src/ai/engine/`) está hecha para ENROQUE, no para el ajedrez común:

- **El turno es una secuencia.** La carta da 1–5 jugadas seguidas sin respuesta del rival, así que la IA busca la mejor *secuencia* (búsqueda en haz): jaque + otra jugada = rey comido, atacar y retirarse en el mismo turno, etc.
- **La respuesta del rival es azar.** Calcula la esperanza sobre la carta que puede robar el rival (1–5 jugadas, Wild, Skip, +2 y Reverse, en el que el rival pasa a mandar sobre su ejército). En Difícil y Experto cuenta cartas con la composición que queda en el mazo (lo deducible del descarte público, nunca el orden).
- **Escudo y jaque.** Comer un rey con Wild no gana (lo rescata, el atacante desaparece y quien atacó repite turno), y el jaque mate tampoco. En jaque vale cualquier jugada que deje una salida al alcance de las jugadas del turno (se miran hasta 3), y si no hay ninguna el rey mueve libremente. Esa regla vive en `genLegal` y la usan tanto `TurnManager` como la IA, así que la IA sabe preparar la salida (acercar una pieza y comerse al atacante) y no regala piezas por un mate que ya no gana.
- **Reglas idénticas al juego.** `board.ts` replica `MoveValidator`/`TurnManager` (lo comprueba `ai-engine-parity.test.ts`) y la búsqueda corre en un Web Worker.

| Nivel | Cómo juega |
| --- | --- |
| Fácil | Jugada a jugada: ve sus capturas pero no los peligros, y a veces mueve al azar. |
| Medio | Piensa el turno entero y una respuesta corta del rival; algún desliz entre jugadas parecidas. |
| Difícil | Secuencias más anchas, respuesta del rival de hasta 3 jugadas, cuenta cartas y modela el Reverse. |
| Experto | Lo mismo a máxima anchura, con respuesta del rival de hasta 5 jugadas. |

Los pesos de evaluación (`src/ai/engine/weights.ts`) se entrenan por self-play con SPSA sobre partidas reales por parejas (mismo mazo, colores invertidos):

```bash
npx vite-node scripts/ai/train.ts -- <cadena> <iteraciones> <parejas> salida.json [inicio.json]
npx vite-node scripts/ai/combine.ts -- <parejas> hard cadena-*.json --write   # promedia, valida y escribe weights.ts
npx vite-node scripts/ai/arena.ts -- expert hard 50                          # enfrenta dos niveles
npx vite-node scripts/ai/timing.ts                                           # tiempo por turno de cada nivel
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
