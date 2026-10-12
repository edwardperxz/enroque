# ENROQUE - Backend

Backend para el portal multi-usuario de ENROQUE, construido con Node.js, Express, TypeScript, Socket.IO y Prisma.

## 🚀 Tecnologías

- **Runtime**: Node.js + TypeScript
- **Framework**: Express.js
- **Base de datos**: PostgreSQL (desarrollo y producción)
- **ORM**: Prisma
- **WebSockets**: Socket.IO
- **Autenticación**: JWT + bcrypt
- **Caché**: Memory Cache LRU (consultas frecuentes)

## 📁 Estructura

```
server/
├── src/
│   ├── index.ts              # Entry point + Socket.IO
│   ├── routes/               # Rutas API
│   │   ├── auth.routes.ts    # Registro, login, logout
│   │   ├── user.routes.ts    # Perfiles, rankings
│   │   ├── game.routes.ts    # Partidas, movimientos
│   │   └── lobby.routes.ts   # Lobby, estadísticas
│   ├── services/
│   │   └── cache.service.ts  # Caché en memoria LRU
│   ├── middleware/           # Middleware Express
│   │   └── auth.middleware.ts # Autenticación JWT
│   └── prisma/
│       └── schema.prisma     # Esquema de base de datos
├── scripts/
│   ├── migrate-prod.sh       # Migración automática para producción
│   ├── backup.sh             # Backup y restore de PostgreSQL
│   └── healthcheck.sql       # Verificación de conexión
├── prisma/
│   └── schema.prisma
├── package.json
└── tsconfig.json
```

## 🛠️ Instalación

```bash
cd server
npm install
```

## 🗄️ Base de datos PostgreSQL

### Desarrollo con Docker

```bash
# Iniciar PostgreSQL local
docker-compose up -d postgres

# Esperar a que esté listo (healthcheck)
docker-compose ps

# Generar cliente de Prisma
npm run prisma:generate

# Ejecutar migraciones
npm run prisma:migrate
```

### Producción

```bash
# Ejecutar migraciones automáticas (deploy)
npm run prisma:migrate:deploy

# O usar el script completo
bash scripts/migrate-prod.sh
```

### Variables de entorno

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/chessuno?schema=public"
```

Ver `.env.example` para todas las variables.

### Herramientas

```bash
# Abrir Prisma Studio (explorar BD visualmente)
npm run prisma:studio

# Backup de la base de datos
npm run db:backup

# Restaurar desde el último backup
npm run db:restore

# Listar backups disponibles
npm run db:list-backups
```

## 🚀 Desarrollo

```bash
# Iniciar servidor en modo desarrollo
npm run dev
```

El servidor corre en `http://localhost:3000`

## 📡 API Endpoints

### Autenticación
- `POST /api/auth/register` - Registro de usuario
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout

### Usuarios
- `GET /api/users/me` - Perfil actual (requiere auth)
- `GET /api/users/:id` - Perfil público
- `PUT /api/users/me` - Actualizar perfil (requiere auth)
- `GET /api/users/rankings/top` - Top jugadores por ELO
- `GET /api/users/:id/games` - Historial de partidas

### Partidas
- `POST /api/games` - Crear partida (requiere auth)
- `POST /api/games/:id/join` - Unirse a partida (requiere auth)
- `GET /api/games/:id` - Estado de partida
- `POST /api/games/:id/move` - Registrar movimiento (requiere auth)
- `POST /api/games/:id/resign` - Rendirse (requiere auth)

### Lobby
- `GET /api/lobby/games` - Partidas disponibles
- `GET /api/lobby/stats` - Estadísticas generales

### Health Check
- `GET /api/health` - Estado del servidor + conexión BD
- `GET /api/health/detailed` - Estado detallado con estadísticas

## 🔌 WebSocket Events

### Cliente → Servidor
- `game:join` - Unirse a sala de partida
- `game:leave` - Salir de sala de partida
- `game:move` - Mover pieza
- `game:uno-card` - Jugar carta del juego
- `game:state` - Sincronizar estado
- `game:chat` - Mensaje de chat

### Servidor → Cliente
- `game:move` - Movimiento recibido
- `game:uno-card` - Carta del juego jugada
- `game:state` - Estado actualizado
- `game:chat` - Mensaje de chat recibido

## 🔐 Autenticación

El servidor usa JWT para autenticación. Incluye el token en el header `Authorization`:

```
Authorization: Bearer <token>
```

## 📊 Modelo de Base de Datos

### Modelos principales
- **User**: Usuarios autenticados (rating, estadísticas, logros)
- **GameRoom**: Salas de juego en tiempo real
- **MatchHistory**: Historial de partidas con cambios de rating
- **Move**: Movimientos individuales de cada partida
- **Friendship**: Sistema de amistades
- **Notification**: Notificaciones push
- **AchievementDef** / **UserAchievement**: Sistema de logros
- **Tournament** / **TournamentParticipant** / **TournamentMatch**: Torneos

### Índices
Todos los modelos tienen índices estratégicos en campos de búsqueda frecuente:
- `User`: rating, username, createdAt
- `GameRoom`: status, roomCode, player1/2UserId, winnerId
- `MatchHistory`: player1/2Id, winnerId, playedAt, result
- `Move`: roomId, userId, timestamp
- `Friendship`: requesterId, receiverId, status
- `Notification`: userId, read, createdAt, type

## 🚧 Próximos Pasos

- [ ] Implementar validación de movimientos en el servidor
- [ ] Integrar lógica del juego actual (core/, chess/, uno/, game/)
- [ ] Sistema de matchmaking automático
- [ ] Redis para caché distribuido (escala horizontal)
- [ ] Rate limiting en API
- [ ] Logs estructurados

## 📝 Licencia

MIT
