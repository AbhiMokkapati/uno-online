export type Color = 'red' | 'yellow' | 'green' | 'blue' | 'wild';

export type CardValue =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

export interface Card {
  id: string;
  color: Color;
  value: CardValue;
}

export interface HouseRules {
  stacking: boolean;
  jumpIn: boolean;
  sevenZero: boolean;
  drawUntilPlayable: boolean;
  challengeWildDraw4: boolean;
}

export interface PlayerPublic {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  handCount: number;
}

export interface RoomSummary {
  code: string;
  hostId: string;
  houseRules: HouseRules;
  status: 'lobby' | 'playing' | 'finished';
}

export interface PlayerInGame {
  id: string;
  name: string;
  hand: Card[];
  handCount: number;
  saidUno: boolean;
  isHost: boolean;
  connected: boolean;
}

export interface GameState {
  status: 'lobby' | 'playing' | 'finished';
  players: PlayerInGame[];
  drawPileCount: number;
  discardTop: Card | null;
  currentColor: Color | null;
  currentPlayerId: string | null;
  direction: 1 | -1;
  pendingDrawCount: number;
  pendingDrawType: 'draw2' | 'wild4' | null;
  lastAction: string | null;
  winnerId: string | null;
  log: string[];
  pendingChallenge: { offenderId: string; offenderName: string; victimId: string } | null;
}
