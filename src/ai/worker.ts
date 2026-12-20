import { chooseMove, type Difficulty } from './search';
import type { GameState } from '../engine/game';

self.onmessage = ({ data }: MessageEvent<{ state: GameState; difficulty: Difficulty }>) => {
  self.postMessage(chooseMove(data.state, data.difficulty));
};
