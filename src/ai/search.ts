import { applyMove, getPawnMoves, opponent, shortestPaths, wallAnchors, type GameState, type Move, type Player } from '../engine/game';

export type Difficulty = 'easy' | 'medium' | 'hard';

function evaluate(state: GameState, player: Player, complex: boolean) {
  const rival = opponent(player);
  if (state.result) return state.result.winner === null ? 0 : state.result.winner === player ? 10_000 - state.ply : -10_000 + state.ply;
  const paths = shortestPaths(state);
  let score = (paths[rival] - paths[player]) * 11;
  if (complex) {
    const middle = (side: Player) => 4 - Math.abs(4 - state.pawns[side].col);
    score += (state.remaining[player] - state.remaining[rival]) * 2.1 + (middle(player) - middle(rival)) * 0.55;
    // Con recorridos iguales, favorece al jugador que puede resolver el siguiente tempo.
    score += (paths[rival] % 2 - paths[player] % 2) * 0.45 + (state.turn === player ? 0.35 : -0.35);
  }
  return score;
}

type Candidate = { move: Move; next: GameState; rank: number };

function candidates(state: GameState, limit: number, complex: boolean): Candidate[] {
  const player = state.turn;
  const rival = state.pawns[opponent(player)];
  const options: Candidate[] = getPawnMoves(state).map(move => {
    const next = applyMove(state, move);
    return { move, next, rank: evaluate(next, player, complex) };
  });
  if (state.remaining[player]) {
    const own = state.pawns[player];
    const walls: Candidate[] = [];
    const paths = shortestPaths(state);
    for (const wall of wallAnchors()) {
      // Limita la búsqueda a muros cercanos a alguno de los dos peones.
      const near = Math.min(...[rival, own].map(pawn => Math.abs(pawn.row - wall.row - 0.5) + Math.abs(pawn.col - wall.col - 0.5)));
      if (near > 4) continue;
      const move: Move = { type: 'wall', wall };
      const next = applyMove(state, move);
      if (next === state) continue;
      const nextPaths = shortestPaths(next);
      const slowdown = nextPaths[opponent(player)] - paths[opponent(player)];
      if (slowdown > 0) walls.push({ move, next, rank: evaluate(next, player, complex) + (complex ? slowdown * 1.5 : 0) });
    }
    walls.sort((a, b) => b.rank - a.rank);
    options.push(...walls.slice(0, limit));
  }
  return options.sort((a, b) => b.rank - a.rank);
}

export function chooseMove(state: GameState, difficulty: Difficulty, random = Math.random): Move | null {
  if (state.result) return null;
  const hard = difficulty === 'hard';
  const all = candidates(state, hard ? 8 : 5, hard);
  if (!all.length) return null;
  if (difficulty === 'easy') {
    const weights = all.map(({ move, rank }) => rank > 1000 ? 120 : (move.type === 'pawn' ? 6 : 1) + Math.max(0, 3 - (all[0].rank - rank) / 6));
    let cursor = random() * weights.reduce((sum, value) => sum + value, 0);
    return all.find((_, i) => (cursor -= weights[i]) < 0)?.move ?? all.at(-1)!.move;
  }
  const player = state.turn;
  function search(position: GameState, depth: number, alpha: number, beta: number): number {
    if (!depth || position.result) return evaluate(position, player, hard);
    const choices = candidates(position, hard ? 4 : 3, hard);
    if (!choices.length) return evaluate(position, player, hard);
    const max = position.turn === player;
    let best = max ? -Infinity : Infinity;
    for (const { next } of choices) {
      const score = search(next, depth - 1, alpha, beta);
      if (max) { best = Math.max(best, score); alpha = Math.max(alpha, best); }
      else { best = Math.min(best, score); beta = Math.min(beta, best); }
      if (hard && beta <= alpha) break;
    }
    return best;
  }
  let best = -Infinity;
  let choice = all[0].move;
  for (const { move, next } of all) {
    const score = search(next, hard ? 2 : 1, best, Infinity);
    if (score > best) { best = score; choice = move; }
  }
  return choice;
}
