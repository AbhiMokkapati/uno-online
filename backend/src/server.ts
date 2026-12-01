import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { RoomManager } from './RoomManager.js';
import { IpLimiter } from './IpLimiter.js';
import type { ClientToServerEvents, ServerToClientEvents, RoomSummary, HouseRules, Color } from './types.js';

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;
const FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5173';

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: FRONTEND_URL }));
app.get('/health', (_req, res) => res.json({ ok: true }));

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: FRONTEND_URL },
  maxHttpBufferSize: 10_000,
});

const rooms = new RoomManager();

const COLORS: Color[] = ['red', 'yellow', 'green', 'blue'];
const HOUSE_RULE_KEYS = ['stacking', 'jumpIn', 'sevenZero', 'drawUntilPlayable', 'challengeWildDraw4'] as const;

function isStr(v: unknown, max: number): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= max;
}

/** Keep only known house-rule keys with boolean values; ignore anything else a client sends. */
function sanitizeHouseRules(input: unknown): Partial<HouseRules> {
  const out: Partial<HouseRules> = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of HOUSE_RULE_KEYS) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === 'boolean') out[key] = v;
  }
  return out;
}

/** Resolve the room and acting player from the socket itself, never from client-supplied ids. */
function getMember(socket: { id: string }, code: unknown) {
  if (!isStr(code, 10)) return null;
  const room = rooms.getRoom(code);
  if (!room) return null;
  const player = room.players.find((p) => p.socketId === socket.id);
  if (!player) return null;
  return { room, player };
}

/** Simple per-socket rate limit so one client can't flood the server with events. */
function allowEvent(state: { count: number; reset: number }): boolean {
  const now = Date.now();
  if (now > state.reset) {
    state.count = 0;
    state.reset = now + 1000;
  }
  return ++state.count <= 30;
}

function roomSummary(code: string): RoomSummary | null {
  const room = rooms.getRoom(code);
  if (!room) return null;
  return {
    code: room.code,
    hostId: room.hostId,
    houseRules: room.houseRules,
    status: room.game?.status ?? 'lobby',
  };
}

function broadcastRoom(code: string) {
  const room = rooms.getRoom(code);
  if (!room) return;
  const summary = roomSummary(code)!;
  io.to(code).emit('room_update', {
    room: summary,
    players: room.players.map((p) => ({ id: p.id, name: p.name, connected: p.connected, isHost: p.isHost, handCount: p.hand.length })),
  });
}

function broadcastGameState(code: string) {
  const room = rooms.getRoom(code);
  if (!room || !room.game) return;
  room.game.syncTurnTimer();
  for (const p of room.players) {
    if (!p.socketId) continue;
    const payload = room.game.getStateForPlayer(p.id);
    io.to(p.socketId).emit('game_state', payload);
  }
  if (room.game.status === 'finished' && room.game.winnerId) {
    const winner = room.players.find((p) => p.id === room.game!.winnerId);
    io.to(code).emit('game_over', { winnerId: room.game.winnerId, winnerName: winner?.name ?? 'Unknown' });
  }
}

/** Connectivity changed mid-game: push fresh state (offline flags) and re-evaluate the skip timer. */
function refreshLiveGame(code: string) {
  const room = rooms.getRoom(code);
  if (room?.game?.status === 'playing') broadcastGameState(code);
}

// With one seat per socket, this caps how many rooms one IP can hold (30 leaves room for a shared office/school NAT).
const ipLimiter = new IpLimiter(30);
io.use((socket, next) => {
  // Render sits behind Cloudflare, which sets this header and overwrites any client-sent value.
  // Without it (local dev) there is no trustworthy client IP, so no limit applies.
  const ip = socket.handshake.headers['cf-connecting-ip'];
  if (typeof ip !== 'string') return next();
  if (!ipLimiter.acquire(ip)) return next(new Error('Too many connections from your network'));
  socket.once('disconnect', () => ipLimiter.release(ip));
  next();
});

