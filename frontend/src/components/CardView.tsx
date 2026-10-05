import type { Card } from '../types';
import './CardView.css';

const SYMBOL: Record<string, string> = {
  skip: '⊘',
  reverse: '⇄',
  draw2: '+2',
  wild: '★',
  wild4: '+4',
};

function label(card: Card): string {
  return SYMBOL[card.value] ?? card.value;
}

export function CardView({
  card,
  faceDown = false,
  size = 'md',
}: {
  card: Card;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  if (faceDown) {
    return (
      <div className={`uno-card uno-card--back uno-card--${size}`}>
        <div className="uno-card__back-mark">UNO</div>
      </div>
    );
  }

  const text = label(card);
  return (
    <div className={`uno-card uno-card--${size} uno-card--${card.color}`}>
      <span className="uno-card__corner uno-card__corner--tl">{text}</span>
      <span className="uno-card__corner uno-card__corner--br">{text}</span>
      <div className="uno-card__oval">
        <span className="uno-card__value">{text}</span>
      </div>
    </div>
  );
}
