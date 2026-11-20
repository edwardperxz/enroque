import { useEffect, useState } from 'react';
import { getMatchmakingStatus } from '../../../services/matchmakingService';

export interface RankedLock {
  /** true mientras no se sepa o mientras falten partidas normales. */
  locked: boolean;
  played: number;
  required: number;
}

const DEFAULT_REQUIRED = 5;
let cache: RankedLock | null = null;

/** Estado de desbloqueo de Competitivo (ranked), consultado al servidor. */
export const useRankedLock = (): RankedLock => {
  const [lock, setLock] = useState<RankedLock>(cache ?? { locked: true, played: 0, required: DEFAULT_REQUIRED });
  useEffect(() => {
    let alive = true;
    getMatchmakingStatus()
      .then((st) => {
        const required = st.unrankedRequired ?? DEFAULT_REQUIRED;
        const played = Math.min(st.unrankedPlayed ?? 0, required);
        cache = { locked: played < required, played, required };
        if (alive) setLock(cache);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return lock;
};
