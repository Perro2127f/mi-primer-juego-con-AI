import { describe, expect, it } from 'vitest';
import { applyMove, createGame, getLegalMoves, getPawnMoves, isGameOver, resolveTimeout, shortestPaths, wallIssue, type GameState, type Move } from '../src/engine/game';

const pawn = (row: number, col: number): Move => ({ type: 'pawn', to: { row, col } });
const adjacent = (walls: GameState['walls'] = []): GameState => ({
  ...createGame(), pawns: [{ row: 4, col: 4 }, { row: 5, col: 4 }], walls,
});

describe('Motor de Linde Nueve', () => {
  it('empieza en columnas centrales, con diez muros y una ruta de ocho pasos por lado', () => {
    const state = createGame();
    expect(state.pawns).toEqual([{ row: 0, col: 4 }, { row: 8, col: 4 }]);
    expect(state.remaining).toEqual([10, 10]);
    expect(shortestPaths(state)).toEqual([8, 8]);
    expect(getLegalMoves(state)).toHaveLength(131);
  });

  it('gana al pisar la fila opuesta y no permite jugadas tras la victoria', () => {
    const state: GameState = { ...createGame(), pawns: [{ row: 7, col: 6 }, { row: 8, col: 4 }] };
    const won = applyMove(state, pawn(8, 6));
    expect(won.result).toEqual({ reason: 'goal', winner: 0 });
    expect(isGameOver(won)).toBe(true);
    expect(getLegalMoves(won)).toEqual([]);
    expect(applyMove(won, pawn(7, 4))).toBe(won);
    expect(state.pawns[0]).toEqual({ row: 7, col: 6 });
  });

  it('salta al peón adyacente por delante, sin pisar su casilla ni habilitar diagonales', () => {
    const state = adjacent();
    expect(getPawnMoves(state)).toContainEqual(pawn(6, 4));
    expect(getPawnMoves(state)).not.toContainEqual(pawn(5, 3));
    expect(applyMove(state, pawn(5, 4))).toBe(state);
    expect(applyMove(state, pawn(6, 4)).pawns[0]).toEqual({ row: 6, col: 4 });
  });

  it('un muro detrás del rival permite las dos diagonales libres', () => {
    const state = adjacent([{ row: 5, col: 4, orientation: 'h' }]);
    const legal = getPawnMoves(state);
    expect(legal).not.toContainEqual(pawn(6, 4));
    expect(legal).toContainEqual(pawn(5, 3));
    expect(legal).toContainEqual(pawn(5, 5));
    const blocked = adjacent([{ row: 5, col: 4, orientation: 'h' }, { row: 4, col: 3, orientation: 'v' }]);
    expect(getPawnMoves(blocked)).not.toContainEqual(pawn(5, 3));
    expect(getPawnMoves(blocked)).toContainEqual(pawn(5, 5));
  });

  it('no salta si hay un muro entre ambos peones', () => {
    const state = adjacent([{ row: 4, col: 4, orientation: 'h' }]);
    expect(getPawnMoves(state)).not.toContainEqual(pawn(6, 4));
    expect(getPawnMoves(state)).not.toContainEqual(pawn(5, 5));
  });

  it('rechaza muros cruzados, repetidos o solapados por un segmento', () => {
    const state = applyMove(createGame(), { type: 'wall', wall: { row: 1, col: 2, orientation: 'h' } });
    expect(state.remaining).toEqual([9, 10]);
    expect(state.turn).toBe(1);
    for (const wall of [
      { row: 1, col: 2, orientation: 'h' },
      { row: 1, col: 3, orientation: 'h' },
      { row: 1, col: 2, orientation: 'v' },
    ] as const) {
      expect(applyMove(state, { type: 'wall', wall })).toBe(state);
    }
    expect(wallIssue(state, { row: 1, col: 4, orientation: 'h' })).toBeNull();
  });

  it('rechaza el último muro de un encierro incluso cuando no cruza ni solapa otros muros', () => {
    const state: GameState = { ...createGame(), pawns: [{ row: 0, col: 1 }, { row: 8, col: 4 }], walls: [{ row: 0, col: 1, orientation: 'v' }] };
    const wall = { row: 0, col: 0, orientation: 'h' } as const;
    expect(shortestPaths(state)[0]).toBe(8);
    expect(wallIssue(state, wall)).toMatch(/camino/);
    expect(applyMove(state, { type: 'wall', wall })).toBe(state);
    expect(getLegalMoves(state)).not.toContainEqual({ type: 'wall', wall });
  });

  it('otorga el incremento solo al jugador que mueve antes de que agote su tiempo', () => {
    const start = createGame({ minutes: 5, incrementSeconds: 3 });
    const next = applyMove(start, pawn(1, 4), 1000);
    expect(next.clock?.remainingMs).toEqual([302_000, 300_000]);
    expect(start.clock?.remainingMs).toEqual([300_000, 300_000]);
    expect(applyMove(start, pawn(1, 4), 300_000).result).toEqual({ reason: 'timeout', winner: 1 });
  });

  it('declara empate por tiempo cuando los dos relojes se agotan', () => {
    const state: GameState = { ...createGame(), clock: { remainingMs: [20, 0], incrementMs: 3000 } };
    const draw = resolveTimeout(state, 20);
    expect(draw.result).toEqual({ reason: 'time-draw', winner: null });
    expect(draw.clock?.remainingMs).toEqual([0, 0]);
    expect(isGameOver(draw)).toBe(true);
  });

  it('gana en la casilla central al jugar blitz', () => {
    const state: GameState = { ...createGame({ variant: 'center' }), pawns: [{ row: 3, col: 4 }, { row: 8, col: 4 }] };
    expect(shortestPaths(state)).toEqual([1, 4]);
    expect(applyMove(state, pawn(4, 4)).result).toEqual({ reason: 'goal', winner: 0 });
  });
});
