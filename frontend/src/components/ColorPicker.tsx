import { motion } from 'framer-motion';
import type { Color } from '../types';
import './ColorPicker.css';

const OPTIONS: { color: Exclude<Color, 'wild'>; hex: string }[] = [
  { color: 'red', hex: '#f4433d' },
  { color: 'yellow', hex: '#ffd93d' },
  { color: 'green', hex: '#34c759' },
  { color: 'blue', hex: '#3d8bff' },
];

export function ColorPicker({ onChoose }: { onChoose: (color: Color) => void }) {
  return (
    <div className="color-picker-overlay">
      <motion.div className="color-picker" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <p>Choose a color</p>
        <div className="color-picker__grid">
          {OPTIONS.map((o) => (
            <button key={o.color} className="color-picker__swatch" style={{ background: o.hex }} onClick={() => onChoose(o.color)} aria-label={o.color} />
          ))}
        </div>
      </motion.div>
    </div>
  );
}
