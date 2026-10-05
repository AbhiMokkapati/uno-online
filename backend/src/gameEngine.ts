import { buildStandardDeck, shuffle } from './deck.js';
import type { Card, Color, GameState, HouseRules, Player } from './types.js';

const HAND_SIZE = 7;
const STACK_DECISION_GRACE_MS = 6000;
/** How long the game waits for a disconnected player to come back before skipping their turn. */
export const DISCONNECT_SKIP_MS = 30_000;

interface PendingChallenge {
  offenderId: string;
  victimId: string;
  prevColor: Color; // the colour in force before the wild4 was played
  offenderHandAtPlay: Card[]; // snapshot of hand *before* the wild4 was removed
  victimDrawn: Card[]; // the 4 penalty cards, handed back if the challenge succeeds
}

export class Game {
  players: Player[];
  houseRules: HouseRules;
  drawPile: Card[] = [];
  discardPile: Card[] = [];
  currentColor: Color = 'red';
  currentPlayerIndex = 0;
  direction: 1 | -1 = 1;
  pendingDrawCount = 0;
  pendingDrawType: 'draw2' | 'wild4' | null = null;
  status: 'lobby' | 'playing' | 'finished' = 'lobby';
  winnerId: string | null = null;
  log: string[] = [];
  pendingChallenge: PendingChallenge | null = null;
  hasDrawnThisTurn = false;
  /** Called whenever the game state changes on its own (e.g. a grace-period timeout resolving a draw), so the server can broadcast it. */
  onAutoUpdate: (() => void) | null = null;
  private pendingDrawTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private turnTimerFor: string | null = null;

  constructor(players: Player[], houseRules: HouseRules) {
    this.players = players;
    this.houseRules = houseRules;
  }

  private clearPendingDrawTimer() {
    if (this.pendingDrawTimer) {
      clearTimeout(this.pendingDrawTimer);
      this.pendingDrawTimer = null;
    }
  }

  /** Stop all timers so the game doesn't keep a Node process alive or fire after the room is gone. */
  destroy() {
    this.clearPendingDrawTimer();
    this.clearTurnTimer();
  }

