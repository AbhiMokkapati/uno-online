import { AnimatePresence, motion } from 'framer-motion';
import { useMemo } from 'react';
import type { Card } from '../types';
import { CardView } from './CardView';
import './PlayerHand.css';

export function PlayerHand({
  cards,
  isMyTurn,
  playable,
  onPlay,
}: {
  cards: Card[];
  isMyTurn: boolean;
  playable: (card: Card) => boolean;
  onPlay: (card: Card) => void;
}) {
  const count = cards.length;
  const n = cards.length;
  const layout = useMemo(() => {
    const maxSpread = 46; // total degrees across the fan
    const step = n > 1 ? Math.min(maxSpread / (n - 1), 10) : 0;
    const start = -((n - 1) * step) / 2;
    return cards.map((_, i) => {
      const angle = start + i * step;
      const rise = Math.cos((angle * Math.PI) / 180);
      return { angle, y: (1 - rise) * 34 };
    });
  }, [cards, n]);

  return (
    <div className="player-hand">
      <div className="player-hand__count">
        {count} card{count === 1 ? '' : 's'}
      </div>
      <AnimatePresence mode="popLayout">
        {cards.map((card, i) => {
          const canPlay = isMyTurn && playable(card);
          const { angle, y } = layout[i];
          return (
            <motion.div
              key={card.id}
              layout
              initial={{ opacity: 0, y: 80, scale: 0.6 }}
              animate={{ opacity: 1, y, rotate: angle, scale: 1 }}
              exit={{ opacity: 0, y: -140, scale: 0.7, transition: { duration: 0.35 } }}
              whileHover={canPlay ? { y: y - 26, scale: 1.08, zIndex: 50, transition: { duration: 0.15 } } : undefined}
              transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              className={`player-hand__card ${canPlay ? 'is-playable' : 'is-locked'}`}
              style={{ zIndex: i }}
              role="button"
              tabIndex={canPlay ? 0 : -1}
              aria-disabled={!canPlay}
              aria-label={`${card.color === 'wild' ? '' : card.color + ' '}${card.value}`}
              onClick={() => canPlay && onPlay(card)}
              onKeyDown={(e) => {
                if (canPlay && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onPlay(card);
                }
              }}
            >
              <CardView card={card} size="lg" />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
