/**
 * Audio de la partida que no es un efecto suelto: la voz del caballo del
 * tutorial. Sigue el silencio de los efectos y aparta la música mientras habla.
 * (La música de fondo la elige el director según la pantalla: ver music.ts.)
 */

import { soundManager } from '../soundManager';
import { speakGibberish } from './horseVoice';
import { music } from './music';

export const gameAudio = {
  /** El caballo "dice" una frase: balbuceo y la música se aparta un momento. */
  speak(text: string): void {
    if (soundManager.isMuted()) return;
    const audio = soundManager.getAudio();
    if (!audio || audio.ctx.state !== 'running') return;
    const seconds = speakGibberish(audio.ctx, audio.output, text);
    music.duck(seconds + 0.2);
  },
};
