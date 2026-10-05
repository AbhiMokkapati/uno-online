import type { HouseRules, PlayerPublic, RoomSummary } from '../types';
import { HouseRulesPanel } from './HouseRulesPanel';
import './Lobby.css';

export function Lobby({
  room,
  players,
  playerId,
  onUpdateHouseRules,
  onStart,
  onLeave,
}: {
  room: RoomSummary;
  players: PlayerPublic[];
  playerId: string | null;
  onUpdateHouseRules: (patch: Partial<HouseRules>) => void;
  onStart: () => void;
  onLeave: () => void;
}) {
  const isHost = room.hostId === playerId;
  const canStart = players.length >= 2 && players.length <= 8;

  return (
    <div className="lobby">
      <div className="lobby__card">
        <button className="lobby__leave" onClick={onLeave}>
          ← Leave
        </button>
        <p className="lobby__label">Room code</p>
        <h1 className="lobby__code">{room.code}</h1>
        <p className="lobby__hint">Share this code so friends can join.</p>

        <h3 className="lobby__section-title">Players ({players.length}/8)</h3>
        <ul className="lobby__players">
          {players.map((p) => (
            <li key={p.id} className={!p.connected ? 'is-offline' : ''}>
              <span>{p.name}</span>
              {p.isHost && <span className="lobby__badge">host</span>}
              {p.id === playerId && <span className="lobby__badge lobby__badge--you">you</span>}
              {!p.connected && <span className="lobby__badge lobby__badge--offline">offline</span>}
            </li>
          ))}
        </ul>

        <h3 className="lobby__section-title">House rules</h3>
        <HouseRulesPanel houseRules={room.houseRules} editable={isHost} onChange={onUpdateHouseRules} />

        {isHost ? (
          <button className="lobby__start" disabled={!canStart} onClick={onStart}>
            {canStart ? 'Start game' : 'Need 2-8 players'}
          </button>
        ) : (
          <p className="lobby__waiting">Waiting for the host to start the game…</p>
        )}
      </div>
    </div>
  );
}
