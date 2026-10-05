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
  stacking: boolean;        // stack +2 on +2, +4 on +4 (same value only)
  jumpIn: boolean;          // play an identical card out of turn
  sevenZero: boolean;       // 7 = swap hands, 0 = rotate all hands
  drawUntilPlayable: boolean; // keep drawing until a playable card instead of drawing one and passing
  challengeWildDraw4: boolean; // allow challenging a wild draw 4 as illegal
}

export const DEFAULT_HOUSE_RULES: HouseRules = {
  stacking: false,
  jumpIn: false,
  sevenZero: false,
  drawUntilPlayable: false,
  challengeWildDraw4: true,
};

export interface Player {
  id: string;
  name: string;
  socketId: string | null;
  connected: boolean;
  hand: Card[];
  saidUno: boolean;
  isHost: boolean;
  /** Private reconnect credential; never sent to other clients. */
  token: string;
}

export type GameStatus = 'lobby' | 'playing' | 'finished';

export interface GamePlayerView {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  saidUno: boolean;
  handCount: number;
  hand: Card[]; // populated only for the recipient; empty for other players
}

export interface GameState {
  status: GameStatus;
  players: GamePlayerView[];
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

export interface RoomSummary {
  code: string;
  hostId: string;
  houseRules: HouseRules;
  status: GameStatus;
}

// Client -> Server events
export interface ClientToServerEvents {
  create_room: (payload: { name: string; houseRules: Partial<HouseRules> }, cb: (res: { ok: true; code: string; playerId: string; token: string } | { ok: false; error: string }) => void) => void;
  join_room: (payload: { code: string; name: string }, cb: (res: { ok: true; playerId: string; token: string } | { ok: false; error: string }) => void) => void;
  rejoin_room: (payload: { code: string; playerId: string; token: string }, cb: (res: { ok: true } | { ok: false; error: string }) => void) => void;
  update_house_rules: (payload: { code: string; houseRules: Partial<HouseRules> }) => void;
  start_game: (payload: { code: string }) => void;
  play_card: (payload: { code: string; cardId: string; chosenColor?: Color }) => void;
  draw_card: (payload: { code: string }) => void;
  pass_turn: (payload: { code: string }) => void;
  call_uno: (payload: { code: string }) => void;
  challenge_draw4: (payload: { code: string }) => void;
  leave_room: (payload: { code: string }) => void;
}

// Server -> Client events
export interface ServerToClientEvents {
  room_update: (payload: { room: RoomSummary; players: { id: string; name: string; connected: boolean; isHost: boolean; handCount: number }[] }) => void;
  game_state: (payload: { state: GameState; yourHand: Card[] }) => void;
  error_message: (payload: { message: string }) => void;
  game_over: (payload: { winnerId: string; winnerName: string }) => void;
}
