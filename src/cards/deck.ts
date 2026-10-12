import { GameCard, GameCardFactory, CardColor } from './card';
import { CARD_COLOR } from '../config/constants';

// Composición del mazo: cuántas copias de cada rango numérico
const DECK_COMPOSITION = {
  /** Rango de cartas numéricas con 2 copias por color */
  DUPLICATE_VALUE_MAX: 2,
  /** Rango de cartas numéricas con 1 copia por color */
  SINGLE_VALUE_MIN: 3,
  SINGLE_VALUE_MAX: 5,
} as const;

/** Cantidad de cartas Wild en el mazo (2 porque cada jugador empieza con 1) */
const WILD_CARD_COUNT = 2;

export class GameDeck {
  private cards: GameCard[] = [];
  private discardPile: GameCard[] = [];

  constructor() {
    this.initializeDeck();
  }

  private initializeDeck(): void {
    const colors: CardColor[] = [CARD_COLOR.RED, CARD_COLOR.BLUE, CARD_COLOR.GREEN, CARD_COLOR.YELLOW];

    // Cartas numéricas 1-5:
    // 1 y 2: dos por color (8 cada una) - movimientos cortos comunes
    // 3, 4 y 5: una por color (4 cada una) - movimientos largos, más raros
    for (const color of colors) {
      for (let value = 1; value <= DECK_COMPOSITION.DUPLICATE_VALUE_MAX; value++) {
        this.cards.push(GameCardFactory.createNumberCard(color, value, 0));
        this.cards.push(GameCardFactory.createNumberCard(color, value, 1));
      }
      for (let value = DECK_COMPOSITION.SINGLE_VALUE_MIN; value <= DECK_COMPOSITION.SINGLE_VALUE_MAX; value++) {
        this.cards.push(GameCardFactory.createNumberCard(color, value));
      }
      // Especiales: una de cada por color = 12
      this.cards.push(GameCardFactory.createReverse(color));
      this.cards.push(GameCardFactory.createSkip(color));
      this.cards.push(GameCardFactory.createDrawTwo(color));
    }

    // Wild cards (4 total) - se guardan como comodines
    for (let i = 0; i < WILD_CARD_COUNT; i++) {
      this.cards.push(GameCardFactory.createWild(i));
    }

    this.shuffle();
  }

  private shuffle(): void {
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
  }

  draw(): GameCard | null {
    if (this.cards.length === 0) {
      this.recycleDiscard();
    }
    return this.cards.pop() || null;
  }

  drawMultiple(count: number): GameCard[] {
    const drawn: GameCard[] = [];
    for (let i = 0; i < count; i++) {
      const card = this.draw();
      if (card) drawn.push(card);
    }
    return drawn;
  }

  discard(card: GameCard): void {
    this.discardPile.push(card);
  }

  // Aquí el descarte no tiene "carta visible" que haya que conservar (no se
  // encadenan colores), así que se recicla entero en cuanto se agota el mazo.
  private recycleDiscard(): void {
    if (this.discardPile.length === 0) return;

    this.cards = [...this.discardPile];
    this.discardPile = [];
    this.shuffle();
  }

  get remainingCards(): number {
    return this.cards.length;
  }

  getAllCards(): GameCard[] {
    return [...this.cards];
  }

  setCards(cards: GameCard[]): void {
    this.cards = [...cards];
  }

  getDiscardPile(): GameCard[] {
    return [...this.discardPile];
  }

  setDiscardPile(cards: GameCard[]): void {
    this.discardPile = [...cards];
  }
}
