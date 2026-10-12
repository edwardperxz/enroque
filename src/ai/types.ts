export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export interface AIMove {
  from: string;
  to: string;
  pieceType: string;
  captured?: string;
  promotion?: string;
}

export interface AIDecision {
  moves: AIMove[];
  cardToPlay?: any;
  shouldRescueKing: boolean;
}

export interface EvaluationResult {
  score: number;
  material: number;
  position: number;
  mobility: number;
  kingSafety: number;
  pawnStructure: number;
  cardValue: number;
  activity: number;
}
