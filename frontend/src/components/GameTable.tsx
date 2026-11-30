import { AnimatePresence } from 'framer-motion';
import { useState } from 'react';
import type { Card, Color, GameState, HouseRules } from '../types';
import { CardView } from './CardView';
import { CenterPile } from './CenterPile';
import { ColorPicker } from './ColorPicker';
import { DealAnimation } from './DealAnimation';
import { OpponentSeat } from './OpponentSeat';
import { PlayerHand } from './PlayerHand';
import './GameTable.css';

export function GameTable({
  gameState,
  yourHand,
  playerId,
  houseRules,
  winner,
  onPlay,
  onDraw,
  onPass,
  onCallUno,
  onChallenge,
  onLeave,
}: {
  gameState: GameState;
  yourHand: Card[];
  playerId: string | null;
  houseRules: HouseRules;
  winner: { winnerId: string; winnerName: string } | null;
  onPlay: (cardId: string, chosenColor?: Color) => void;
  onDraw: () => void;
  onPass: () => void;
  onCallUno: () => void;
  onChallenge: () => void;
  onLeave: () => void;
}) {
  const [pendingWild, setPendingWild] = useState<Card | null>(null);
  const [showDeal, setShowDeal] = useState(true);
  const isMyTurn = gameState.currentPlayerId === playerId;
  const discardTop = gameState.discardTop;
  const opponents = gameState.players.filter((p) => p.id !== playerId);
  const me = gameState.players.find((p) => p.id === playerId);
  const currentPlayer = gameState.players.find((p) => p.id === gameState.currentPlayerId);

  function isPlayable(card: Card): boolean {
    if (gameState.pendingDrawCount > 0 && gameState.pendingDrawType) {
      if (!houseRules.stacking || !isMyTurn) return false;
      return card.value === gameState.pendingDrawType;
    }
    if (isMyTurn) {
      if (card.color === 'wild') return true;
      if (!discardTop) return true;
      return card.color === gameState.currentColor || card.value === discardTop.value;
    }
    if (houseRules.jumpIn && discardTop) {
      return card.color === discardTop.color && card.value === discardTop.value;
    }
    return false;
  }

  function handlePlay(card: Card) {
    if (card.value === 'wild' || card.value === 'wild4') {
      setPendingWild(card);
      return;
    }
    onPlay(card.id);
  }

  const canCallOwnUno = me ? me.hand.length === 1 && !me.saidUno : false;
  const canChallenge = gameState.pendingChallenge?.victimId === playerId;

  return (
    <div className="game-table">
      <button className="game-table__leave" onClick={onLeave}>
        ← Leave
      </button>

      <div className="game-table__opponents">
        {opponents.map((p) => (
          <OpponentSeat key={p.id} player={p} isCurrent={p.id === gameState.currentPlayerId} />
        ))}
      </div>

      <div className="game-table__turn-banner" role="status">
        {gameState.status === 'finished'
          ? 'Game over'
          : isMyTurn
            ? "Your turn"
            : currentPlayer && !currentPlayer.connected
              ? `${currentPlayer.name} is offline, skipping soon`
              : `${currentPlayer?.name ?? '...'}'s turn`}
      </div>

      {isMyTurn && gameState.pendingDrawCount > 0 && (
        <p className="game-table__stack-hint">
          Play a matching +{gameState.pendingDrawType === 'wild4' ? '4' : '2'} to stack it, or it'll be added to your hand automatically in a few seconds.
        </p>
      )}

      <div className="game-table__center">
        <CenterPile
          discardTop={discardTop}
          currentColor={gameState.currentColor}
          drawPileCount={gameState.drawPileCount}
          canDraw={isMyTurn}
          onDraw={onDraw}
          pendingDrawCount={gameState.pendingDrawCount}
        />
      </div>

      <div className="game-table__actions">
        {isMyTurn && (
          <button className="game-table__action" onClick={onPass}>
            Pass
          </button>
        )}
        {canChallenge && (
          <button className="game-table__action game-table__action--warn" onClick={onChallenge}>
            Challenge +4 ({gameState.pendingChallenge?.offenderName})
          </button>
        )}
        <button className={`game-table__action ${canCallOwnUno ? 'game-table__action--uno' : ''}`} onClick={onCallUno}>
          UNO!
        </button>
      </div>

      <PlayerHand cards={yourHand} isMyTurn={isMyTurn} playable={isPlayable} onPlay={handlePlay} />

      {pendingWild && (
        <ColorPicker
          onChoose={(color) => {
            onPlay(pendingWild.id, color);
            setPendingWild(null);
          }}
        />
      )}

      {winner && (
        <div className="game-table__winner-overlay">
          <div className="game-table__winner-card" role="dialog" aria-modal="true" aria-label="Game over">
            <h2>{winner.winnerId === playerId ? 'You win! 🎉' : `${winner.winnerName} wins!`}</h2>
            <div className="game-table__winner-illustration">
              <CardView card={{ id: 'w', color: 'wild', value: 'wild' }} size="lg" />
            </div>
            <button onClick={onLeave}>Back to home</button>
          </div>
        </div>
      )}

      <AnimatePresence>{showDeal && <DealAnimation onDone={() => setShowDeal(false)} />}</AnimatePresence>
    </div>
  );
}
