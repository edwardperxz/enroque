/**
 * Partidas contra la IA: viven solo en este navegador.
 *
 * No se envían al servidor ni se guardan en la base de datos. El análisis se
 * calcula al momento a partir de la partida guardada en localStorage, y al
 * empezar otra partida contra la IA la anterior se borra (análisis temporal).
 */

export const AI_GAME_KEY_PREFIX = 'enroque-ai-game-';
const AI_STATS_KEY = 'ai-stats';

export const isAIGameId = (id?: string | null): boolean => !!id && id.startsWith('ai-');

export const aiGameKey = (id: string) => `${AI_GAME_KEY_PREFIX}${id}`;

/** Borra las partidas contra la IA guardadas, salvo la indicada. */
export const pruneAIGames = (keepId?: string): void => {
  try {
    const remove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(AI_GAME_KEY_PREFIX) && (!keepId || key !== aiGameKey(keepId))) remove.push(key);
    }
    remove.forEach((key) => localStorage.removeItem(key));
  } catch {
    /* almacenamiento no disponible: nada que limpiar */
  }
};

export interface AIStats {
  wins: number;
  losses: number;
  draws: number;
  totalGames: number;
  /** Partidas ya contadas (para no sumar dos veces al recargar). */
  counted?: string[];
}

export const readAIStats = (): AIStats => {
  try {
    const saved = JSON.parse(localStorage.getItem(AI_STATS_KEY) || 'null');
    if (saved && typeof saved.totalGames === 'number') return saved;
  } catch {
    /* sin datos */
  }
  return { wins: 0, losses: 0, draws: 0, totalGames: 0 };
};

/** Suma el resultado de una partida contra la IA al récord local (una sola vez por partida). */
export const recordAIResult = (id: string, outcome: 'win' | 'loss' | 'draw'): void => {
  try {
    const stats = readAIStats();
    const counted = stats.counted ?? [];
    if (counted.includes(id)) return;
    if (outcome === 'win') stats.wins += 1;
    else if (outcome === 'loss') stats.losses += 1;
    else stats.draws += 1;
    stats.totalGames += 1;
    stats.counted = [...counted, id].slice(-30);
    localStorage.setItem(AI_STATS_KEY, JSON.stringify(stats));
  } catch {
    /* sin almacenamiento: el récord no se actualiza */
  }
};

const other = (c: string) => (c === 'white' ? 'black' : 'white');

/**
 * Análisis de una partida contra la IA, con la misma forma que devuelve el
 * servidor para las partidas online. Devuelve null si ya no está en el dispositivo.
 */
export const buildAIAnalysis = (id: string, names: { me: string; ai: (difficulty: string) => string }) => {
  let data: any;
  try {
    data = JSON.parse(localStorage.getItem(aiGameKey(id)) || 'null');
  } catch {
    data = null;
  }
  if (!data) return null;

  const seat: 'white' | 'black' = data.playerColor === 'black' ? 'black' : 'white';
  const aiName = names.ai(data.difficulty || 'medium');
  const players = seat === 'white'
    ? { white: names.me, black: aiName }
    : { white: aiName, black: names.me };

  const history: any[] = Array.isArray(data.moveHistory) ? data.moveHistory : [];
  const moves = history.map((r, i) => {
    const kind = r.kind && r.kind !== 'move' ? r.kind : null;
    return {
      id: `${id}-${i}`,
      moveNumber: i + 1,
      playerColor: String(r.player || 'white').toUpperCase(),
      pieceType: r.piece || null,
      from: r.from || null,
      to: r.to || '',
      captured: r.captured || null,
      quality: String(r.quality || 'regular').toUpperCase(),
      cardPlayed: kind ? { kind, card: r.card ?? null, restored: r.restored ?? [], army: r.army ?? null } : null,
      timestamp: '',
    };
  });

  const counts: Record<string, number> = { BOOK: 0, GOOD: 0, REGULAR: 0, MISTAKE: 0 };
  for (const m of moves) counts[m.quality in counts ? m.quality : 'REGULAR'] += 1;
  const total = moves.length;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  // El ganador se guarda como ejército; tras un Reverse el jugador maneja el contrario.
  const finished = data.phase === 'finished' || data.phase === 'draw';
  const myArmyAtEnd = data.colorSwapped ? other(seat) : seat;
  const iWon = data.phase === 'finished' && data.winner === myArmyAtEnd;
  const result: 'white' | 'black' | 'draw' =
    data.phase === 'finished' && data.winner ? (iWon ? seat : other(seat) as 'white' | 'black') : 'draw';
  const winnerName = result === 'draw' ? null : iWon ? names.me : aiName;

  const started = Number(id.slice(3));
  const ended = Number(data.savedAt) || Date.now();
  const duration = Number.isFinite(started) && started > 0 ? Math.max(0, Math.round((ended - started) / 1000)) : 0;

  return {
    gameId: id,
    local: true as const,
    you: seat,
    players,
    result,
    winnerName,
    finished,
    duration,
    totalMoves: total,
    qualityBreakdown: {
      book: counts.BOOK,
      good: counts.GOOD,
      regular: counts.REGULAR,
      mistake: counts.MISTAKE,
      bookPercent: pct(counts.BOOK),
      goodPercent: pct(counts.GOOD),
      regularPercent: pct(counts.REGULAR),
      mistakePercent: pct(counts.MISTAKE),
    },
    keyMoments: {
      captures: moves.filter((m) => m.captured).map((m) => ({
        moveNumber: m.moveNumber, piece: m.pieceType, from: m.from, to: m.to, captured: m.captured, playerColor: m.playerColor,
      })),
      checks: [],
    },
    moves,
    ratingChange: null,
  };
};
