import { expect, it } from 'vitest';
import { chooseMove } from '../src/ai/search';
import { applyMove, createGame, getLegalMoves, type GameState } from '../src/engine/game';
import { elo } from '../src/multiplayer/model';

it('la IA fácil elige una jugada legal con un generador reproducible', () => {
  const state = createGame();
  expect(getLegalMoves(state)).toContainEqual(chooseMove(state, 'easy', () => 0.7));
});
it.each(['medium', 'hard'] as const)('la IA %s aprovecha una victoria inmediata', level => {
  const state: GameState = { ...createGame(), turn: 1, pawns: [{ row: 0, col: 4 }, { row: 1, col: 6 }] };
  const move = chooseMove(state, level);
  expect(move).not.toBeNull();
  expect(applyMove(state, move!).result).toEqual({ reason: 'goal', winner: 1 });
});
it('calcula ELO con factores 16 y 32, y equipara las puntuaciones en un empate desigual', () => {
  expect(elo(1200, 1200, 1, 0)).toBe(1208);
  expect(elo(1200, 1200, 0, 20)).toBe(1184);
  expect(elo(1400, 1200, 0.5, 20)).toBeLessThan(1400);
  expect(elo(1200, 1400, 0.5, 20)).toBeGreaterThan(1200);
});
