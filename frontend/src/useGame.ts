import { useCallback, useEffect, useRef, useState } from 'react';
import { socket } from './socket';
import type { Card, Color, GameState, HouseRules, PlayerPublic, RoomSummary } from './types';

const STORAGE_KEY = 'uno-session';

interface StoredSession {
  code: string;
  playerId: string;
  token: string;
  name: string;
}

function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

function saveSession(s: StoredSession | null) {
  if (!s) sessionStorage.removeItem(STORAGE_KEY);
  else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

export type Phase = 'home' | 'lobby' | 'game';

export function useGame() {
  const [phase, setPhase] = useState<Phase>('home');
  const [code, setCode] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [players, setPlayers] = useState<PlayerPublic[]>([]);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [yourHand, setYourHand] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [winner, setWinner] = useState<{ winnerId: string; winnerName: string } | null>(null);
  const nameRef = useRef<string>('');
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  useEffect(() => {
    const onRoomUpdate = (payload: { room: RoomSummary; players: PlayerPublic[] }) => {
      setRoom(payload.room);
      setPlayers(payload.players);
      setPhase((prev) => (prev === 'home' ? 'lobby' : prev === 'lobby' && payload.room.status === 'lobby' ? 'lobby' : prev));
    };
    const onGameState = (payload: { state: GameState; yourHand: Card[] }) => {
      setGameState(payload.state);
      setYourHand(payload.yourHand);
      setPhase('game');
      if (payload.state.status !== 'finished') setWinner(null);
    };
    const onError = (payload: { message: string }) => {
      setError(payload.message);
      window.setTimeout(() => setError((cur) => (cur === payload.message ? null : cur)), 4000);
    };
    const onGameOver = (payload: { winnerId: string; winnerName: string }) => {
      setWinner(payload);
    };

    socket.on('room_update', onRoomUpdate);
    socket.on('game_state', onGameState);
    socket.on('error_message', onError);
    socket.on('game_over', onGameOver);

    // Re-attach this tab to its seat on every (re)connect: after a network blip or a backend restart the
    // server forgets which socket belongs to the player, so a one-time rejoin on mount isn't enough.
    const tryRejoin = () => {
      const stored = loadSession();
      if (!stored) return;
      socket.emit('rejoin_room', { code: stored.code, playerId: stored.playerId, token: stored.token }, (res: { ok: boolean; error?: string }) => {
        if (res.ok) {
          setCode(stored.code);
          setPlayerId(stored.playerId);
          nameRef.current = stored.name;
          setPhase((prev) => (prev === 'home' ? 'lobby' : prev));
        } else {
          saveSession(null);
          setCode(null);
          setPlayerId(null);
          setRoom(null);
          setPlayers([]);
          setGameState(null);
          setYourHand([]);
          setPhase('home');
        }
      });
    };
    socket.on('connect', tryRejoin);
    if (socket.connected) tryRejoin();

    return () => {
      socket.off('connect', tryRejoin);
      socket.off('room_update', onRoomUpdate);
      socket.off('game_state', onGameState);
      socket.off('error_message', onError);
      socket.off('game_over', onGameOver);
    };
  }, []);

  const createRoom = useCallback((name: string, houseRules: Partial<HouseRules>) => {
    nameRef.current = name;
    socket.emit('create_room', { name, houseRules }, (res) => {
      if (res.ok) {
        setCode(res.code);
        setPlayerId(res.playerId);
        saveSession({ code: res.code, playerId: res.playerId, token: res.token, name });
        setPhase('lobby');
      } else {
        setError(res.error);
      }
    });
  }, []);

  const joinRoom = useCallback((joinCode: string, name: string) => {
    nameRef.current = name;
    const upper = joinCode.trim().toUpperCase();
    socket.emit('join_room', { code: upper, name }, (res) => {
      if (res.ok) {
        setCode(upper);
        setPlayerId(res.playerId);
        saveSession({ code: upper, playerId: res.playerId, token: res.token, name });
        setPhase('lobby');
      } else {
        setError(res.error);
      }
    });
  }, []);

  const updateHouseRules = useCallback(
    (houseRules: Partial<HouseRules>) => {
      if (!code) return;
      socket.emit('update_house_rules', { code, houseRules });
    },
    [code],
  );

  const startGame = useCallback(() => {
    if (!code) return;
    socket.emit('start_game', { code });
  }, [code]);

  const playCard = useCallback(
    (cardId: string, chosenColor?: Color) => {
      if (!code) return;
      socket.emit('play_card', { code, cardId, chosenColor });
    },
    [code],
  );

  const drawCard = useCallback(() => {
    if (!code) return;
    socket.emit('draw_card', { code });
  }, [code]);

  const passTurn = useCallback(() => {
    if (!code) return;
    socket.emit('pass_turn', { code });
  }, [code]);

  const callUno = useCallback(() => {
    if (!code) return;
    socket.emit('call_uno', { code });
  }, [code]);

  const challengeDraw4 = useCallback(() => {
    if (!code) return;
    socket.emit('challenge_draw4', { code });
  }, [code]);

  const leaveRoom = useCallback(() => {
    if (code) socket.emit('leave_room', { code });
    saveSession(null);
    setCode(null);
    setPlayerId(null);
    setRoom(null);
    setPlayers([]);
    setGameState(null);
    setYourHand([]);
    setWinner(null);
    setPhase('home');
  }, [code]);

  return {
    phase,
    connected,
    code,
    playerId,
    room,
    players,
    gameState,
    yourHand,
    error,
    winner,
    createRoom,
    joinRoom,
    updateHouseRules,
    startGame,
    playCard,
    drawCard,
    passTurn,
    callUno,
    challengeDraw4,
    leaveRoom,
  };
}
