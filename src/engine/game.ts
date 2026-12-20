export const SIZE = 9;
export const INITIAL_WALLS = 10;

export type Player = 0 | 1;
export type Pair<T> = readonly [T, T];
export type Cell = Readonly<{ row: number; col: number }>;
export type Orientation = 'h' | 'v';
export type Wall = Readonly<{ row: number; col: number; orientation: Orientation }>;
export type Move = { type: 'pawn'; to: Cell } | { type: 'wall'; wall: Wall };
export type Variant = 'classic' | 'center';
export type GameResult =
  | { reason: 'goal' | 'timeout' | 'resign'; winner: Player }
  | { reason: 'time-draw'; winner: null };

export interface GameState {
  readonly pawns: Pair<Cell>;
  readonly walls: readonly Wall[];
  readonly remaining: Pair<number>;
  readonly turn: Player;
  readonly ply: number;
  readonly variant: Variant;
  readonly clock: { readonly remainingMs: Pair<number>; readonly incrementMs: number } | null;
  readonly result: GameResult | null;
  readonly lastMove: Move | null;
}

export interface GameOptions {
  variant?: Variant;
  minutes?: number;
  incrementSeconds?: number;
}

export function createGame({ variant = 'classic', minutes = 0, incrementSeconds = 0 }: GameOptions = {}): GameState {
  return {
    pawns: [{ row: 0, col: 4 }, { row: 8, col: 4 }],
    walls: [],
    remaining: [INITIAL_WALLS, INITIAL_WALLS],
    turn: 0,
    ply: 0,
    variant,
    clock: minutes > 0 ? { remainingMs: [minutes * 60_000, minutes * 60_000], incrementMs: incrementSeconds * 1_000 } : null,
    result: null,
    lastMove: null,
  };
}

export const opponent = (player: Player): Player => player === 0 ? 1 : 0;
export const equalCell = (a: Cell, b: Cell) => a.row === b.row && a.col === b.col;
export const isGameOver = (state: GameState) => state.result !== null;
const index = (row: number, col: number) => row * SIZE + col;
const inside = (row: number, col: number) => row >= 0 && row < SIZE && col >= 0 && col < SIZE;
const steps = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

function atGoal(variant: Variant, player: Player, row: number, col: number) {
  return variant === 'center' ? row === 4 && col === 4 : row === (player === 0 ? 8 : 0);
}

// Cada bit representa un paso ortogonal bloqueado entre dos celdas.
function edges(walls: readonly Wall[]) {
  const blocked = new Uint8Array(SIZE * SIZE);
  for (const { row, col, orientation } of walls) {
    for (let i = 0; i < 2; i++) {
      if (orientation === 'h') {
        blocked[index(row, col + i)] |= 1 << 1;
        blocked[index(row + 1, col + i)] |= 1 << 0;
      } else {
        blocked[index(row + i, col)] |= 1 << 3;
        blocked[index(row + i, col + 1)] |= 1 << 2;
      }
    }
  }
  return blocked;
}

function distance(state: GameState, player: Player, blocked: Uint8Array): number {
  // La conectividad depende de los muros; el peón rival nunca sella un camino.
  const queue = new Uint8Array(SIZE * SIZE);
  const visited = new Uint8Array(SIZE * SIZE);
  const start = state.pawns[player];
  queue[0] = index(start.row, start.col);
  visited[queue[0]] = 1;
  let tail = 1;
  for (let head = 0; head < tail; head++) {
    const current = queue[head];
    const row = Math.floor(current / SIZE);
    const col = current % SIZE;
    if (atGoal(state.variant, player, row, col)) return visited[current] - 1;
    for (let d = 0; d < steps.length; d++) {
      const [dr, dc] = steps[d];
      const next = index(row + dr, col + dc);
      if (!inside(row + dr, col + dc) || visited[next] || (blocked[current] & (1 << d))) continue;
      visited[next] = visited[current] + 1;
      queue[tail++] = next;
    }
  }
  return Infinity;
}

export function shortestPaths(state: GameState): Pair<number> {
  const blocked = edges(state.walls);
  return [distance(state, 0, blocked), distance(state, 1, blocked)];
}

export function getPawnMoves(state: GameState): Move[] {
  if (isGameOver(state)) return [];
  const pawn = state.pawns[state.turn];
  const rival = state.pawns[opponent(state.turn)];
  const blocked = edges(state.walls);
  const moves: Move[] = [];
  for (let d = 0; d < steps.length; d++) {
    if (blocked[index(pawn.row, pawn.col)] & (1 << d)) continue;
    const [dr, dc] = steps[d];
    const next = { row: pawn.row + dr, col: pawn.col + dc };
    if (!inside(next.row, next.col)) continue;
    if (!equalCell(next, rival)) {
      moves.push({ type: 'pawn', to: next });
      continue;
    }
    const behind = { row: rival.row + dr, col: rival.col + dc };
    const rivalEdges = blocked[index(rival.row, rival.col)];
    if (!(rivalEdges & (1 << d))) {
      if (inside(behind.row, behind.col)) moves.push({ type: 'pawn', to: behind });
      continue;
    }
    // Una pared tras el rival habilita las dos salidas laterales que estén libres.
    for (const side of d < 2 ? [2, 3] : [0, 1]) {
      const [sideR, sideC] = steps[side];
      const to = { row: rival.row + sideR, col: rival.col + sideC };
      if (inside(to.row, to.col) && !(rivalEdges & (1 << side))) moves.push({ type: 'pawn', to });
    }
  }
  return moves;
}

