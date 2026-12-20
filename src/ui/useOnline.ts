import { useEffect, useRef, useState } from 'react';
import { arena, connect, onlineConfigured, watchMatch, watchOffset, watchProfile, watchQueue } from '../multiplayer/client';
import type { ArenaAction, Identity, Match, Profile } from '../multiplayer/model';

export function useOnline(enabled: boolean, identity: Identity) {
  const firstIdentity = useRef(identity);
  const [uid, setUid] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [id, setId] = useState(() => localStorage.getItem('linde.match') ?? '');
  const [match, setMatch] = useState<Match | null>(null);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const [pending, setPending] = useState(false);
  const [queueing, setQueueing] = useState<boolean | null>(null);
  const waitingRequest = useRef(false);

  useEffect(() => { firstIdentity.current = identity; }, [identity]);

  useEffect(() => {
    if (!enabled || !onlineConfigured) return;
    let live = true;
    connect().then(async value => {
      const { name, avatar } = firstIdentity.current;
      await arena({ action: 'profile', name, avatar, initialize: true });
      if (live) setUid(value);
    })
      .catch((cause: Error) => { if (live) setError(cause.message); });
    return () => { live = false; };
  }, [enabled]);

  useEffect(() => {
    if (!uid) return;
    const stop = watchProfile(uid, setProfile, cause => setError(cause.message));
    const stopOffset = watchOffset(value => setOffset(value ?? 0));
    return () => { stop(); stopOffset(); };
  }, [uid]);

  useEffect(() => {
    if (id && uid) return watchMatch(id, setMatch, () => {
      setMatch(null);
      setId('');
      localStorage.removeItem('linde.match');
      setError('No se pudo recuperar la sala. Puedes crear otra o entrar con un código.');
    });
  }, [id, uid]);

  function open(next: string) {
    setMatch(null);
    setId(next);
    localStorage.setItem('linde.match', next);
  }

  function forget() {
    setError('');
    setMatch(null);
    setId('');
    localStorage.removeItem('linde.match');
  }

  async function call(action: ArenaAction, openMatch = false) {
    if (waitingRequest.current) return;
    waitingRequest.current = true;
    setError('');
    setPending(true);
    try {
      const response = await arena(action);
      if (openMatch && response.id) open(response.id);
      return response;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo completar la acción.');
    } finally {
      waitingRequest.current = false;
      setPending(false);
    }
  }

  useEffect(() => {
    if (!uid || queueing === null) return;
    let live = true;
    let working = false;
    async function refresh() {
      if (!live || working) return;
      working = true;
      try {
        const response = await arena({ action: 'ranked', increment: queueing! });
        if (live && response.id) {
          open(response.id);
          setQueueing(null);
        }
      } catch (cause) {
        if (live) {
          setError(cause instanceof Error ? cause.message : 'No se pudo buscar rival.');
          setQueueing(null);
        }
      } finally {
        working = false;
      }
    }
    void refresh();
    const stop = watchQueue(uid, entry => { if (entry?.assignment) void refresh(); }, cause => setError(cause.message));
    const timer = window.setInterval(refresh, 12_000);
    return () => { live = false; stop(); window.clearInterval(timer); };
  }, [queueing, uid]);

  async function cancelQueue() {
    setQueueing(null);
    await call({ action: 'unqueue' });
  }

  return { uid, profile, match, id, error, offset, pending, queueing, setQueueing, call, forget, cancelQueue };
}
