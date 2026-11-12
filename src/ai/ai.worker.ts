/**
 * Web Worker de la IA: calcula el turno fuera del hilo de la interfaz para que
 * las animaciones y el indicador de "pensando" no se congelen.
 */

import { decideFromInput, SearchInput } from './ai-player';

self.onmessage = (event: MessageEvent<{ id: number; input: SearchInput }>) => {
  const { id, input } = event.data;
  try {
    const moves = decideFromInput(input);
    self.postMessage({ id, moves });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
