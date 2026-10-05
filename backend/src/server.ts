import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { RoomManager } from './RoomManager.js';
import type { ClientToServerEvents, ServerToClientEvents, RoomSummary } from './types.js';

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;
const FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5173';

const app = express();
app.use(cors({ origin: FRONTEND_URL }));
app.get('/health', (_req, res) => res.json({ ok: true }));

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: FRONTEND_URL },
});

const rooms = new RoomManager();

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

io.on('connection', (socket) => {
  socket.on('create_room', ({ name, houseRules }, cb) => {
    if (!name?.trim()) return cb({ ok: false, error: 'Name is required' });
    const { room, playerId } = rooms.createRoom(name.trim().slice(0, 20), houseRules ?? {});
    const player = room.players.find((p) => p.id === playerId)!;
    player.socketId = socket.id;
    socket.join(room.code);
    cb({ ok: true, code: room.code, playerId });
    broadcastRoom(room.code);
  });

  socket.on('join_room', ({ code, name }, cb) => {
    if (!name?.trim()) return cb({ ok: false, error: 'Name is required' });
    const result = rooms.joinRoom(code, name.trim().slice(0, 20));
    if (!result.ok) return cb(result);
    const player = result.room.players.find((p) => p.id === result.playerId)!;
    player.socketId = socket.id;
    socket.join(result.room.code);
    cb({ ok: true, playerId: result.playerId });
    broadcastRoom(result.room.code);
  });

  socket.on('rejoin_room', ({ code, playerId }, cb) => {
    const room = rooms.getRoom(code);
    if (!room) return cb({ ok: false, error: 'Room not found' });
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return cb({ ok: false, error: 'Player not found in room' });
    player.connected = true;
    player.socketId = socket.id;
    socket.join(code);
    cb({ ok: true });
    broadcastRoom(code);
    if (room.game) {
      const payload = room.game.getStateForPlayer(playerId);
      socket.emit('game_state', payload);
    }
  });

  socket.on('update_house_rules', ({ code, houseRules }) => {
    const room = rooms.getRoom(code);
    if (!room) return;
    room.houseRules = { ...room.houseRules, ...houseRules };
    broadcastRoom(code);
  });

  socket.on('start_game', ({ code }) => {
    const room = rooms.getRoom(code);
    if (!room) return;
    if (!rooms.canStart(room)) {
      socket.emit('error_message', { message: 'Need 2-8 players to start' });
      return;
    }
    const game = rooms.startGame(room);
    game.onAutoUpdate = () => broadcastGameState(code);
    broadcastRoom(code);
    broadcastGameState(code);
  });

  socket.on('play_card', ({ code, cardId, chosenColor }) => {
    const room = rooms.getRoom(code);
    if (!room?.game) return;
    const playerId = findPlayerIdBySocket(room, socket.id);
    if (!playerId) return;
    const result = room.game.playCard(playerId, cardId, chosenColor);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(code);
  });

  socket.on('draw_card', ({ code }) => {
    const room = rooms.getRoom(code);
    if (!room?.game) return;
    const playerId = findPlayerIdBySocket(room, socket.id);
    if (!playerId) return;
    const result = room.game.draw(playerId);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(code);
  });

  socket.on('pass_turn', ({ code }) => {
    const room = rooms.getRoom(code);
    if (!room?.game) return;
    const playerId = findPlayerIdBySocket(room, socket.id);
    if (!playerId) return;
    const result = room.game.passTurn(playerId);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(code);
  });

  socket.on('call_uno', ({ code }) => {
    const room = rooms.getRoom(code);
    if (!room?.game) return;
    const playerId = findPlayerIdBySocket(room, socket.id);
    if (!playerId) return;
    const result = room.game.callUno(playerId);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(code);
  });

  socket.on('challenge_draw4', ({ code }) => {
    const room = rooms.getRoom(code);
    if (!room?.game) return;
    const playerId = findPlayerIdBySocket(room, socket.id);
    if (!playerId) return;
    const result = room.game.challengeDraw4(playerId);
    if (!result.ok) {
      socket.emit('error_message', { message: result.error });
      return;
    }
    broadcastGameState(code);
  });

  socket.on('leave_room', ({ code }) => {
    const room = rooms.getRoom(code);
    if (!room) return;
    const playerId = findPlayerIdBySocket(room, socket.id);
    if (!playerId) return;
    rooms.leaveRoom(code, playerId);
    socket.leave(code);
    broadcastRoom(code);
  });

  socket.on('disconnect', () => {
    for (const code of socket.rooms) {
      const room = rooms.getRoom(code);
      if (!room) continue;
      const player = room.players.find((p) => p.socketId === socket.id);
      if (player) {
        player.connected = false;
        player.socketId = null;
        broadcastRoom(code);
      }
    }
  });
});

function findPlayerIdBySocket(room: { players: { id: string; socketId: string | null }[] }, socketId: string): string | null {
  return room.players.find((p) => p.socketId === socketId)?.id ?? null;
}

httpServer.listen(PORT, () => {
  console.log(`Uno backend listening on port ${PORT}`);
});
