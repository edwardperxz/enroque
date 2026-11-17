/**
 * TutorHorse — el caballo del logo que guía la primera partida sin cuenta.
 *
 * Ocupa su propio hueco en la rejilla de la partida (nunca tapa el tablero):
 * en escritorio, una columna a la izquierda del tablero con el caballo de
 * cuerpo entero y el globo encima; en vertical, una fila sobre el tablero.
 * Las frases de cada paso entran una tras otra. Sin diálogo, el caballo se
 * queda mirando la partida.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from '@phosphor-icons/react';
import { tutorLineTimes } from './tutorial';
import { gameAudio } from '../../../services/audio/gameAudio';
import './tutor.css';

export interface TutorDialog {
  /** Identifica el diálogo: al cambiar, las frases vuelven a entrar desde cero. */
  key: string;
  lines: string[];
  /** Paso del guion (1..total); ausente fuera del guion. */
  progress?: { step: number; total: number };
  /** La última frase pide una acción al jugador: se destaca. */
  instruction?: boolean;
  /** Se puede cerrar (diálogos finales, fuera del guion). */
  onDismiss?: () => void;
}

export const TutorHorse: React.FC<{ dialog: TutorDialog | null }> = ({ dialog }) => {
  const { t } = useTranslation();
  // Frases visibles, atadas a su diálogo: al cambiar de diálogo se empieza
  // por la primera sin arrastrar el contador del anterior.
  const [progress, setProgress] = useState<{ key?: string; n: number }>({ n: 1 });
  const shown = progress.key === dialog?.key ? progress.n : 1;
  const bubbleRef = useRef<HTMLDivElement>(null);
  const lineCount = dialog?.lines.length ?? 0;

  useEffect(() => {
    const key = dialog?.key;
    setProgress({ key, n: 1 });
    if (lineCount <= 1) return;
    // Cada frase entra cuando la anterior tuvo tiempo de leerse.
    const timers = tutorLineTimes(dialog!.lines).slice(1).map((at, i) =>
      window.setTimeout(() => setProgress({ key, n: i + 2 }), at)
    );
    return () => timers.forEach(window.clearTimeout);
    // Solo se reinicia con un diálogo nuevo, no con cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog?.key]);

  // Cada frase que entra suena con la voz del caballo (balbuceo).
  const spokenLine = dialog ? dialog.lines[Math.min(shown, lineCount) - 1] : undefined;
  useEffect(() => {
    if (spokenLine) gameAudio.speak(spokenLine);
  }, [spokenLine, dialog?.key]);

  // Si el globo no cabe entero (vertical), la frase nueva queda a la vista.
  useEffect(() => {
    const el = bubbleRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown, dialog?.key]);

  return (
    <aside className={`tutor${dialog ? ' is-talking' : ''}`} aria-label={t('game:tutorial.label')}>
      <span className="tutor-figure" aria-hidden="true">
        <img src="/logo-mark.svg" alt="" className="tutor-horse" />
        {/* En vertical el progreso va en una insignia sobre el caballo */}
        {dialog?.progress && <span className="tutor-badge">{dialog.progress.step}/{dialog.progress.total}</span>}
      </span>
      {dialog && (
        <div className="tutor-bubble" key={dialog.key} ref={bubbleRef} role="status" aria-live="polite">
          <div className="tutor-kicker">
            <span>
              {t('game:tutorial.label')}
              {dialog.progress && ` · ${t('game:tutorial.progress', dialog.progress)}`}
            </span>
            {dialog.onDismiss && (
              <button type="button" className="tutor-close" onClick={dialog.onDismiss} aria-label={t('game:tutorial.close')}>
                <X size={14} weight="bold" />
              </button>
            )}
          </div>
          {dialog.lines.slice(0, shown).map((line, i) => (
            <p
              key={i}
              className={`tutor-line${dialog.instruction && i === lineCount - 1 ? ' is-instruction' : ''}${i < shown - 2 ? ' is-old' : ''}`}
            >
              {line}
            </p>
          ))}
        </div>
      )}
    </aside>
  );
};
