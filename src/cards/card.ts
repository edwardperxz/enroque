export type CardColor = 'red' | 'blue' | 'green' | 'yellow';
export type CardType = 'number' | 'reverse' | 'skip' | 'draw-two' | 'wild';

export interface GameCard {
  id: string;
  color: CardColor;
  type: CardType;
  value?: number;
}

export class GameCardFactory {
  static createNumberCard(color: CardColor, value: number, index?: number): GameCard {
    return {
      id: index !== undefined ? `${color}-${value}-${index}` : `${color}-${value}`,
      color,
      type: 'number',
      value
    };
  }

  static createReverse(color: CardColor): GameCard {
    return {
      id: `${color}-reverse`,
      color,
      type: 'reverse'
    };
  }

  static createSkip(color: CardColor): GameCard {
    return {
      id: `${color}-skip`,
      color,
      type: 'skip'
    };
  }

  static createDrawTwo(color: CardColor): GameCard {
    return {
      id: `${color}-draw-two`,
      color,
      type: 'draw-two'
    };
  }

  static createWild(index: number): GameCard {
    return {
      id: `wild-${index}`,
      color: 'red' as const, // Las wild cards son rojas por defecto
      type: 'wild' as const
    };
  }
}
