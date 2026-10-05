import { nanoid } from 'nanoid';
import type { Card, Color, CardValue } from './types.js';

const COLORS: Exclude<Color, 'wild'>[] = ['red', 'yellow', 'green', 'blue'];
const NUMBERS: CardValue[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const ACTIONS: CardValue[] = ['skip', 'reverse', 'draw2'];

function makeCard(color: Color, value: CardValue): Card {
  return { id: nanoid(8), color, value };
}

export function buildStandardDeck(): Card[] {
  const cards: Card[] = [];

  for (const color of COLORS) {
    cards.push(makeCard(color, '0'));
    for (const value of NUMBERS) {
      cards.push(makeCard(color, value));
      cards.push(makeCard(color, value));
    }
    for (const value of ACTIONS) {
      cards.push(makeCard(color, value));
      cards.push(makeCard(color, value));
    }
  }

  for (let i = 0; i < 4; i++) {
    cards.push(makeCard('wild', 'wild'));
    cards.push(makeCard('wild', 'wild4'));
  }

  return cards;
}

export function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
