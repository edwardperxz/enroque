# ENROQUE 🎮♟️

Un portal web multi-usuario que combina ajedrez con un sistema de cartas numéricas y mecánicas únicas y emocionantes. Juega contra amigos o rivales de todo el mundo en tiempo real.

## 🚀 Características

### Portal Multi-Usuario
- ✅ **Sistema de autenticación** completo (registro/login)
- ✅ **Perfiles de usuario** con estadísticas (ELO, victorias, derrotas)
- ✅ **Lobby de partidas** para crear y unirse a juegos
- ✅ **Multiplayer en tiempo real** con WebSockets
- ✅ **Rankings globales** con sistema ELO
- ✅ **Historial de partidas** para analizar tu progreso

### Mecánicas del Juego

1. **Cartas numéricas (1-8)**: El número indica cuántos movimientos de ajedrez puedes hacer en ese turno
2. **Reverse**: Voltea el tablero completo y cambias de color (tus piezas ahora son las del oponente y viceversa)
3. **Skip/Bloqueo**: El oponente pierde su siguiente turno
4. **Wild**: Se guarda como comodín especial para rescate de rey o restauración de piezas

### Flujo de Turno

1. Robar una carta al inicio del turno
2. Ejecutar efecto de la carta (movimientos, voltear tablero, bloquear oponente, etc.)
3. Mover piezas de ajedrez (si tienes movimientos disponibles)
4. Pasar turno al oponente

### Reglas de Ajedrez

- Tablero estándar con piezas estándar
- Todas las piezas mantienen sus movimientos normales
- El rey puede moverse a través de jaque (excepción especial)
- Capturar el rey = victoria

## 🛠️ Instalación

### Requisitos Previos
- Node.js 18+
- npm o yarn

### Instalación del Frontend

```bash
# Instalar dependencias del frontend
npm install

# Iniciar servidor de desarrollo
npm run dev
```

El frontend correrá en `http://localhost:5173`

### Instalación del Backend

```bash
# Ir al directorio del servidor
cd server

# Instalar dependencias
npm install

# Generar cliente de Prisma
npx prisma generate

# Ejecutar migraciones de base de datos
npx prisma migrate dev

# Iniciar servidor de desarrollo
npm run dev
```

El backend correrá en `http://localhost:3000`

### Variables de Entorno

**Frontend** (`.env`):
```env
VITE_API_URL=http://localhost:3000/api
```

**Backend** (`server/.env`):
```env
PORT=3000
CLIENT_URL=http://localhost:5173
DATABASE_URL="file:./dev.db"
JWT_SECRET="your-secret-key-change-in-production"
```

## 📁 Estructura del Proyecto

```
enroque/
├── src/                          # Frontend (React)
│   ├── core/                     # Lógica del juego (agnóstica de UI)
│   │   ├── board.ts              # Tablero de ajedrez
│   │   ├── piece.ts              # Piezas y tipos
│   │   ├── position.ts           # Coordenadas
│   │   └── game-state.ts         # Estado global
│   ├── chess/                    # Validación de ajedrez
│   │   └── move-validator.ts
│   ├── cards/                    # Sistema de cartas
│   │   ├── card.ts               # Tipos de cartas
│   │   ├── deck.ts               # Gestión del mazo
│   │   └── hand.ts               # Mano del jugador
│   ├── game/                     # Gestión de turnos y reglas
│   │   ├── turn-manager.ts
│   │   ├── board-flipper.ts
│   │   └── capture-tracker.ts
│   ├── ui/                       # Componentes React
│   │   ├── components/           # Componentes del juego
│   │   │   ├── Board.tsx
│   │   │   ├── CurrentCard.tsx
│   │   │   ├── GameInfo.tsx
│   │   │   └── SavedWild.tsx
│   │   └── pages/                # Páginas del portal
│   │       ├── HomePage.tsx
│   │       ├── LoginPage.tsx
│   │       ├── RegisterPage.tsx
│   │       └── LobbyPage.tsx
│   ├── store/                    # Estado global (Zustand)
│   │   └── authStore.ts
│   ├── services/                 # Servicios API
│   │   ├── api.ts
│   │   └── authService.ts
│   ├── types/                    # Tipos TypeScript
│   │   ├── user.ts
│   │   └── game.ts
│   ├── router.tsx                # Configuración de rutas
│   ├── main.tsx
│   └── index.css                 # Estilos con paleta de colores
│
├── server/                       # Backend (Node.js + Express)
│   ├── src/
│   │   ├── index.ts              # Entry point + Socket.IO
│   │   ├── routes/               # Rutas API
│   │   │   ├── auth.routes.ts
│   │   │   ├── user.routes.ts
│   │   │   ├── game.routes.ts
│   │   │   └── lobby.routes.ts
│   │   ├── middleware/           # Middleware Express
│   │   │   └── auth.middleware.ts
│   │   └── prisma/
│   │       └── schema.prisma     # Esquema de base de datos
│   ├── prisma/
│   │   └── schema.prisma
│   ├── .env
│   └── package.json
│
├── .env                          # Variables de entorno del frontend
├── package.json
└── README.md
```

