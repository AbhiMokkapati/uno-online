import type { Card, Color, GameState, HouseRules, PlayerPublic, RoomSummary } from './types';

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

export interface ServerToClientEvents {
  room_update: (payload: { room: RoomSummary; players: PlayerPublic[] }) => void;
  game_state: (payload: { state: GameState; yourHand: Card[] }) => void;
  error_message: (payload: { message: string }) => void;
  game_over: (payload: { winnerId: string; winnerName: string }) => void;
}