  private clearTurnTimer() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnTimerFor = null;
  }

  /**
   * Call after any state or connectivity change. If the player whose turn it is is offline, start a
   * countdown and skip them when it expires; if they come back (or the turn moves on) it is cancelled.
   * Idempotent: repeated calls for the same absent player keep the original deadline.
   */
  syncTurnTimer() {
    const current = this.status === 'playing' ? this.currentPlayer : null;
    const absent = current && !current.connected && this.players.some((p) => p.connected);
    if (!current || !absent) return this.clearTurnTimer();
    if (this.turnTimer && this.turnTimerFor === current.id) return;
    this.clearTurnTimer();
    this.turnTimerFor = current.id;
    this.turnTimer = setTimeout(() => {
      this.turnTimer = null;
      this.turnTimerFor = null;
      if (this.status !== 'playing' || this.currentPlayer.id !== current.id || current.connected) return;
      this.skipAbsentPlayer();
      this.onAutoUpdate?.();
    }, DISCONNECT_SKIP_MS);
  }

  /** The offline player forfeits this turn (no penalty), but a pending +2/+4 still lands on them. */
  private skipAbsentPlayer() {
    const player = this.currentPlayer;
    this.clearPendingDrawTimer();
    if (this.pendingDrawCount > 0) {
      this.applyPendingDrawToCurrentPlayer();
    } else {
      this.pendingChallenge = null;
      this.pushLog(`${player.name} is offline and was skipped.`);
      this.advanceTurn(1);
    }
    this.syncTurnTimer();
  }

  private pushLog(msg: string) {
    this.log.push(msg);
    if (this.log.length > 50) this.log.shift();
  }

  private reshuffleIfNeeded(needed = 1) {
    while (this.drawPile.length < needed) {
      if (this.discardPile.length <= 1) {
        // not enough cards anywhere; nothing more we can do
        break;
      }
      const top = this.discardPile[this.discardPile.length - 1];
      const rest = this.discardPile.slice(0, -1).map((c) => (c.value === 'wild' || c.value === 'wild4' ? { ...c, color: 'wild' as Color } : c));
      this.discardPile = [top];
      this.drawPile.push(...shuffle(rest));
      this.pushLog('Draw pile reshuffled from discard pile.');
    }
  }

  /** Adds cards to a hand; any change to a hand invalidates a previously-called UNO. */
  private giveCards(player: Player, cards: Card[]) {
    player.hand.push(...cards);
    player.saidUno = false;
  }

  private drawCards(n: number): Card[] {
    this.reshuffleIfNeeded(n);
    const drawn = this.drawPile.splice(0, n);
    return drawn;
  }

  start() {
    let deck = shuffle(buildStandardDeck());
    for (const p of this.players) {
      p.hand = deck.splice(0, HAND_SIZE);
      p.saidUno = false;
    }
    this.drawPile = deck;

    // flip a starting card; if wild4, shuffle it back and try again
    let starter: Card | undefined;
    while (!starter) {
      const candidate = this.drawPile.shift();
      if (!candidate) break;
      if (candidate.value === 'wild4') {
        this.drawPile.push(candidate);
        this.drawPile = shuffle(this.drawPile);
        continue;
      }
      starter = candidate;
    }
    if (!starter) throw new Error('Deck too small to start');

    this.discardPile = [starter];
    this.currentColor = starter.color === 'wild' ? this.randomColor() : starter.color;
    this.currentPlayerIndex = 0;
    this.direction = 1;
    this.status = 'playing';
    this.pushLog('Game started.');

    // apply the starting card's effect
    if (starter.value === 'skip') {
      this.pushLog(`${this.players[0].name} is skipped by the starting card.`);
      this.advanceTurn(1);
    } else if (starter.value === 'reverse') {
      this.direction = -1;
      this.currentPlayerIndex = this.players.length - 1;
    } else if (starter.value === 'draw2') {
      const victim = this.players[0];
      this.giveCards(victim, this.drawCards(2));
      this.pushLog(`${victim.name} draws 2 from the starting card.`);
      this.advanceTurn(1);
    } else if (starter.value === 'wild') {
      // color already randomized above
      this.pushLog(`Starting color is ${this.currentColor}.`);
    }
  }

  private randomColor(): Color {
    const colors: Color[] = ['red', 'yellow', 'green', 'blue'];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  get currentPlayer(): Player {
    return this.players[this.currentPlayerIndex];
  }

  private nextIndex(from: number, step = 1): number {
    const n = this.players.length;
    return (from + this.direction * step + n * step) % n;
  }

  private advanceTurn(step = 1) {
    this.currentPlayerIndex = this.nextIndex(this.currentPlayerIndex, step);
    this.hasDrawnThisTurn = false;
  }

  private topCard(): Card {
    return this.discardPile[this.discardPile.length - 1];
  }

  canPlayCard(card: Card): boolean {
    if (this.pendingDrawCount > 0 && this.pendingDrawType) {
      if (!this.houseRules.stacking) return false;
      if (this.pendingDrawType === 'draw2') return card.value === 'draw2';
      if (this.pendingDrawType === 'wild4') return card.value === 'wild4';
    }
    if (card.color === 'wild') return true;
    const top = this.topCard();
    return card.color === this.currentColor || card.value === top.value;
  }

  playCard(playerId: string, cardId: string, chosenColor?: Color): { ok: true } | { ok: false; error: string } {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'Player not in game' };
    if (this.status !== 'playing') return { ok: false, error: 'Game is not active' };
    if (this.currentPlayer.id !== playerId && !this.houseRules.jumpIn) {
      return { ok: false, error: 'Not your turn' };
    }

    const cardIndex = player.hand.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) return { ok: false, error: 'Card not in hand' };
    const card = player.hand[cardIndex];

    const isJumpIn = this.currentPlayer.id !== playerId;
    if (isJumpIn) {
      const top = this.topCard();
      const sameExact = card.color === top.color && card.value === top.value;
      if (!sameExact) return { ok: false, error: 'Jump-in requires an identical card' };
    } else if (!this.canPlayCard(card)) {
      return { ok: false, error: 'Card cannot be played' };
    }

    if ((card.value === 'wild' || card.value === 'wild4') && !chosenColor) {
      return { ok: false, error: 'Must choose a color for a wild card' };
    }

    this.clearPendingDrawTimer();

    // remove card from hand
    player.hand.splice(cardIndex, 1);
    this.discardPile.push(card);
    this.pendingChallenge = null;

    if (isJumpIn) {
      this.currentPlayerIndex = this.players.findIndex((p) => p.id === playerId);
    }

    const colorBeforePlay = this.currentColor;
    this.currentColor = card.color === 'wild' ? (chosenColor as Color) : card.color;
    this.pushLog(`${player.name} played ${card.color} ${card.value}${chosenColor ? ` (chose ${chosenColor})` : ''}.`);

    // UNO can only be called once the hand is already down to one card, so a play always starts unflagged.
    player.saidUno = false;

    if (player.hand.length === 0) {
      this.status = 'finished';
      this.winnerId = player.id;
      this.pushLog(`${player.name} wins!`);
      return { ok: true };
    }

    this.applyCardEffect(card, playerId, colorBeforePlay);
    this.autoResolveForcedDraws();
    return { ok: true };
  }

  private hasStackableCard(player: Player): boolean {
    if (!this.pendingDrawType) return false;
    return player.hand.some((c) => c.value === this.pendingDrawType);
  }

  /** Applies the accumulated draw penalty to the current player and passes the turn on. Used both for immediate forced draws and grace-period timeouts. */
  private applyPendingDrawToCurrentPlayer() {
    const player = this.currentPlayer;
    const n = this.pendingDrawCount;
    this.giveCards(player, this.drawCards(n));
    this.pushLog(`${player.name} draws ${n} automatically.`);
    this.pendingDrawCount = 0;
    this.pendingDrawType = null;
    this.pendingChallenge = null;
    this.advanceTurn(1);
  }

  /**
   * Nobody ever has to click "Draw" for a +2/+4 penalty. If the player up can't stack, the
   * draw applies immediately. If they *can* stack (and stacking is on), they get a short
   * grace period to play their own +2/+4 — if they don't act in time, it resolves on its own.
   */
  private autoResolveForcedDraws() {
    this.clearPendingDrawTimer();
    let guard = 0;
    while (this.status === 'playing' && this.pendingDrawCount > 0 && guard < this.players.length + 1) {
      guard++;
      const player = this.currentPlayer;
      if (this.houseRules.stacking && this.hasStackableCard(player)) {
        this.pendingDrawTimer = setTimeout(() => {
          this.pendingDrawTimer = null;
          if (this.status === 'playing' && this.pendingDrawCount > 0) {
            this.applyPendingDrawToCurrentPlayer();
            this.onAutoUpdate?.();
          }
        }, STACK_DECISION_GRACE_MS);
        return;
      }

      this.applyPendingDrawToCurrentPlayer();
    }
  }

  private applyCardEffect(card: Card, playerId: string, colorBeforePlay: Color) {
    const myIndex = this.players.findIndex((p) => p.id === playerId);

    switch (card.value) {
      case 'skip': {
        this.currentPlayerIndex = myIndex;
        this.advanceTurn(2);
        break;
      }
      case 'reverse': {
        this.direction = this.direction === 1 ? -1 : 1;
        if (this.players.length === 2) {
          this.currentPlayerIndex = myIndex;
          this.advanceTurn(2);
        } else {
          this.currentPlayerIndex = myIndex;
          this.advanceTurn(1);
        }
        break;
      }
      case 'draw2': {
        this.currentPlayerIndex = myIndex;
        if (this.houseRules.stacking) {
          this.pendingDrawCount += 2;
          this.pendingDrawType = 'draw2';
          this.advanceTurn(1);
        } else {
          this.advanceTurn(1);
          const victim = this.currentPlayer;
          this.giveCards(victim, this.drawCards(2));
          this.pushLog(`${victim.name} draws 2.`);
          this.advanceTurn(1);
        }
        break;
      }
      case 'wild4': {
        this.currentPlayerIndex = myIndex;
        const offender = this.players[myIndex];
        if (this.houseRules.stacking) {
          this.pendingDrawCount += 4;
          this.pendingDrawType = 'wild4';
          this.advanceTurn(1);
        } else {
          this.advanceTurn(1);
          const victim = this.currentPlayer;
          const drawn = this.drawCards(4);
          this.giveCards(victim, drawn);
          this.pushLog(`${victim.name} draws 4.`);
          if (this.houseRules.challengeWildDraw4) {
            this.pendingChallenge = {
              offenderId: playerId,
              victimId: victim.id,
              prevColor: colorBeforePlay,
              offenderHandAtPlay: [...offender.hand, card],
              victimDrawn: drawn,
            };
          }
          this.advanceTurn(1);
        }
        break;
      }
      case '7':
        if (this.houseRules.sevenZero) {
          // hand-swap is resolved by the client sending a follow-up; for MVP auto-swap with next player
          this.currentPlayerIndex = myIndex;
          const nextIdx = this.nextIndex(myIndex, 1);
          const a = this.players[myIndex];
          const b = this.players[nextIdx];
          [a.hand, b.hand] = [b.hand, a.hand];
          a.saidUno = false;
          b.saidUno = false;
          this.pushLog(`${a.name} and ${b.name} swap hands (7 rule).`);
          this.advanceTurn(1);
        } else {
          this.currentPlayerIndex = myIndex;
          this.advanceTurn(1);
        }
        break;
      case '0':
        if (this.houseRules.sevenZero) {
          this.currentPlayerIndex = myIndex;
          const hands = this.players.map((p) => p.hand);
          for (let i = 0; i < this.players.length; i++) {
            const fromIdx = this.direction === 1 ? (i + this.players.length - 1) % this.players.length : (i + 1) % this.players.length;
            this.players[i].hand = hands[fromIdx];
            this.players[i].saidUno = false;
          }
          this.pushLog('Everyone rotates hands (0 rule).');
          this.advanceTurn(1);
        } else {
          this.currentPlayerIndex = myIndex;
          this.advanceTurn(1);
        }
        break;
      default: {
        this.currentPlayerIndex = myIndex;
        this.advanceTurn(1);
      }
    }
  }

  draw(playerId: string): { ok: true; drewCount: number } | { ok: false; error: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Game is not active' };
    if (this.currentPlayer.id !== playerId) return { ok: false, error: 'Not your turn' };
    const player = this.currentPlayer;
    if (this.pendingDrawCount === 0 && this.hasDrawnThisTurn) return { ok: false, error: 'You already drew this turn' };
    this.pendingChallenge = null;

    if (this.pendingDrawCount > 0) {
      this.clearPendingDrawTimer();
      const n = this.pendingDrawCount;
      this.applyPendingDrawToCurrentPlayer();
      return { ok: true, drewCount: n };
    }

    if (this.houseRules.drawUntilPlayable) {
      const drawn: Card[] = [];
      let playable: Card | null = null;
      let guard = 0;
      while (!playable && guard < 300) {
        guard++;
        const [c] = this.drawCards(1);
        if (!c) break;
        drawn.push(c);
        this.giveCards(player, [c]);
        if (this.canPlayCard(c)) playable = c;
      }
      this.pushLog(`${player.name} drew ${drawn.length} card(s) until playable.`);
      this.hasDrawnThisTurn = true;
      if (!playable) this.advanceTurn(1);
      return { ok: true, drewCount: drawn.length };
    }

    const [c] = this.drawCards(1);
    if (c) this.giveCards(player, [c]);
    this.hasDrawnThisTurn = true;
    this.pushLog(`${player.name} draws a card.`);
    return { ok: true, drewCount: c ? 1 : 0 };
  }

  passTurn(playerId: string): { ok: true } | { ok: false; error: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Game is not active' };
    if (this.currentPlayer.id !== playerId) return { ok: false, error: 'Not your turn' };
    if (!this.hasDrawnThisTurn) return { ok: false, error: 'Must draw before passing' };
    this.pendingChallenge = null;
    this.pushLog(`${this.currentPlayer.name} passes.`);
    this.advanceTurn(1);
    return { ok: true };
  }

  callUno(callerId: string): { ok: true; penalized?: string } | { ok: false; error: string } {
    const caller = this.players.find((p) => p.id === callerId);
    if (this.status !== 'playing') return { ok: false, error: 'Game is not active' };
    if (!caller) return { ok: false, error: 'Player not in game' };

    if (caller.hand.length === 1 && !caller.saidUno) {
      caller.saidUno = true;
      this.pushLog(`${caller.name} calls UNO!`);
      return { ok: true };
    }

    const target = this.players.find((p) => p.id !== callerId && p.hand.length === 1 && !p.saidUno);
    if (target) {
      this.giveCards(target, this.drawCards(2));
      this.pushLog(`${caller.name} caught ${target.name} not saying UNO! ${target.name} draws 2.`);
      return { ok: true, penalized: target.id };
    }

    return { ok: false, error: 'No one to call out' };
  }

  /**
   * The wild +4 victim has already been dealt their 4 cards by the time they can challenge, and the
   * turn has moved on to the next player. A successful challenge hands those cards back, makes the
   * offender draw 4, and returns the turn to the victim; a failed one costs the victim 2 more cards.
   */
  challengeDraw4(challengerId: string): { ok: true; success: boolean } | { ok: false; error: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Game is not active' };
    if (!this.pendingChallenge) return { ok: false, error: 'No challenge available' };
    if (this.pendingChallenge.victimId !== challengerId) return { ok: false, error: 'Only the player who drew the +4 can challenge' };

    const { offenderId, prevColor, offenderHandAtPlay, victimDrawn } = this.pendingChallenge;
    const offender = this.players.find((p) => p.id === offenderId)!;
    const challenger = this.players.find((p) => p.id === challengerId)!;
    const hadAlternative = offenderHandAtPlay.some((c) => c.color === prevColor);

    this.pendingChallenge = null;

    if (hadAlternative) {
      const returned = new Set(victimDrawn.map((c) => c.id));
      challenger.hand = challenger.hand.filter((c) => !returned.has(c.id));
      this.drawPile.unshift(...victimDrawn);
      this.giveCards(offender, this.drawCards(4));
      this.pushLog(`Challenge succeeded: ${offender.name} draws 4 instead.`);
      this.currentPlayerIndex = this.players.findIndex((p) => p.id === challengerId);
      this.hasDrawnThisTurn = false;
      return { ok: true, success: true };
    }

    this.giveCards(challenger, this.drawCards(2));
    this.pushLog(`Challenge failed: ${challenger.name} draws 2 more.`);
    return { ok: true, success: false };
  }

  getStateForPlayer(playerId: string): { state: GameState; yourHand: Card[] } {
    const state: GameState = {
      status: this.status,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        connected: p.connected,
        isHost: p.isHost,
        saidUno: p.saidUno,
        handCount: p.hand.length,
        hand: p.id === playerId ? p.hand : [],
      })),
      drawPileCount: this.drawPile.length,
      discardTop: this.discardPile[this.discardPile.length - 1] ?? null,
      currentColor: this.currentColor,
      currentPlayerId: this.status === 'playing' ? this.currentPlayer.id : null,
      direction: this.direction,
      pendingDrawCount: this.pendingDrawCount,
      pendingDrawType: this.pendingDrawType,
      lastAction: this.log[this.log.length - 1] ?? null,
      winnerId: this.winnerId,
      log: this.log.slice(-10),
      pendingChallenge: this.pendingChallenge
        ? {
            offenderId: this.pendingChallenge.offenderId,
            offenderName: this.players.find((p) => p.id === this.pendingChallenge!.offenderId)?.name ?? 'Unknown',
            victimId: this.pendingChallenge.victimId,
          }
        : null,
    };
    const me = this.players.find((p) => p.id === playerId);
    return { state, yourHand: me ? me.hand : [] };
  }
}
