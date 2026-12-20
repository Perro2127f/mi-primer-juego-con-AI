import type { GameState, Player, Variant } from '../engine/game';

export const REGION = 'us-central1';
export const ROOM_CODE = /^[A-HJ-NP-Z2-9]{5}$/;
export const AVATARS = ['sun', 'moon', 'spark', 'diamond'] as const;
export type Avatar = typeof AVATARS[number];

export interface HistoryEntry {
  id: string;
  rival: string;
  endedAt: number;
  score: number;
  ranked: boolean;
  delta: number;
}

export interface Profile {
  name: string;
  avatar: Avatar;
  rating: number;
  rankedGames: number;
  history?: Record<string, HistoryEntry>;
}

export type Identity = Pick<Profile, 'name' | 'avatar'>;
export interface Match {
  first: string;
  second?: string;
  host: Identity;
  guest?: Identity;
  ranked: boolean;
  state: string;
  turnStartedAt?: number;
  endedAt?: number;
  rating?: readonly [number, number];
}

export interface QueueEntry {
  until: number;
  increment: boolean;
  assignment?: { id: string; first: string; second: string };
}

export const defaultProfile: Profile = { name: 'Explorador', avatar: 'sun', rating: 1200, rankedGames: 0 };
export const playerIn = (match: Match, uid: string): Player | null => match.first === uid ? 0 : match.second === uid ? 1 : null;
export const unpack = (match: Match): GameState => JSON.parse(match.state) as GameState;

export type ArenaAction =
  | { action: 'profile'; name?: string; avatar?: Avatar; initialize?: boolean }
  | { action: 'create'; increment: boolean; variant: Variant }
  | { action: 'join'; id: string }
  | { action: 'ranked'; increment: boolean }
  | { action: 'unqueue' }
  | { action: 'move'; id: string; ply: number; move: import('../engine/game').Move }
  | { action: 'expire' | 'resign' | 'close'; id: string };

export function elo(rating: number, rival: number, score: number, rankedGames: number) {
  const expected = 1 / (1 + 10 ** ((rival - rating) / 400));
  const k = rankedGames < 20 ? 16 : 32;
  return Math.max(0, Math.round(rating + k * (score - expected)));
}
