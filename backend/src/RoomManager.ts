import { customAlphabet, nanoid } from 'nanoid';
import { Game } from './gameEngine.js';
import { DEFAULT_HOUSE_RULES } from './types.js';
import type { HouseRules, Player } from './types.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const genCode = customAlphabet(CODE_ALPHABET, 5);

export interface Room {
  code: string;
  hostId: string;
  houseRules: HouseRules;
  players: Player[];
  game: Game | null;
  createdAt: number;
}

const MAX_PLAYERS = 8;
const MIN_PLAYERS = 2;

export class RoomManager {
  private rooms = new Map<string, Room>();

  createRoom(hostName: string, houseRules: Partial<HouseRules>): { room: Room; playerId: string } {
    let code = genCode();
    while (this.rooms.has(code)) code = genCode();

    const playerId = nanoid(10);
    const host: Player = { id: playerId, name: hostName, socketId: null, connected: true, hand: [], saidUno: false, isHost: true };

    const room: Room = {
      code,
      hostId: playerId,
      houseRules: { ...DEFAULT_HOUSE_RULES, ...houseRules },
      players: [host],
      game: null,
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    return { room, playerId };
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  joinRoom(code: string, name: string): { ok: true; room: Room; playerId: string } | { ok: false; error: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Room not found' };
    if (room.game && room.game.status === 'playing') return { ok: false, error: 'Game already in progress' };
    if (room.players.length >= MAX_PLAYERS) return { ok: false, error: 'Room is full' };

    const playerId = nanoid(10);
    const player: Player = { id: playerId, name, socketId: null, connected: true, hand: [], saidUno: false, isHost: false };
    room.players.push(player);
    return { ok: true, room, playerId };
  }

  leaveRoom(code: string, playerId: string) {
    const room = this.getRoom(code);
    if (!room) return;
    if (room.game && room.game.status === 'playing') {
      const p = room.players.find((pl) => pl.id === playerId);
      if (p) p.connected = false;
      return;
    }
    room.players = room.players.filter((p) => p.id !== playerId);
    if (room.players.length === 0) {
      room.game?.destroy();
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === playerId) {
      room.hostId = room.players[0].id;
      room.players[0].isHost = true;
    }
  }

  canStart(room: Room): boolean {
    return room.players.length >= MIN_PLAYERS && room.players.length <= MAX_PLAYERS;
  }

  startGame(room: Room): Game {
    const game = new Game(room.players, room.houseRules);
    game.start();
    room.game = game;
    return game;
  }
}
