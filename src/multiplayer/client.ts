import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectDatabaseEmulator, goOnline, getDatabase, onValue, ref } from 'firebase/database';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { REGION, type ArenaAction, type Match, type Profile, type QueueEntry } from './model';

const env = import.meta.env;
const local = env.VITE_USE_FIREBASE_EMULATORS === 'true';
const config = local ? {
  apiKey: 'demo-linde', projectId: 'demo-linde', databaseURL: 'http://127.0.0.1:9000?ns=demo-linde-default-rtdb',
} : {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};
export const onlineConfigured = Boolean(config.apiKey && config.databaseURL && config.projectId);
let services: ReturnType<typeof setup> | undefined;

function setup() {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const database = getDatabase(app);
  const functions = getFunctions(app, REGION);
  if (local) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(database, '127.0.0.1', 9000);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }
  return { auth, database, call: httpsCallable<ArenaAction, { id?: string; profile?: Profile; waiting?: boolean }>(functions, 'arena') };
}

export async function connect() {
  if (!onlineConfigured) throw new Error('El modo online requiere configurar Firebase.');
  const { auth, database } = services ??= setup();
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  goOnline(database);
  return auth.currentUser!.uid;
}

export async function arena(request: ArenaAction) {
  if (!services) throw new Error('Conéctate para continuar.');
  return (await services.call(request)).data;
}

function watch<T>(path: string, callback: (value: T | null) => void, error?: (error: Error) => void) {
  return onValue(ref(services!.database, path), snap => callback(snap.val() as T | null), error);
}
export const watchMatch = (id: string, callback: (match: Match | null) => void, error: (error: Error) => void) => watch(`matches/${id}`, callback, error);
export const watchQueue = (uid: string, callback: (entry: QueueEntry | null) => void, error: (error: Error) => void) => watch(`queue/entries/${uid}`, callback, error);
export const watchProfile = (uid: string, callback: (profile: Profile | null) => void, error: (error: Error) => void) => watch(`ladder/players/${uid}`, callback, error);
export const watchOffset = (callback: (offset: number | null) => void) => watch('.info/serverTimeOffset', callback);
