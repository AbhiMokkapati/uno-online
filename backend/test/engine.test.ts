import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Game, DISCONNECT_SKIP_MS } from '../src/gameEngine.js';
import { RoomManager } from '../src/RoomManager.js';
import { IpLimiter } from '../src/IpLimiter.js';
import { DEFAULT_HOUSE_RULES } from '../src/types.js';
import type { Card, Color, Player } from '../src/types.js';

let n = 0;
const card = (color: Color, value: Card['value']): Card => ({ id: `c${n++}`, color, value });

function makePlayers(count: number): Player[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i}`, name: `P${i}`, socketId: `s${i}`, connected: true, hand: [], saidUno: false, isHost: i === 0, token: `t${i}`,
  }));
}

/** Build a game in a known state without relying on the random deal. */
function setup(count: number, rules: Partial<typeof DEFAULT_HOUSE_RULES> = {}, top = card('red', '5')) {
  const players = makePlayers(count);
  const game = new Game(players, { ...DEFAULT_HOUSE_RULES, ...rules });
  game.status = 'playing';
  game.discardPile = [top];
  game.currentColor = top.color === 'wild' ? 'red' : top.color;
  game.drawPile = Array.from({ length: 40 }, () => card('blue', '1'));
  game.currentPlayerIndex = 0;
  return { game, players };
}

test('UNO flag does not carry over after drawing back up and returning to one card', () => {
  const { game, players } = setup(3);
  const [a, b] = players;
  a.hand = [card('red', '7'), card('green', '2')];
  b.hand = [card('red', '1'), card('red', '2')];
  // a plays down to one card and calls UNO
  assert.ok(game.playCard('p0', a.hand[0].id).ok);
  assert.ok(game.callUno('p0').ok);
  assert.equal(a.saidUno, true);
  // a later has to draw (no playable card), then plays back down to one card
  game.currentPlayerIndex = 0;
  game.hasDrawnThisTurn = false;
  assert.ok(game.draw('p0').ok);
  assert.equal(a.hand.length, 2);
  a.hand = [card('green', '9'), card('red', '3')];
  game.currentPlayerIndex = 0;
  game.discardPile = [card('red', '5')];
  game.currentColor = 'red';
  assert.ok(game.playCard('p0', a.hand[1].id).ok);
  assert.equal(a.hand.length, 1);
  // a never called UNO this time, so another player must be able to catch them
  const res = game.callUno('p1');
  assert.ok(res.ok, 'second UNO catch should succeed');
  assert.equal((res as { penalized?: string }).penalized, 'p0');
});

test('wild draw 4 challenge is available to the player who drew, not the player after them', () => {
  const { game } = setup(3);
  game.players[0].hand = [card('red', '2'), card('wild', 'wild4'), card('green', '1')]; // has red => illegal +4
  assert.ok(game.playCard('p0', game.players[0].hand[1].id, 'blue').ok);
  // p1 was forced to draw 4; turn has moved on to p2
  assert.equal(game.currentPlayer.id, 'p2');
  assert.equal(game.players[1].hand.length, 4);
  const wrong = game.challengeDraw4('p2');
  assert.equal(wrong.ok, false, 'player after the victim must not be able to challenge');
  const res = game.challengeDraw4('p1');
  assert.ok(res.ok && res.success, 'victim challenge against an illegal +4 should succeed');
});

test('successful challenge: offender draws 4, victim keeps no penalty cards and plays next', () => {
  const { game } = setup(3);
  game.players[0].hand = [card('red', '2'), card('wild', 'wild4'), card('green', '1')];
  game.playCard('p0', game.players[0].hand[1].id, 'blue');
  game.challengeDraw4('p1');
  assert.equal(game.players[1].hand.length, 0, 'victim returns the 4 drawn cards');
  assert.equal(game.players[0].hand.length, 2 + 4);
  assert.equal(game.currentPlayer.id, 'p1');
});

test('failed challenge: victim draws 2 more and the turn is not skipped again', () => {
  const { game } = setup(3);
  game.players[0].hand = [card('green', '1'), card('wild', 'wild4'), card('yellow', '3')]; // no red => legal +4
  game.playCard('p0', game.players[0].hand[1].id, 'blue');
  assert.equal(game.currentPlayer.id, 'p2');
  const res = game.challengeDraw4('p1');
  assert.ok(res.ok && !res.success);
  assert.equal(game.players[1].hand.length, 6);
  assert.equal(game.currentPlayer.id, 'p2', 'turn must stay with the player after the victim');
});

test('challenge judges legality against the colour in force, even when the previous top card was a wild', () => {
  const { game } = setup(3, {}, card('wild', 'wild'));
  game.currentColor = 'red';
  game.players[0].hand = [card('red', '2'), card('wild', 'wild4'), card('green', '1')];
  game.playCard('p0', game.players[0].hand[1].id, 'blue');
  const res = game.challengeDraw4('p1');
  assert.ok(res.ok && res.success, 'offender held a red card while red was in force');
});

test('challenge window closes once the next player acts', () => {
  const { game } = setup(3);
  game.players[0].hand = [card('red', '2'), card('wild', 'wild4'), card('green', '1')];
  game.playCard('p0', game.players[0].hand[1].id, 'blue');
  assert.ok(game.draw('p2').ok);
  assert.equal(game.challengeDraw4('p1').ok, false);
});

test('lobby ghosts: disconnected players are dropped before a game starts', () => {
  const rooms = new RoomManager();
  const { room } = rooms.createRoom('Host', {})!;
  const joined = rooms.joinRoom(room.code, 'Ghost');
  assert.ok(joined.ok);
  const ghost = room.players.find((p) => p.name === 'Ghost')!;
  ghost.connected = false;
  rooms.pruneDisconnected(room);
  assert.equal(room.players.length, 1);
  assert.equal(rooms.canStart(room), false);
});

// --- skip-on-disconnect ---------------------------------------------------

function withFakeTimers(fn: () => void) {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    fn();
  } finally {
    mock.timers.reset();
  }
}

test('offline player on their turn is skipped after the grace period', () => {
  withFakeTimers(() => {
    const { game, players } = setup(3);
    players[0].connected = false;
    game.syncTurnTimer();
    mock.timers.tick(DISCONNECT_SKIP_MS - 1);
    assert.equal(game.currentPlayer.id, 'p0', 'still waiting inside the grace period');
    mock.timers.tick(1);
    assert.equal(game.currentPlayer.id, 'p1');
    assert.equal(players[0].hand.length, 0, 'no penalty cards for being offline');
  });
});

test('reconnecting inside the grace period cancels the skip', () => {
  withFakeTimers(() => {
    const { game, players } = setup(3);
    players[0].connected = false;
    game.syncTurnTimer();
    mock.timers.tick(DISCONNECT_SKIP_MS - 1000);
    players[0].connected = true;
    game.syncTurnTimer();
    mock.timers.tick(DISCONNECT_SKIP_MS);
    assert.equal(game.currentPlayer.id, 'p0');
  });
});

test('repeated syncs do not push the skip deadline back', () => {
  withFakeTimers(() => {
    const { game, players } = setup(3);
    players[0].connected = false;
    game.syncTurnTimer();
    mock.timers.tick(DISCONNECT_SKIP_MS - 1000);
    game.syncTurnTimer();
    mock.timers.tick(1000);
    assert.equal(game.currentPlayer.id, 'p1');
  });
});

test('consecutive offline players are each skipped in turn', () => {
  withFakeTimers(() => {
    const { game, players } = setup(4);
    players[0].connected = false;
    players[1].connected = false;
    game.syncTurnTimer();
    mock.timers.tick(DISCONNECT_SKIP_MS);
    assert.equal(game.currentPlayer.id, 'p1');
    mock.timers.tick(DISCONNECT_SKIP_MS);
    assert.equal(game.currentPlayer.id, 'p2');
  });
});

test('a pending +2 still lands on an offline player when they are skipped', () => {
  withFakeTimers(() => {
    const { game, players } = setup(3, { stacking: true });
    game.pendingDrawCount = 2;
    game.pendingDrawType = 'draw2';
    players[0].connected = false;
    game.syncTurnTimer();
    mock.timers.tick(DISCONNECT_SKIP_MS);
    assert.equal(players[0].hand.length, 2);
    assert.equal(game.pendingDrawCount, 0);
    assert.equal(game.currentPlayer.id, 'p1');
  });
});

test('no skip timer runs when every player is offline', () => {
  withFakeTimers(() => {
    const { game, players } = setup(2);
    players.forEach((p) => (p.connected = false));
    game.syncTurnTimer();
    mock.timers.tick(DISCONNECT_SKIP_MS * 5);
    assert.equal(game.currentPlayer.id, 'p0');
  });
});

// --- resource limits ------------------------------------------------------

test('a socket holds at most one seat, and is free again after leaving', () => {
  const rooms = new RoomManager();
  assert.equal(rooms.isSeated('sock'), false);
  const { room, playerId } = rooms.createRoom('Host', {})!;
  room.players[0].socketId = 'sock';
  assert.equal(rooms.isSeated('sock'), true, 'server must refuse a second create/join from this socket');
  assert.equal(rooms.isSeated('other'), false);
  rooms.leaveRoom(room.code, playerId);
  assert.equal(rooms.isSeated('sock'), false);
});

test('IP limiter refuses connections past the cap and frees a slot on release', () => {
  const limiter = new IpLimiter(2);
  assert.ok(limiter.acquire('1.1.1.1'));
  assert.ok(limiter.acquire('1.1.1.1'));
  assert.equal(limiter.acquire('1.1.1.1'), false);
  assert.ok(limiter.acquire('2.2.2.2'), 'other IPs are unaffected');
  limiter.release('1.1.1.1');
  assert.ok(limiter.acquire('1.1.1.1'));
});
