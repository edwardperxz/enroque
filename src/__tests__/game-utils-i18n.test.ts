import { describe, it, expect } from 'vitest';
import { describeCardEffect, translateReason } from '../ui/pages/game-utils';

/** t() falso: devuelve la clave y los parámetros para poder comprobarlos. */
const t = (key: string, opts?: Record<string, unknown>) =>
  opts ? `${key}${JSON.stringify(opts)}` : key;

describe('describeCardEffect', () => {
  it('traduce una carta numérica con su valor', () => {
    expect(describeCardEffect(t, { type: 'moves', moves: 5 }, { type: 'number', value: 5 }))
      .toBe('game:effects.number{"value":5,"count":5}');
  });

  it('distingue un Wild repetido de una carta numérica', () => {
    expect(describeCardEffect(t, { type: 'moves', moves: 2 }, { type: 'wild' }))
      .toBe('game:effects.wildAgain game:effects.youHave{"count":2}');
  });

  it('usa el ejército del Reverse cuando el motor lo informa', () => {
    expect(describeCardEffect(t, { type: 'flip', moves: 1, army: 'black' }, { type: 'reverse' }))
      .toBe('game:reverseEffect{"army":"game:effects.army.black"}. game:effects.youHave{"count":1}');
  });

  it('cuenta las piezas recuperadas por +2', () => {
    expect(describeCardEffect(t, { type: 'restore', moves: 0, restoredPieces: [{}, {}] }, { type: 'draw-two' }))
      .toBe('game:restorePieces{"count":2} game:effects.turnEnds');
    expect(describeCardEffect(t, { type: 'restore', moves: 0, restoredPieces: [] }, { type: 'draw-two' }))
      .toBe('game:noPiecesToRestore game:effects.turnEnds');
  });

  it('cae al texto del motor si el tipo es desconocido', () => {
    expect(describeCardEffect(t, { type: 'none', description: 'Efecto desconocido' })).toBe('Efecto desconocido');
    expect(describeCardEffect(t, null)).toBe('');
  });
});

describe('translateReason', () => {
  it('traduce mensajes conocidos del motor', () => {
    expect(translateReason(t, 'No puedes mover piezas del oponente')).toBe('game:cantMoveOpponentPieces');
    expect(translateReason(t, 'Hay una pieza bloqueando el camino')).toBe('game:reasons.pathBlocked');
  });

  it('reconoce los mensajes con números por su prefijo', () => {
    expect(translateReason(t, 'Wild guardado. Tienes 2 movimientos.')).toBe('game:wildSaved');
  });

  it('devuelve el texto original si no lo conoce', () => {
    expect(translateReason(t, 'Algo nuevo')).toBe('Algo nuevo');
    expect(translateReason(t, undefined)).toBe('');
  });
});