export function wallIssue(state: GameState, wall: Wall): string | null {
  if (isGameOver(state)) return 'La partida terminó.';
  if (!state.remaining[state.turn]) return 'Ya no te quedan muros.';
  if (!Number.isInteger(wall.row) || !Number.isInteger(wall.col) ||
      !inside(wall.row, wall.col) || wall.row === SIZE - 1 || wall.col === SIZE - 1 ||
      (wall.orientation !== 'h' && wall.orientation !== 'v')) return 'Fuera del tablero.';
  for (const other of state.walls) {
    if (other.orientation !== wall.orientation) {
      if (equalCell(other, wall)) return 'Los muros no pueden cruzarse.';
    } else if ((wall.orientation === 'h' && wall.row === other.row && Math.abs(wall.col - other.col) <= 1) ||
               (wall.orientation === 'v' && wall.col === other.col && Math.abs(wall.row - other.row) <= 1)) {
      return 'El muro se solapa con otro.';
    }
  }
  const blocked = edges([...state.walls, wall]);
  return Number.isFinite(distance(state, 0, blocked)) && Number.isFinite(distance(state, 1, blocked))
    ? null : 'Ambos jugadores necesitan un camino a su meta.';
}

export function* wallAnchors(): Generator<Wall> {
  for (let row = 0; row < SIZE - 1; row++) {
    for (let col = 0; col < SIZE - 1; col++) {
      yield { row, col, orientation: 'h' };
      yield { row, col, orientation: 'v' };
    }
  }
}

export function getLegalMoves(state: GameState): Move[] {
  const moves = getPawnMoves(state);
  if (!isGameOver(state) && state.remaining[state.turn]) {
    for (const wall of wallAnchors()) {
      if (!wallIssue(state, wall)) moves.push({ type: 'wall', wall });
    }
  }
  return moves;
}

export function resolveTimeout(state: GameState, elapsedMs: number): GameState {
  if (!state.clock || state.result) return state;
  const times: [number, number] = [...state.clock.remainingMs];
  times[state.turn] = Math.max(0, times[state.turn] - (Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0));
  const result: GameResult | null = times[0] === 0 && times[1] === 0
    ? { reason: 'time-draw', winner: null }
    : times[0] === 0 || times[1] === 0 ? { reason: 'timeout', winner: times[0] === 0 ? 1 : 0 } : null;
  return { ...state, clock: { ...state.clock, remainingMs: times }, result };
}

export function resign(state: GameState, player: Player): GameState {
  return state.result ? state : { ...state, result: { reason: 'resign', winner: opponent(player) } };
}

export function isMove(value: unknown): value is Move {
  if (!value || typeof value !== 'object') return false;
  const move = value as { type?: unknown; to?: unknown; wall?: unknown };
  const target = move.type === 'pawn' ? move.to : move.type === 'wall' ? move.wall : null;
  if (!target || typeof target !== 'object') return false;
  const { row, col, orientation } = target as { row?: unknown; col?: unknown; orientation?: unknown };
  return typeof row === 'number' && typeof col === 'number' && Number.isInteger(row) && Number.isInteger(col)
    && (move.type === 'pawn' || orientation === 'h' || orientation === 'v');
}

// Devuelve el mismo estado para una jugada ilegal; el reloj solo se consolida al aceptar.
export function applyMove(state: GameState, move: Move, elapsedMs = 0): GameState {
  if (isGameOver(state) || !isMove(move)) return state;
  const timed = resolveTimeout(state, elapsedMs);
  if (timed.result) return timed;
  const player = state.turn;
  const pawns: [Cell, Cell] = [...state.pawns];
  const remaining: [number, number] = [...state.remaining];
  let walls = state.walls;
  let result: GameResult | null = null;
  let lastMove: Move;
  if (move.type === 'pawn') {
    if (!getPawnMoves(state).some(candidate => candidate.type === 'pawn' && equalCell(candidate.to, move.to))) return state;
    const { row, col } = move.to;
    pawns[player] = { row, col };
    lastMove = { type: 'pawn', to: pawns[player] };
    if (atGoal(state.variant, player, row, col)) result = { reason: 'goal', winner: player };
  } else {
    if (wallIssue(state, move.wall)) return state;
    const { row, col, orientation } = move.wall;
    const wall = { row, col, orientation };
    remaining[player]--;
    walls = [...walls, wall];
    lastMove = { type: 'wall', wall };
  }
  let clock = timed.clock;
  if (clock) {
    const times: [number, number] = [...clock.remainingMs];
    times[player] += clock.incrementMs;
    clock = { ...clock, remainingMs: times };
  }
  return { pawns, walls, remaining, turn: opponent(player), ply: state.ply + 1, variant: state.variant, clock, result, lastMove };
}
