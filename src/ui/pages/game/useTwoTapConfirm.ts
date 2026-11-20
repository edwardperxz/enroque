import { useCallback, useEffect, useRef, useState } from 'react';

/** Confirmación en dos toques: el primero arma 3 s, el segundo ejecuta. */
export function useTwoTapConfirm(onConfirm: () => void, ms = 3000) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const tap = useCallback(() => {
    if (armed) {
      window.clearTimeout(timer.current);
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
    timer.current = window.setTimeout(() => setArmed(false), ms);
  }, [armed, onConfirm, ms]);
  return { armed, tap };
}
