import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, get, getDatabase, goOffline, onValue, ref, set } from 'firebase/database';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const projectId = 'demo-linde';
const endpoint = 'http://127.0.0.1';
const clients = [];
const databases = [];
async function client(name) {
  const app = initializeApp({ apiKey: projectId, projectId, databaseURL: `https://${projectId}-default-rtdb.firebaseio.com` }, name);
  clients.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `${endpoint}:9099`, { disableWarnings: true });
  const { user } = await signInAnonymously(auth);
  const database = getDatabase(app);
  databases.push(database);
  connectDatabaseEmulator(database, '127.0.0.1', 9000);
  const functions = getFunctions(app, 'us-central1');
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  const invoke = httpsCallable(functions, 'arena');
  const call = async (action, values = {}) => (await invoke({ action, ...values })).data;
  await call('profile', { name, avatar: 'sun' });
  return { uid: user.uid, database, call };
}

const read = async (client, path) => (await get(ref(client.database, path))).val();
const move = (row, col) => ({ type: 'pawn', to: { row, col } });

function waitFor(client, path, check) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop(); reject(new Error(`Sin actualización: ${path}`)); }, 10_000);
    const stop = onValue(ref(client.database, path), snapshot => {
      const value = snapshot.val();
      if (value && check(value)) { clearTimeout(timer); stop(); resolve(value); }
    }, error => { clearTimeout(timer); reject(error); });
  });
}

try {
  const [host, guest, outsider] = await Promise.all(['Sole', 'Luna', 'Rombo'].map(client));
  const { id } = await host.call('create', { increment: true });
  assert.match(id, /^[A-HJ-NP-Z2-9]{5}$/);
  const path = `matches/${id}`;
  await assert.rejects(read(outsider, path), /Permission denied/i);
  await assert.rejects(set(ref(host.database, `${path}/turnStartedAt`), 1), /permission.denied/i);
  await assert.rejects(read(guest, `ladder/players/${host.uid}`), /Permission denied/i);
  const live = waitFor(host, path, match => match.second === guest.uid);
  await guest.call('join', { id });
  assert.equal(JSON.parse((await live).state).clock.incrementMs, 3000);
  await assert.rejects(guest.call('move', { id, ply: 0, move: move(7, 4) }), /turno/);
  await assert.rejects(host.call('move', { id, ply: 0, move: move(8, 4) }), /ilegal/i);
  const updated = waitFor(guest, path, match => JSON.parse(match.state).ply === 1);
  await host.call('move', { id, ply: 0, move: move(1, 4) });
  const after = JSON.parse((await updated).state);
  assert.deepEqual(after.pawns[0], { row: 1, col: 4 });
  assert.equal(after.turn, 1);
  await assert.rejects(host.call('move', { id, ply: 0, move: move(1, 4) }), /turno/);
  assert.equal((await host.call('expire', { id })).id, id);
  await guest.call('resign', { id });
  assert.deepEqual((await read(host, path)).rating, [0, 0]);

  const waitingRoom = await host.call('create', { variant: 'center' });
  await host.call('close', waitingRoom);
  await assert.rejects(guest.call('join', waitingRoom), /no existe/i);

  const initial = await host.call('ranked', { increment: false });
  assert.equal(initial.waiting, true);
  assert.equal((await guest.call('ranked', { increment: true })).waiting, true);
  const assignment = waitFor(host, `queue/entries/${host.uid}`, entry => entry.assignment);
  const ranked = await guest.call('ranked', { increment: false });
  assert.equal((await assignment).assignment.id, ranked.id);
  assert.equal((await host.call('ranked', { increment: false })).id, ranked.id);
  const rankedPath = `matches/${ranked.id}`;
  await Promise.all([guest.call('resign', ranked), host.call('expire', ranked)]);
  const completed = await waitFor(guest, rankedPath, match => match.rating);
  assert.deepEqual(completed.rating, [8, -8]);
  const profile = await read(host, `ladder/players/${host.uid}`);
  assert.equal(profile.rating, 1208);
  assert.equal(profile.rankedGames, 1);
  assert.equal(profile.history[ranked.id].score, 1);
  assert.equal(profile.history[id].ranked, false);

  // Solo el entorno de prueba adelanta el reloj del servidor para verificar el vencimiento.
  const timeout = await host.call('create');
  await guest.call('join', timeout);
  const anchored = await fetch(`${endpoint}:9000/matches/${timeout.id}/turnStartedAt.json?ns=demo-linde-default-rtdb`, {
    method: 'PUT', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: String(Date.now() - 301_000),
  });
  assert.equal(anchored.ok, true);
  await guest.call('expire', timeout);
  assert.deepEqual(JSON.parse((await read(guest, `matches/${timeout.id}`)).state).result, { reason: 'timeout', winner: 1 });
  console.log('Firebase: sala privada, RTDB en vivo, permisos, reloj, cola rankeada y ELO verificados.');
} finally {
  databases.forEach(database => goOffline(database));
  await Promise.all(clients.map(app => deleteApp(app)));
}

// El SDK de autenticación puede conservar temporizadores aunque se hayan cerrado las conexiones.
process.exit(0);
