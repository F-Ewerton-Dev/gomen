import type { CardValue } from '@gomen/engine';
import { Card } from './Card.js';

interface DeckProps {
  deckCount: number;
  discardCount: number;
  topDiscard?: CardValue | null;
}

export function Deck({ deckCount, discardCount, topDiscard }: DeckProps) {
  return (
    <div className="deck-area">
      <div className="deck-slot">
        <Card value={null} faceUp={false} width={92} />
        <span className="deck-count">{deckCount}</span>
        <span className="deck-label">Baralho</span>
      </div>
      <div className="deck-slot">
        {topDiscard != null ? (
          <Card value={topDiscard} faceUp width={92} />
        ) : (
          <div className="deck-empty" />
        )}
        <span className="deck-count">{discardCount}</span>
        <span className="deck-label">Descarte</span>
      </div>
    </div>
  );
}
