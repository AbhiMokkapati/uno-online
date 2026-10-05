import { motion } from 'framer-motion';
import { useEffect, useMemo, useRef } from 'react';
import './DealAnimation.css';

const CARD_COUNT = 20;
const CARD_COLORS = ['red', 'yellow', 'green', 'blue'];
const TOTAL_MS = 2150;

export function DealAnimation({ onDone }: { onDone: () => void }) {
  const cards = useMemo(() => {
    return Array.from({ length: CARD_COUNT }, (_, i) => {
      const angle = (i / CARD_COUNT) * Math.PI * 2 + (Math.sin(i * 12.9) * 0.35);
      const bias = Math.sin(i * 4.7) * 0.5 + 0.5; // 0..1, varies which cards fly further up
      const distance = 150 + bias * 210;
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance * 0.72 - 30;
      const rotate = Math.sin(i * 7.3) * 260;
      const delay = 0.5 + i * 0.05;
      const color = CARD_COLORS[i % CARD_COLORS.length];
      return { x, y, rotate, delay, color };
    });
  }, []);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const t = window.setTimeout(() => onDoneRef.current(), TOTAL_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <motion.div className="deal-anim" exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
      <div className="deal-anim__stage">
        <motion.div
          className="deal-anim__burst"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 2.8, opacity: [0, 0.8, 0] }}
          transition={{ delay: 0.42, duration: 0.55, ease: 'easeOut' }}
        />

        {cards.map((c, i) => (
          <motion.div
            key={i}
            className={`deal-anim__card deal-anim__card--${c.color}`}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0.3, rotate: 0 }}
            animate={{ x: c.x, y: c.y, opacity: [0, 1, 1, 0], scale: 1, rotate: c.rotate }}
            transition={{ delay: c.delay, duration: 0.85, ease: 'easeOut' }}
          />
        ))}

        <div className="deal-anim__box">
          <motion.div
            className="deal-anim__lid"
            initial={{ rotateX: 0 }}
            animate={{ rotateX: -122 }}
            transition={{ delay: 0.28, duration: 0.5, ease: [0.2, 0.8, 0.3, 1] }}
          >
            <span>UNO</span>
          </motion.div>
          <div className="deal-anim__front" />
        </div>

        <motion.p
          className="deal-anim__label"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.4 }}
        >
          Dealing the cards…
        </motion.p>
      </div>
    </motion.div>
  );
}
