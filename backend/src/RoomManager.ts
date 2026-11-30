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
  lastActivity: number;
}

const MAX_PLAYERS = 8;
const MAX_ROOMS = 500;
const IDLE_ROOM_MS = 2 * 60 * 60 * 1000;
const MIN_PLAYERS = 2;

export class RoomManager {
  private rooms = new Map<string, Room>();

  createRoom(hostName: string, houseRules: Partial<HouseRules>): { room: Room; playerId: string } | null {
    if (this.rooms.size >= MAX_ROOMS) return null;
    let code = genCode();
    while (this.rooms.has(code)) code = genCode();

    const playerId = nanoid(10);
    const host: Player = { id: playerId, name: hostName, socketId: null, connected: true, hand: [], saidUno: false, isHost: true, token: nanoid(24) };

    const room: Room = {
      code,
      hostId: playerId,
      houseRules: { ...DEFAULT_HOUSE_RULES, ...houseRules },
      players: [host],
      game: null,
      createdAt: Date.now(),
      lastActivity: Date.now(),
    };
    this.rooms.set(code, room);
    return { room, playerId };
  }

  getRoom(code: string): Room | undefined {
    const room = this.rooms.get(code.toUpperCase());
    if (room) room.lastActivity = Date.now();
    return room;
  }

  /** True if this socket already holds a seat somewhere; one socket gets one seat, so a single client can't fill MAX_ROOMS. */
  isSeated(socketId: string): boolean {
    for (const room of this.rooms.values()) {
      if (room.players.some((p) => p.socketId === socketId)) return true;
    }
    return false;
  }

  /** Drop rooms with nobody connected that have been idle for a while, so memory can't grow without bound. */
  sweepIdleRooms() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.players.some((p) => p.connected)) continue;
      if (now - room.lastActivity < IDLE_ROOM_MS) continue;
      room.game?.destroy();
      this.rooms.delete(code);
    }
  }

  joinRoom(code: string, name: string): { ok: true; room: Room; playerId: string } | { ok: false; error: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'Room not found' };
    if (room.game && room.game.status === 'playing') return { ok: false, error: 'Game already in progress' };
    if (room.players.length >= MAX_PLAYERS) return { ok: false, error: 'Room is full' };

    const playerId = nanoid(10);
    const player: Player = { id: playerId, name, socketId: null, connected: true, hand: [], saidUno: false, isHost: false, token: nanoid(24) };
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

  /** Drop players who closed the tab in the lobby; otherwise they'd be dealt a hand and stall the game on their turn. */
  pruneDisconnected(room: Room) {
    if (room.game?.status === 'playing') return;
    room.players = room.players.filter((p) => p.connected);
    if (!room.players.some((p) => p.id === room.hostId) && room.players.length > 0) {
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
