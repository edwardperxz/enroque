// Prueba de humo de la sincronización: comprueba que el servidor cambia el
// turno cuando una carta lo termina (Skip/+2) y que acepta game:update.
//   node scripts/smoke-socket.mjs   (con el backend levantado en :3000)
import { io } from 'socket.io-client';

const API = 'http://localhost:3000/api';
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(ok ? `  ok   ${name}` : `  FALLA ${name} ${detail}`);
  if (!ok) failures++;
};

const post = async (path, body) => {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
};

const created = await post('/rooms/create', { playerName: 'Blancas' });
const joined = await post('/rooms/join', { roomCode: created.roomCode, playerName: 'Negras' });
const gameId = created.roomId;

const socket = io('http://localhost:3000', { transports: ['websocket'] });
await new Promise(resolve => socket.on('connect', resolve));
socket.emit('game:join', gameId);

const emit = (event, payload) => new Promise((resolve) => {
  socket.emit(event, payload, resolve);
  setTimeout(() => resolve({ success: false, error: 'timeout' }), 4000);
});

const getRoom = async () => (await fetch(`${API}/rooms/${created.roomCode}`)).json();

console.log('\nSincronización de turno');
{
  const before = await getRoom();
  check('la partida empieza con las blancas', before.currentTurn === 'WHITE', `(${before.currentTurn})`);

  // Carta Skip: 0 movimientos y el turno pasa al rival.
  const res = await emit('game:play-card', {
    gameId,
    playerColor: 'white',
    card: {
      card: { id: 'red-skip', color: 'red', type: 'skip' },
      newCardState: JSON.stringify({ currentCard: null }),
      movesRemaining: 0,
      currentTurn: 'BLACK'
    }
  });
  check('el servidor acepta la carta', res.success === true, JSON.stringify(res));

  const after = await getRoom();
  check('el Skip pasa el turno al rival', after.currentTurn === 'BLACK', `(${after.currentTurn})`);
}

console.log('\nEvento game:update');
{
  const res = await emit('game:update', {
    gameId,
    playerColor: 'black',
    update: { movesRemaining: 0, currentTurn: 'WHITE' }
  });
  check('game:update está registrado y responde', res.success === true, JSON.stringify(res));

  const after = await getRoom();
  check('game:update cambia el turno', after.currentTurn === 'WHITE', `(${after.currentTurn})`);

  const denied = await emit('game:update', {
    gameId,
    playerColor: 'black',
    update: { currentTurn: 'BLACK' }
  });
  check('game:update rechaza a quien no le toca', denied.success === false, JSON.stringify(denied));
}

socket.close();
console.log(failures === 0 ? '\nTodo correcto.\n' : `\n${failures} comprobaciones fallidas.\n`);
process.exit(failures === 0 ? 0 : 1);