io.on('connection', (socket) => {
  const limiter = { count: 0, reset: 0 };
  socket.use((_event, next) => {
    if (allowEvent(limiter)) next();
    else next(new Error('Too many requests'));
  });

  socket.on('create_room', (payload, cb) => {
    if (typeof cb !== 'function') return;
    const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
    if (!name) return cb({ ok: false, error: 'Name is required' });
    if (rooms.isSeated(socket.id)) return cb({ ok: false, error: 'Leave your current room first' });
    const created = rooms.createRoom(name.slice(0, 20), sanitizeHouseRules(payload.houseRules));
    if (!created) return cb({ ok: false, error: 'Server is busy, try again later' });
    const { room, playerId } = created;
    const player = room.players.find((p) => p.id === playerId)!;
    player.socketId = socket.id;
    socket.join(room.code);
    cb({ ok: true, code: room.code, playerId, token: player.token });
    broadcastRoom(room.code);
  });

  socket.on('join_room', (payload, cb) => {
    if (typeof cb !== 'function') return;
    const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
    if (!name) return cb({ ok: false, error: 'Name is required' });
    if (!isStr(payload.code, 10)) return cb({ ok: false, error: 'Room not found' });
    if (rooms.isSeated(socket.id)) return cb({ ok: false, error: 'Leave your current room first' });
    const result = rooms.joinRoom(payload.code, name.slice(0, 20));
    if (!result.ok) return cb(result);
    const player = result.room.players.find((p) => p.id === result.playerId)!;
    player.socketId = socket.id;
    socket.join(result.room.code);
    cb({ ok: true, playerId: result.playerId, token: player.token });
    broadcastRoom(result.room.code);
  });

  socket.on('rejoin_room', (payload, cb) => {
    if (typeof cb !== 'function') return;
    if (!isStr(payload?.code, 10) || !isStr(payload?.playerId, 40) || !isStr(payload?.token, 64)) {
      return cb({ ok: false, error: 'Room not found' });
    }
    const room = rooms.getRoom(payload.code);
    if (!room) return cb({ ok: false, error: 'Room not found' });
    // playerId is public (broadcast to the room); the private token proves it is really this player.
    const player = room.players.find((p) => p.id === payload.playerId && p.token === payload.token);
    if (!player) return cb({ ok: false, error: 'Player not found in room' });
    player.connected = true;
    player.socketId = socket.id;
    socket.join(room.code);
    cb({ ok: true });
    broadcastRoom(room.code);
    refreshLiveGame(room.code);
    if (room.game) {
      socket.emit('game_state', room.game.getStateForPlayer(player.id));
    }
  });

  socket.on('update_house_rules', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m) return;
    if (m.room.hostId !== m.player.id) {
      socket.emit('error_message', { message: 'Only the host can change house rules' });
      return;
    }
    if (m.room.game?.status === 'playing') {
      socket.emit('error_message', { message: 'Rules cannot change during a game' });
      return;
    }
    m.room.houseRules = { ...m.room.houseRules, ...sanitizeHouseRules(payload.houseRules) };
    broadcastRoom(m.room.code);
  });

  socket.on('start_game', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m) return;
    const { room, player } = m;
    if (room.hostId !== player.id) {
      socket.emit('error_message', { message: 'Only the host can start the game' });
      return;
    }
    if (room.game?.status === 'playing') {
      socket.emit('error_message', { message: 'Game already in progress' });
      return;
    }
    rooms.pruneDisconnected(room);
    if (!rooms.canStart(room)) {
      broadcastRoom(room.code);
      socket.emit('error_message', { message: 'Need 2-8 players to start' });
      return;
    }
    room.game?.destroy();
    const game = rooms.startGame(room);
    game.onAutoUpdate = () => broadcastGameState(room.code);
    broadcastRoom(room.code);
    broadcastGameState(room.code);
  });

  socket.on('play_card', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m?.room.game) return;
    if (!isStr(payload.cardId, 40)) return;
    const chosenColor = COLORS.includes(payload.chosenColor as Color) ? payload.chosenColor : undefined;
    const result = m.room.game.playCard(m.player.id, payload.cardId, chosenColor);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(m.room.code);
  });

  socket.on('draw_card', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m?.room.game) return;
    const result = m.room.game.draw(m.player.id);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(m.room.code);
  });

  socket.on('pass_turn', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m?.room.game) return;
    const result = m.room.game.passTurn(m.player.id);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(m.room.code);
  });

  socket.on('call_uno', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m?.room.game) return;
    const result = m.room.game.callUno(m.player.id);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(m.room.code);
  });

  socket.on('challenge_draw4', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m?.room.game) return;
    const result = m.room.game.challengeDraw4(m.player.id);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(m.room.code);
  });

  socket.on('leave_room', (payload) => {
    const m = getMember(socket, payload?.code);
    if (!m) return;
    rooms.leaveRoom(m.room.code, m.player.id);
    socket.leave(m.room.code);
    m.player.socketId = null;
    broadcastRoom(m.room.code);
    refreshLiveGame(m.room.code);
  });

  // 'disconnecting' (not 'disconnect') is the event where socket.rooms is still populated.
  socket.on('disconnecting', () => {
    for (const code of socket.rooms) {
      const room = rooms.getRoom(code);
      if (!room) continue;
      const player = room.players.find((p) => p.socketId === socket.id);
      if (player) {
        player.connected = false;
        player.socketId = null;
        broadcastRoom(code);
        refreshLiveGame(code);
      }
    }
  });
});

setInterval(() => rooms.sweepIdleRooms(), 10 * 60 * 1000).unref();

httpServer.listen(PORT, () => {
  console.log(`Uno backend listening on port ${PORT}`);
});