## 🎨 Paleta de Colores

El proyecto usa una paleta de colores profesional y memorable:

- **Primario**: #2C3E50 (azul petróleo)
- **Secundario**: #3498DB (azul brillante)
- **Acento**: #F39C12 (mostaza/dorado)
- **Fondo**: #FFFFFF (blanco)
- **Texto**: #2C3E50 (azul oscuro)
- **Éxito**: #27AE60 (verde)
- **Error**: #E74C3C (rojo)
- **Advertencia**: #D35400 (naranja)

## 🔌 API Endpoints

### Autenticación
- `POST /api/auth/register` - Registro de usuario
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout

### Usuarios
- `GET /api/users/me` - Perfil actual
- `GET /api/users/:id` - Perfil público
- `PUT /api/users/me` - Actualizar perfil
- `GET /api/users/rankings/top` - Top jugadores por ELO

### Partidas
- `POST /api/games` - Crear partida
- `POST /api/games/:id/join` - Unirse a partida
- `GET /api/games/:id` - Estado de partida
- `POST /api/games/:id/move` - Registrar movimiento
- `POST /api/games/:id/resign` - Rendirse

### Lobby
- `GET /api/lobby/games` - Partidas disponibles
- `GET /api/lobby/stats` - Estadísticas generales

## 📡 WebSocket Events

- `game:join` - Unirse a sala de partida
- `game:leave` - Salir de sala de partida
- `game:move` - Mover pieza
- `game:play-card` - Jugar carta del juego
- `game:state` - Sincronizar estado
- `game:chat` - Mensaje de chat

## 🧪 Desarrollo

```bash
# Frontend
npm run dev              # http://localhost:5173

# Backend
cd server && npm run dev # http://localhost:3000

# Base de datos (Prisma Studio)
cd server && npx prisma studio  # http://localhost:5555
```

## 📦 Tecnologías

### Frontend
- **React** 18.2.0
- **TypeScript** 5.3.3
- **Vite** 5.0.12
- **React Router** v6
- **Zustand** (estado global)
- **Axios** (HTTP client)
- **Socket.IO Client**

### Backend
- **Node.js** + **Express**
- **TypeScript**
- **Socket.IO** (WebSockets)
- **Prisma ORM**
- **SQLite** (desarrollo) / PostgreSQL (producción)
- **JWT** + **bcrypt** (autenticación)

## ✅ Características Implementadas

### Portal
- ✅ Sistema de autenticación completo
- ✅ Perfiles de usuario
- ✅ Lobby de partidas
- ✅ Rankings globales
- ✅ Base de datos con Prisma

### Juego
- ✅ Núcleo del juego con lógica pura
- ✅ Sistema de cartas modificado
- ✅ Validación de movimientos de ajedrez
- ✅ Gestión de turnos con múltiples movimientos
- ✅ Volteo de tablero con Reverse
- ✅ Bloqueo de turnos con Skip
- ✅ Wild guardado para rescate
- ✅ Interfaz web interactiva
- ✅ Diseño responsive
- ✅ Animaciones de cartas
- ✅ Paleta de colores profesional

## 🚧 Próximas Características

- [ ] Integración completa del juego con multiplayer en tiempo real
- [ ] Sistema de matchmaking automático
- [ ] Chat en partida
- [ ] Animaciones mejoradas con Framer Motion
- [ ] Sonidos y efectos
- [ ] Análisis post-partida
- [ ] Torneos
- [ ] Logros / Achievements
- [ ] Modo espectador
- [ ] Internacionalización (i18n)
- [ ] IA para modo un jugador
- [ ] PWA / Offline

## 📝 Licencia

MIT

## 👥 Contribuciones

Las contribuciones son bienvenidas. Por favor, abre un issue o pull request.
