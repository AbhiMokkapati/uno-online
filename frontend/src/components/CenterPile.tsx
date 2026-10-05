import { motion } from 'framer-motion';
import type { Card, Color } from '../types';
import { CardView } from './CardView';
import './CenterPile.css';

const COLOR_DOT: Record<Exclude<Color, 'wild'>, string> = {
  red: '#f4433d',
  yellow: '#ffd93d',
  green: '#34c759',
  blue: '#3d8bff',
};

export function CenterPile({
  discardTop,
  currentColor,
  drawPileCount,
  canDraw,
  onDraw,
  pendingDrawCount,
}: {
  discardTop: Card | null;
  currentColor: Color | null;
  drawPileCount: number;
  canDraw: boolean;
  onDraw: () => void;
  pendingDrawCount: number;
}) {
  return (
    <div className="center-pile">
      <motion.button
        className={`center-pile__draw ${canDraw ? 'is-active' : ''}`}
        whileTap={canDraw ? { scale: 0.92 } : undefined}
        onClick={() => canDraw && onDraw()}
        disabled={!canDraw}
      >
        <CardView card={{ id: 'back', color: 'wild', value: 'wild' }} faceDown size="md" />
        <span className="center-pile__count">{drawPileCount}</span>
        {pendingDrawCount > 0 && <span className="center-pile__pending">+{pendingDrawCount}</span>}
      </motion.button>

      <div className="center-pile__discard">
        {discardTop && (
          <motion.div key={discardTop.id} initial={{ scale: 0.4, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
            <CardView card={discardTop} size="md" />
          </motion.div>
        )}
        {currentColor && currentColor !== 'wild' && <span className="center-pile__color-dot" style={{ background: COLOR_DOT[currentColor] }} />}
      </div>
    </div>
  );
}
