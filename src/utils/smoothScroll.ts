/** Curva suave: acelera al inicio y frena al llegar. */
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

let cancelCurrent: (() => void) | null = null;

/**
 * Desplaza la ventana hasta `targetY` con una animación propia (requestAnimationFrame).
 * No depende de `behavior: 'smooth'`, que el navegador desactiva si el sistema pide
 * reducir el movimiento. La duración depende de la distancia (entre 450 y 1100 ms)
 * y la animación se cancela si el usuario usa la rueda, toca la pantalla o pulsa una tecla.
 */
export const smoothScrollTo = (targetY = 0): void => {
  cancelCurrent?.();

  const startY = window.scrollY;
  const distance = targetY - startY;
  if (Math.abs(distance) < 2) return;

  const duration = Math.min(1100, Math.max(450, Math.abs(distance) * 0.45));
  let start: number | null = null;
  let frame = 0;

  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('keydown', stop);
    if (cancelCurrent === stop) cancelCurrent = null;
  };

  const step = (now: number) => {
    if (start === null) start = now;
    const t = Math.min(1, (now - start) / duration);
    window.scrollTo(0, startY + distance * easeInOutCubic(t));
    if (t < 1) frame = requestAnimationFrame(step);
    else stop();
  };

  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('keydown', stop);
  cancelCurrent = stop;
  frame = requestAnimationFrame(step);
};
