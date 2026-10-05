import { motion } from 'framer-motion';
import type { PlayerInGame } from '../types';
import { CardView } from './CardView';
import './OpponentSeat.css';

export function OpponentSeat({ player, isCurrent }: { player: PlayerInGame; isCurrent: boolean }) {
  const count = player.handCount ?? player.hand.length;
  const shown = Math.min(count, 7);
  return (
    <div className={`opponent-seat ${isCurrent ? 'is-current' : ''} ${!player.connected ? 'is-offline' : ''}`}>
      <div className="opponent-seat__cards">
        {Array.from({ length: shown }).map((_, i) => (
          <motion.div
            key={i}
            className="opponent-seat__card"
            style={{ marginLeft: i === 0 ? 0 : -30, zIndex: i }}
            animate={{ rotate: (i - (shown - 1) / 2) * 6 }}
          >
            <CardView card={{ id: String(i), color: 'wild', value: 'wild' }} faceDown size="sm" />
          </motion.div>
        ))}
      </div>
      <div className="opponent-seat__label">
        <span className="opponent-seat__name">{player.name}</span>
        <span className="opponent-seat__count">{count} card{count === 1 ? '' : 's'}</span>
        {count === 1 && player.saidUno && <span className="opponent-seat__uno">UNO!</span>}
        {!player.connected && <span className="opponent-seat__offline-badge">offline</span>}
      </div>
    </div>
  );
}
