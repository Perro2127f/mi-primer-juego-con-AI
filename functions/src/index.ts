import { randomInt, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { applyMove, createGame, isMove, resign, resolveTimeout, type GameState } from '../../src/engine/game';
import { AVATARS, REGION, ROOM_CODE, defaultProfile, elo, playerIn, unpack, type Identity, type Match, type Profile, type QueueEntry } from '../../src/multiplayer/model';

initializeApp(process.env.FIREBASE_DATABASE_EMULATOR_HOST && process.env.GCLOUD_PROJECT === 'demo-linde'
  ? { databaseURL: 'https://demo-linde-default-rtdb.firebaseio.com' }
  : undefined);
const db = () => getDatabase();
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rankedId = /^R-[0-9a-f-]{36}$/;
const profileRef = (uid: string) => db().ref(`ladder/players/${uid}`);
const matchRef = (id: string) => db().ref(`matches/${id}`);
const identity = ({ name, avatar }: Profile): Identity => ({ name, avatar });

interface Ladder { players?: Record<string, Profile>; receipts?: Record<string, [number, number]> }
interface Queue { waiting?: Record<string, string>; entries?: Record<string, QueueEntry> }

async function loadProfile(uid: string): Promise<Profile> {
  return (await profileRef(uid).get()).val() ?? defaultProfile;
}

function makeMatch(first: string, host: Identity, ranked: boolean, increment: boolean, center = false): Match {
  return {
    first, host, ranked,
    state: JSON.stringify(createGame({ variant: center ? 'center' : 'classic', minutes: center ? 3 : 5, incrementSeconds: increment ? 3 : 0 })),
  };
}

async function settle(id: string, match: Match) {
  const result = unpack(match).result;
  if (!match.second || !match.endedAt || !result || match.rating) return;
  const score = result.winner === null ? 0.5 : result.winner === 0 ? 1 : 0;
  const second = match.second;
  const endedAt = match.endedAt;
  const ladder = await db().ref('ladder').transaction((data: Ladder | null) => {
    const current = data ?? {};
    const receipts = current.receipts ?? {};
    if (receipts[id]) return current;
    const players = current.players ?? {};
    const one = players[match.first] ?? defaultProfile;
    const two = players[second] ?? defaultProfile;
    const a = match.ranked ? elo(one.rating, two.rating, score, one.rankedGames) : one.rating;
    const b = match.ranked ? elo(two.rating, one.rating, 1 - score, two.rankedGames) : two.rating;
    const rankedGames = match.ranked ? 1 : 0;
    const history = (player: Profile, rival: string, playerScore: number, delta: number) => Object.fromEntries([
      [id, { id, rival, endedAt, score: playerScore, ranked: match.ranked, delta }],
      ...Object.entries(player.history ?? {}).sort(([, x], [, y]) => y.endedAt - x.endedAt).slice(0, 19),
    ]);
    // Liquida las dos puntuaciones una sola vez, incluso con avisos de fin simultáneos.
    players[match.first] = { ...one, rating: a, rankedGames: one.rankedGames + rankedGames, history: history(one, match.guest!.name, score, a - one.rating) };
    players[second] = { ...two, rating: b, rankedGames: two.rankedGames + rankedGames, history: history(two, match.host.name, 1 - score, b - two.rating) };
    receipts[id] = [a - one.rating, b - two.rating];
    return { players, receipts };
  });
  const rating = ladder.snapshot.child(`receipts/${id}`).val();
  if (rating) await matchRef(id).child('rating').set(rating);
}

async function queueRanked(uid: string, increment: boolean) {
  const queue = db().ref('queue');
  const entry: QueueEntry | null = (await queue.child(`entries/${uid}`).get()).val();
  let finished: string | undefined;
  if (entry?.assignment) {
    const { id } = entry.assignment;
    const old: Match | null = (await matchRef(id).get()).val();
    if (old?.endedAt) {
      await settle(id, old);
      finished = id;
    } else if (old?.turnStartedAt) {
      const live = unpack(old);
      if (resolveTimeout(live, Date.now() - old.turnStartedAt).result) {
        await advance(uid, id, 'expire');
        finished = id;
      }
    }
  }

  const nextId = `R-${randomUUID()}`;
  const key = increment ? 'withIncrement' : 'standard';
  const otherKey = increment ? 'standard' : 'withIncrement';
  const tx = await queue.transaction((data: Queue | null) => {
    const waiting = data?.waiting ?? {};
    const entries = data?.entries ?? {};
    const current = entries[uid];
    if (current?.assignment && current.assignment.id !== finished) return { waiting, entries };
    if (waiting[otherKey] === uid) delete waiting[otherKey];
    const now = Date.now();
    const rival = waiting[key];
    const pending = rival ? entries[rival] : undefined;
    if (rival && rival !== uid && pending && !pending.assignment && pending.until > now) {
      const assignment = { id: nextId, first: rival, second: uid };
      entries[rival] = { until: 0, increment, assignment };
      entries[uid] = { until: 0, increment, assignment };
      delete waiting[key];
    } else {
      if (rival && rival !== uid && pending && !pending.assignment) delete entries[rival];
      entries[uid] = { until: now + 45_000, increment };
      waiting[key] = uid;
    }
    return { waiting, entries };
  });
  const queued = tx.snapshot.child(`entries/${uid}`).val() as QueueEntry;
  if (!queued.assignment) return { waiting: true };
  const { id, first, second } = queued.assignment;
  const [host, guest] = await Promise.all([loadProfile(first), loadProfile(second)]);
  await matchRef(id).transaction((match: Match | null) => match ? undefined : {
    ...makeMatch(first, identity(host), true, queued.increment),
    second, guest: identity(guest), turnStartedAt: Date.now(),
  });
  return { id };
}

async function advance(uid: string, id: string, action: 'move' | 'resign' | 'expire', move?: unknown, ply?: unknown) {
  let failure = new HttpsError('failed-precondition', 'La partida aún no está en juego.');
  const tx = await matchRef(id).transaction((match: Match | null) => {
    // El primer intento puede recibir null antes de leer el estado del servidor.
    if (!match) return null;
    if (playerIn(match, uid) === null) {
      failure = new HttpsError('permission-denied', 'No perteneces a esta partida.');
      return;
    }
    if (!match.second || !match.turnStartedAt) return;
    const state = unpack(match);
    if (state.result) return match;
    const now = Date.now();
    const elapsed = now - match.turnStartedAt;
    const timed = resolveTimeout(state, elapsed);
    let next: GameState;
    if (timed.result) next = timed;
    else if (action === 'expire') return match;
    else if (action === 'resign') next = resign(timed, playerIn(match, uid)!);
    else {
      if (playerIn(match, uid) !== state.turn || ply !== state.ply) {
        failure = new HttpsError('failed-precondition', 'La jugada ya no corresponde al turno actual.');
        return;
      }
      if (!isMove(move)) {
        failure = new HttpsError('invalid-argument', 'Formato de jugada inválido.');
        return;
      }
      next = applyMove(state, move, elapsed);
      if (next === state) {
        failure = new HttpsError('failed-precondition', 'Jugada ilegal.');
        return;
      }
    }
    return { ...match, state: JSON.stringify(next), turnStartedAt: now, ...(next.result ? { endedAt: now } : {}) };
  });
  if (!tx.committed || !tx.snapshot.exists()) throw failure;
  await settle(id, tx.snapshot.val() as Match);
  return { id };
}

export const arena = onCall({ region: REGION, maxInstances: 12 }, async request => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Inicia una sesión anónima.');
  const data = request.data ?? {};
  if (data.action === 'profile') {
    const name = typeof data.name === 'string' ? data.name.trim() : undefined;
    if ((name !== undefined && (!name.length || name.length > 20)) ||
        (data.avatar !== undefined && !AVATARS.includes(data.avatar))) {
      throw new HttpsError('invalid-argument', 'El nombre debe tener entre 1 y 20 caracteres.');
    }
    const tx = await profileRef(uid).transaction((current: Profile | null) => data.initialize === true && current ? current : ({
      ...(current ?? defaultProfile),
      ...(name !== undefined ? { name } : {}),
      ...(data.avatar !== undefined ? { avatar: data.avatar } : {}),
    }));
    return { profile: tx.snapshot.val() };
  }
  if (data.action === 'ranked') return queueRanked(uid, data.increment === true);
  if (data.action === 'unqueue') {
    await db().ref('queue').transaction((data: Queue | null) => {
      if (!data) return null;
      if (!data.entries?.[uid] || data.entries[uid].assignment) return;
      delete data.entries[uid];
      for (const key of Object.keys(data.waiting ?? {})) {
        if (data.waiting![key] === uid) delete data.waiting![key];
      }
      return data;
    });
    return {};
  }
  if (data.action === 'create') {
    const host = identity(await loadProfile(uid));
    for (let attempt = 0; attempt < 10; attempt++) {
      const id = Array.from({ length: 5 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('');
      const tx = await matchRef(id).transaction((match: Match | null) => match ? undefined
        : makeMatch(uid, host, false, data.increment === true, data.variant === 'center'));
      if (tx.committed) return { id };
    }
    throw new HttpsError('resource-exhausted', 'No se pudo generar el código. Inténtalo de nuevo.');
  }

  const id = typeof data.id === 'string' ? data.id : '';
  if (!ROOM_CODE.test(id) && !rankedId.test(id)) throw new HttpsError('invalid-argument', 'Código de sala inválido.');
  if (data.action === 'join' && ROOM_CODE.test(id)) {
    const guest = identity(await loadProfile(uid));
    const tx = await matchRef(id).transaction((match: Match | null) => {
      if (!match) return null;
      if (playerIn(match, uid) !== null) return match;
      if (match.second) return;
      return { ...match, second: uid, guest, turnStartedAt: Date.now() };
    });
    if (!tx.committed || !tx.snapshot.exists()) throw new HttpsError('not-found', 'La sala no existe o está completa.');
    return { id };
  }
  if (data.action === 'close') {
    const tx = await matchRef(id).transaction((match: Match | null) => !match || (match.first === uid && !match.second) ? null : undefined);
    if (!tx.committed) throw new HttpsError('failed-precondition', 'La sala ya no está en espera.');
    return {};
  }
  if (data.action === 'move' || data.action === 'resign' || data.action === 'expire') {
    return advance(uid, id, data.action, data.move, data.ply);
  }
  throw new HttpsError('invalid-argument', 'Acción desconocida.');
});
