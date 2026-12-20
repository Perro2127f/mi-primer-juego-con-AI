import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { applyMove, createGame, getPawnMoves, resign, resolveTimeout, wallIssue, type GameState, type Move, type Orientation, type Player, type Variant, type Wall } from '../engine/game';
import { type Difficulty } from '../ai/search';
import { onlineConfigured } from '../multiplayer/client';
import { AVATARS, defaultProfile, playerIn, unpack, type Avatar, type Identity } from '../multiplayer/model';
import { playSound, unlockAudio } from './audio';
import { Board, cellName } from './Board';
import { Icon } from './Icon';
import { useOnline } from './useOnline';

type Mode = 'local' | 'ai' | 'online';
type ModalName = 'rules' | 'settings' | 'new' | 'ai' | 'result' | 'resign';
interface Settings { sound: boolean; increment: boolean; variant: Variant; name: string; avatar: Avatar }
const defaults: Settings = { sound: true, increment: false, variant: 'classic', name: 'Explorador', avatar: 'sun' };
const levels: Record<Difficulty, string> = { easy: 'Fácil', medium: 'Medio', hard: 'Difícil' };
const modes = [
  { id: 'local', icon: 'local', title: 'Duelo local', caption: 'Un tablero, dos personas' },
  { id: 'ai', icon: 'cpu', title: 'Práctica vs IA', caption: 'Tres niveles de dificultad' },
  { id: 'online', icon: 'online', title: 'Multijugador', caption: 'Salas privadas y ELO' },
] as const;

function readSettings(): Settings {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem('linde.settings') ?? '{}') }; }
  catch { return defaults; }
}
function localGame(settings: Settings) {
  return createGame({ variant: settings.variant, minutes: settings.variant === 'center' ? 3 : 0, incrementSeconds: settings.increment ? 3 : 0 });
}
function formatTime(value: number) {
  const seconds = Math.ceil(value / 1000);
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
function titleFor(move: Move) {
  return move.type === 'pawn' ? `Peón a ${cellName(move.to.row, move.to.col)}`
    : `Muro ${move.wall.orientation === 'h' ? 'horizontal' : 'vertical'} en ${cellName(move.wall.row, move.wall.col)}`;
}
function Button({ icon, children, onClick, primary, disabled, type = 'button' }: {
  icon?: string; children: ReactNode; onClick?: () => void; primary?: boolean; disabled?: boolean; type?: 'button' | 'submit';
}) {
  return <button type={type} className={`button${primary ? ' primary' : ''}`} onClick={onClick} disabled={disabled}>{icon && <Icon name={icon} size={17} />}{children}</button>;
}
function Overlay({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog-body">
      <div className="dialog-head"><h2 id="dialog-title">{title}</h2><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button></div>
      {children}
    </div>
  </dialog>;
}
function PlayerCard({ player, identity, active, count, time, subtitle }: {
  player: Player; identity: Identity; active: boolean; count: number; time?: number; subtitle: string;
}) {
  return <section className={`player-card side-${player}${active ? ' current' : ''}`}>
    <div className="player-top"><div className="avatar"><Icon name={identity.avatar} size={21} /></div>
      <div className="player-id"><strong>{identity.name}</strong><span>{subtitle}</span></div>
      {active && <span className="turn-tag"><i /> TURNO</span>}
    </div>
    <div className="player-stats">
      <div><span className="tiny-label">MUROS</span><div className="wall-meter" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < count ? 'filled' : ''} />)}</div></div>
      <strong className="wall-number" aria-label={`${count} muros restantes`}>{count}<small>/10</small></strong>
    </div>
    {time !== undefined && <div className={`player-clock${time <= 15_000 ? ' low' : ''}`}><Icon name="clock" size={15} /><strong>{formatTime(time)}</strong></div>}
  </section>;
}

export function App() {
  const [settings, setSettings] = useState(readSettings);
  const [mode, setMode] = useState<Mode>('local');
  const [local, setLocal] = useState(() => localGame(readSettings()));
  const [generation, setGeneration] = useState(0);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [tool, setTool] = useState<'pawn' | 'wall'>('pawn');
  const [orientation, setOrientation] = useState<Orientation>('h');
  const [wall, setWall] = useState<Wall | null>(null);
  const [modal, setModal] = useState<ModalName | null>(null);
  const [clockStart, setClockStart] = useState(() => Date.now());
  const [now, setNow] = useState(clockStart);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [variantChoice, setVariantChoice] = useState<Variant>(settings.variant);
  const [levelChoice, setLevelChoice] = useState<Difficulty>(difficulty);
  const [profileDraft, setProfileDraft] = useState(settings);
  const [lobbyIncrement, setLobbyIncrement] = useState(settings.increment);
  const [hasConnected, setHasConnected] = useState(false);
  const [resultSeen, setResultSeen] = useState('');
  const [setupError, setSetupError] = useState('');
  const expireTry = useRef(0);
  const audioEvent = useRef('');

  const online = useOnline(mode === 'online' || hasConnected, settings);
  const server = online.match;
  const realtime = useMemo(() => server ? unpack(server) : null, [server]);
  const state = mode === 'online' && realtime ? realtime : local;
  const onlinePlayer = server ? playerIn(server, online.uid) : null;
  const liveOnline = mode === 'online' && Boolean(server?.second);
  const elapsed = mode === 'online' ? Math.max(0, now + online.offset - (server?.turnStartedAt ?? now + online.offset)) : Math.max(0, now - clockStart);
  const clockView = useMemo(() => resolveTimeout(state, elapsed), [state, elapsed]);
  const identities: [Identity, Identity] = mode === 'online' && server
    ? [server.host, server.guest ?? { name: 'Rival', avatar: 'moon' }]
    : mode === 'ai' ? [{ name: 'Tú', avatar: settings.avatar }, { name: 'IA de Linde', avatar: 'spark' }]
      : [{ name: 'Jugador 1', avatar: 'sun' }, { name: 'Jugador 2', avatar: 'moon' }];
  const interactive = !clockView.result && (mode === 'online' ? liveOnline && onlinePlayer === state.turn && !online.pending : mode !== 'ai' || state.turn === 0);
  const boardVisible = mode !== 'online' || liveOnline;
  const viewKey = mode === 'online' ? online.id : `${mode}-${generation}`;
  const resultKey = state.result && boardVisible ? viewKey : '';
  const selectedIssue = wall ? wallIssue(state, wall) : null;
  const playerLabel = identities[state.turn].name;

  useEffect(() => { localStorage.setItem('linde.settings', JSON.stringify(settings)); }, [settings]);
  useEffect(() => { if (online.uid) setHasConnected(true); }, [online.uid]);
  useEffect(() => {
    if (mode === 'online') return;
    if (!state.clock || state.result) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [mode, state.clock, state.result]);
  useEffect(() => {
    if (!liveOnline || !state.clock || (state.result && server?.rating)) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(timer);
  }, [liveOnline, state.clock, state.result, server?.rating]);

  useEffect(() => {
    if (mode !== 'online' && clockView.result && !state.result) setLocal(clockView);
    if (liveOnline && !online.pending && ((!state.result && clockView.result) || (state.result && !server?.rating))
        && now - expireTry.current >= 2_000) {
      expireTry.current = now;
      void online.call({ action: 'expire', id: online.id });
    }
  }, [mode, liveOnline, clockView, state.result, server?.rating, now, online.pending, online.id, online.call]);

  useEffect(() => {
    if (!boardVisible) return;
    const token = `${viewKey}:${state.ply}:${state.result?.reason ?? ''}`;
    if (audioEvent.current !== token) {
      if (settings.sound && state.result?.winner != null) playSound('win');
      else if (settings.sound && !state.result && state.lastMove) playSound(state.lastMove.type);
      audioEvent.current = token;
    }
  }, [state, viewKey, boardVisible, settings.sound]);

  useEffect(() => {
    if (mode !== 'ai' || local.turn !== 1 || local.result) return;
    const worker = new Worker(new URL('../ai/worker.ts', import.meta.url), { type: 'module' });
    let timer = 0;
    const started = Date.now();
    const complete = (move: Move | null) => {
      timer = window.setTimeout(() => {
        if (!move) return;
        const at = Date.now();
        setLocal(current => current === local ? applyMove(current, move, at - clockStart) : current);
        setNow(at);
        setClockStart(at);
      }, Math.max(0, 320 - (Date.now() - started)));
    };
    worker.onmessage = ({ data }: MessageEvent<Move | null>) => complete(data);
    worker.onerror = event => { event.preventDefault(); complete(getPawnMoves(local)[0] ?? null); };
    worker.postMessage({ state: local, difficulty });
    return () => { clearTimeout(timer); worker.terminate(); };
  }, [mode, local, difficulty, clockStart]);

  function switchTool(next: 'pawn' | 'wall') {
    setTool(next); setWall(null);
  }
  function play(move: Move) {
    if (!interactive) return;
    if (mode === 'online') {
      void online.call({ action: 'move', id: online.id, ply: state.ply, move });
    } else {
      const at = Date.now();
      const next = applyMove(local, move, at - clockStart);
      if (next === local) return;
      setLocal(next);
      setClockStart(at);
      setNow(at);
    }
    switchTool('pawn');
  }
  function openSetup(target: 'new' | 'ai') {
    setVariantChoice(settings.variant);
    setLevelChoice(difficulty);
    setModal(target);
  }
  function start(next: Mode) {
    if (next === 'online') { online.forget(); return; }
    if (online.queueing !== null) void online.cancelQueue();
    setMode(next);
    setLocal(localGame({ ...settings, variant: variantChoice }));
    setDifficulty(levelChoice);
    setClockStart(Date.now());
    setNow(Date.now());
    setGeneration(value => value + 1);
    switchTool('pawn');
    setModal(null);
  }
  function selectMode(next: Mode) {
    if (next === 'ai' && mode !== 'ai') { openSetup('ai'); return; }
    if (next === mode) return;
    if (online.queueing !== null) void online.cancelQueue();
    if (next === 'local') {
      setLocal(localGame(settings));
      setClockStart(Date.now());
      setNow(Date.now());
      setGeneration(value => value + 1);
    }
    setMode(next);
    switchTool('pawn');
  }
  function rotate() {
    const next = orientation === 'h' ? 'v' : 'h';
    setOrientation(next);
    if (wall) setWall({ ...wall, orientation: next });
  }
  function openSettings() {
    setProfileDraft({ ...settings, name: online.profile?.name ?? settings.name, avatar: online.profile?.avatar ?? settings.avatar });
    setSetupError('');
    setModal('settings');
  }
  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    const name = profileDraft.name.trim();
    if (!name) { setSetupError('Escribe un nombre para tu perfil.'); return; }
    if (online.uid) {
      const response = await online.call({ action: 'profile', name, avatar: profileDraft.avatar });
      if (!response) { setSetupError('No se pudo guardar el perfil online. Vuelve a intentarlo.'); return; }
    }
    setSettings({ ...profileDraft, name });
    setLobbyIncrement(profileDraft.increment);
    setModal(null);
  }
  const showResult = modal === 'result' || Boolean(resultKey && resultSeen !== resultKey && modal === null);
  function closeResult() { setResultSeen(resultKey); setModal(null); }
  const winner = state.result?.winner;
  const wonHere = winner === 0 && mode === 'ai' || mode === 'online' && winner === onlinePlayer;
  const resultTitle = winner == null ? 'Empate' : wonHere ? 'Ganaste' : `Ganó ${identities[winner].name}`;
  const gameName = mode === 'local' ? 'Duelo local' : mode === 'ai' ? 'Práctica vs IA' : liveOnline ? server?.ranked ? 'Duelo rankeado' : 'Sala privada' : 'Multijugador';
  const hint = !interactive ? mode === 'ai' && !state.result ? 'La IA está pensando…' : state.result ? 'La partida ha terminado.' : 'Esperando la jugada del rival.'
    : tool === 'pawn' ? 'Selecciona una casilla marcada para mover tu peón.' : wall ? selectedIssue ?? 'Previsualización lista. Confirma para colocar el muro.' : 'Selecciona o arrastra sobre un espacio entre casillas.';
  const profile = online.profile ?? defaultProfile;
  const history = Object.values(profile.history ?? {}).sort((a, b) => b.endedAt - a.endedAt);
  const rankingDelta = onlinePlayer !== null ? server?.rating?.[onlinePlayer] : undefined;

  return <div className="site" onPointerDown={unlockAudio} onKeyDown={unlockAudio}>
    <header className="header">
      <div className="header-inner">
        <a className="brand" href="./" aria-label="Inicio de Linde Nueve"><img src="/linde.svg" width="38" height="38" alt="" /><span>LINDE<span className="brand-second">NUEVE</span><small>JUEGO DE ESTRATEGIA</small></span></a>
        <div className="header-mark"><span /> LA ESTRATEGIA TRAZA EL CAMINO</div>
        <div className="header-actions">
          <button className="header-button" aria-label="Cómo jugar" onClick={() => setModal('rules')}><Icon name="rules" size={17} /><span>Cómo jugar</span></button>
          <button className="icon-button" aria-label={settings.sound ? 'Silenciar' : 'Activar sonido'} aria-pressed={!settings.sound} onClick={() => setSettings({ ...settings, sound: !settings.sound })}><Icon name={settings.sound ? 'sound' : 'mute'} size={18} /></button>
          <button className="icon-button" aria-label="Ajustes" onClick={openSettings}><Icon name="settings" size={18} /></button>
        </div>
      </div>
    </header>
    <main className="shell">
      <aside className="navigation" aria-label="Modos de juego">
        <div className="nav-heading"><span className="nav-index">01</span><span>MODOS DE JUEGO</span></div>
        <nav>{modes.map(item => <button type="button" key={item.id} className={`nav-item${mode === item.id ? ' selected' : ''}`} aria-current={mode === item.id ? 'page' : undefined} onClick={() => selectMode(item.id)}>
          <span className="nav-icon"><Icon name={item.icon} size={19} /></span><span><strong>{item.title}</strong><small>{item.caption}</small></span>
          {mode === item.id && <span className="nav-active-dot" />}
        </button>)}</nav>
        <div className="nav-tip">
          <span className="tip-art" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>
          <div className="tiny-label">LA META</div>
          <p>Llega al otro extremo. Cada muro cambia el camino.</p>
          <button type="button" onClick={() => setModal('rules')}>Ver reglas <Icon name="arrow" size={14} /></button>
        </div>
      </aside>
      <div className="main-area">
        <div className="hero">
          <div><div className="eyebrow"><span /> ARENA DE JUEGO <b>/</b> {mode === 'local' ? '01' : mode === 'ai' ? '02' : '03'}</div>
            <h1>{gameName}<em>.</em></h1>
            <p>{mode === 'local' ? 'Dos jugadores. Un tablero. Encuentra tu camino.' : mode === 'ai' ? 'Pon a prueba tus rutas contra la IA de Linde.' : 'Invita a un rival o compite por subir tu ELO.'}</p></div>
          {mode !== 'online' && <Button icon="plus" onClick={() => openSetup(mode === 'ai' ? 'ai' : 'new')}>Nueva partida</Button>}
        </div>
        {boardVisible ? <div className="play-layout">
          <section className="table-card" aria-label="Zona de partida">
            <div className="table-head"><div className="table-label"><Icon name="grid" size={17} /> TABLERO <span>09 × 09</span></div><div className="variant-tag"><i /> {state.variant === 'center' ? 'BLITZ · CENTRO' : 'MODO CLÁSICO'}</div></div>
            <div className={`mobile-status side-${state.turn}`}><span>{state.result ? 'Partida terminada' : `Turno: ${playerLabel}`}</span>{clockView.clock && <strong>{formatTime(clockView.clock.remainingMs[state.turn])}</strong>}</div>
            <Board key={viewKey} state={state} interactive={interactive} tool={tool} orientation={orientation} selected={wall} onSelect={setWall} onMove={play} />
            <div className="table-controls">
              <div className="tool-group" aria-label="Acciones del turno">
                <button type="button" className={tool === 'pawn' ? 'chosen' : ''} aria-pressed={tool === 'pawn'} disabled={!interactive} onClick={() => switchTool('pawn')}><Icon name="pawn" size={17} /> Mover peón</button>
                <button type="button" className={tool === 'wall' ? 'chosen' : ''} aria-pressed={tool === 'wall'} disabled={!interactive || !state.remaining[state.turn]} onClick={() => switchTool('wall')}><Icon name="wall" size={17} /> Colocar muro</button>
              </div>
              {tool === 'wall' && interactive && <div className="wall-actions">
                <button type="button" className="icon-button" aria-label={`Rotar muro. Orientación ${orientation === 'h' ? 'horizontal' : 'vertical'}`} title="Rotar muro" onClick={rotate}><Icon name="rotate" size={17} /></button>
                <Button primary disabled={!wall || Boolean(selectedIssue)} icon="check" onClick={() => wall && play({ type: 'wall', wall })}>Confirmar muro</Button>
              </div>}
            </div>
            <p className={`table-hint${selectedIssue ? ' invalid-text' : ''}`} aria-live="polite">{hint}</p>
            {online.error && mode === 'online' && <p className="table-hint invalid-text" role="alert">{online.error}</p>}
          </section>
          <aside className="match-panel" aria-label="Estado de partida">
            <div className="match-heading"><span><i /> EN PARTIDA</span><small>{String(Math.floor(state.ply / 2) + 1).padStart(2, '0')} / RONDA</small></div>
            <PlayerCard player={0} identity={identities[0]} count={state.remaining[0]} active={!state.result && state.turn === 0} time={clockView.clock?.remainingMs[0]} subtitle={state.variant === 'center' ? 'Meta: centro' : 'Meta: fila 9'} />
            <div className="versus"><i /><span>VS</span><i /></div>
            <PlayerCard player={1} identity={identities[1]} count={state.remaining[1]} active={!state.result && state.turn === 1} time={clockView.clock?.remainingMs[1]} subtitle={mode === 'ai' ? `Nivel ${levels[difficulty].toLowerCase()}` : state.variant === 'center' ? 'Meta: centro' : 'Meta: fila 1'} />
            <div className="match-info"><div><Icon name="clock" size={16} /><span>Tiempo</span><strong>{state.clock ? `${state.variant === 'center' ? '3' : '5'} min${state.clock.incrementMs ? ' + 3 s' : ''}` : 'Sin límite'}</strong></div>
              <div><Icon name="flag" size={16} /><span>Objetivo</span><strong>{state.variant === 'center' ? 'Centro' : 'Fila opuesta'}</strong></div>
              {state.lastMove && <div><Icon name={state.lastMove.type === 'wall' ? 'wall' : 'pawn'} size={16} /><span>Última</span><strong>{titleFor(state.lastMove)}</strong></div>}
              {mode === 'online' && server && !server.ranked && <div><Icon name="copy" size={16} /><span>Código</span><strong>{online.id}</strong></div>}
            </div>
            {state.result ? <Button icon="trophy" onClick={() => setModal('result')}>Ver resultado</Button>
              : (state.ply > 0 || liveOnline) && <button type="button" className="text-button resign" onClick={() => setModal('resign')}><Icon name="flag" size={15} /> Rendirse</button>}
          </aside>
        </div> : <section className="lobby">
          {!onlineConfigured ? <div className="lobby-card"><Icon name="online" size={27} /><h2>Conexión online</h2><p>Configura Firebase para crear salas y jugar partidas rankeadas. El duelo local y la práctica están disponibles.</p></div>
            : online.id ? <div className="lobby-card waiting"><Icon name="online" size={27} /><h2>{server ? 'La sala está abierta' : 'Conectando con la sala…'}</h2>
              {server && <><p>Comparte este código con la persona que va a jugar contigo.</p><div className="room-code">{online.id}</div><div className="form-actions">
                <Button icon="copy" onClick={() => void navigator.clipboard.writeText(online.id).then(() => setCopied(true)).catch(() => setCopied(false))}>{copied ? 'Copiado' : 'Copiar código'}</Button>
                <Button disabled={online.pending} onClick={async () => { if (await online.call({ action: 'close', id: online.id })) { online.forget(); setCopied(false); } }}>Cerrar sala</Button>
              </div></>}
            </div> : <>
              <div className="lobby-card"><div className="lobby-symbol"><Icon name="trophy" size={24} /></div><div className="tiny-label">COMPETICIÓN</div><h2>Partida rankeada</h2><p>Busca un rival al instante. El resultado actualiza tu ELO.</p>
                {online.queueing === null ? <Button primary icon="arrow" disabled={!online.uid || online.pending} onClick={() => online.setQueueing(lobbyIncrement)}>Buscar rival</Button> :
                  <div className="queue-status"><p role="status">Buscando rival…</p><Button onClick={() => void online.cancelQueue()}>Cancelar búsqueda</Button></div>}
              </div>
              <div className="lobby-card"><div className="lobby-symbol"><Icon name="online" size={24} /></div><div className="tiny-label">INVITA A ALGUIEN</div><h2>Sala privada</h2><p>Crea una sala o entra con un código de cinco caracteres.</p>
                <Button icon="plus" disabled={!online.uid || online.pending || online.queueing !== null} onClick={() => void online.call({ action: 'create', increment: lobbyIncrement, variant: settings.variant }, true)}>Crear sala</Button>
                <form className="join-form" onSubmit={event => { event.preventDefault(); void online.call({ action: 'join', id: code.trim().toUpperCase() }, true); }}>
                  <input aria-label="Código de sala" placeholder="CÓDIGO" maxLength={5} value={code} onChange={event => setCode(event.target.value.toUpperCase())} required />
                  <Button type="submit" disabled={!online.uid || online.pending || code.trim().length !== 5 || online.queueing !== null}>Entrar</Button>
                </form>
              </div>
              <div className="lobby-card lobby-options">
                <label className="check-line"><input type="checkbox" checked={lobbyIncrement} disabled={online.queueing !== null} onChange={event => setLobbyIncrement(event.target.checked)} /> Incremento de 3 s por jugada</label>
                <span><Icon name="clock" size={16} /> 5 min por jugador</span>
                {!online.uid && !online.error && <p role="status">Conectando con Firebase…</p>}
              </div>
            </>}
          {online.error && <p className="invalid-text lobby-error" role="alert">{online.error}</p>}
          <section className="lobby-card profile">
            <div className="profile-title"><div className="avatar"><Icon name={online.profile?.avatar ?? settings.avatar} /></div><div><div className="tiny-label">TU PERFIL</div><h2>{online.profile?.name ?? settings.name}</h2></div></div>
            <div className="elo"><strong>{profile.rating}</strong><span>ELO</span></div><Button icon="settings" onClick={openSettings}>Editar perfil</Button>
            <div className="history"><div className="tiny-label">HISTORIAL</div>{history.length ? <ul>{history.map(item => <li key={item.id}><span>{item.score === 1 ? 'Victoria' : item.score === 0 ? 'Derrota' : 'Empate'} · {item.rival}</span><span>{item.ranked ? `${item.delta >= 0 ? '+' : ''}${item.delta} ELO` : 'Privada'}</span></li>)}</ul> : <p>Aún no hay partidas online en tu historial.</p>}</div>
          </section>
        </section>}
      </div>
    </main>
    <footer className="footer"><span><i /> LINDE NUEVE <b>/</b> DUELO DE ESTRATEGIA</span><span>81 CASILLAS <b>·</b> 20 MUROS <b>·</b> 1 CAMINO</span></footer>
    {modal === 'rules' && <Overlay title="Cómo jugar" onClose={() => setModal(null)}>
      <ol className="rules-list"><li><strong>Encuentra la salida.</strong> Gana quien llegue primero al extremo opuesto. En blitz, la meta es la casilla central.</li>
        <li><strong>Elige una acción por turno.</strong> Mueve el peón una casilla ortogonal o coloca un muro de dos segmentos.</li>
        <li><strong>Salta al rival.</strong> Si está junto a ti y el paso está libre, salta en línea recta. Si hay un muro detrás del rival, puedes salir por una de sus diagonales libres.</li>
        <li><strong>Deja una ruta abierta.</strong> Los muros no se cruzan ni comparten segmentos. Ambos peones siempre deben poder llegar a su meta.</li>
        <li><strong>Vigila el reloj.</strong> Si se acaba tu tiempo, gana el rival. Si ambos relojes están a cero al resolver el tiempo, hay empate.</li></ol>
      <Button primary onClick={() => setModal(null)}>Entendido</Button>
    </Overlay>}
    {modal === 'settings' && <Overlay title="Ajustes" onClose={() => setModal(null)}>
      <form className="settings-form" onSubmit={saveSettings}>
        <label>Nombre de jugador<input value={profileDraft.name} onChange={event => setProfileDraft({ ...profileDraft, name: event.target.value })} maxLength={20} required /></label>
        <fieldset><legend>Avatar</legend><div className="avatar-list">{AVATARS.map((avatar, i) => <button type="button" key={avatar} aria-label={['Sol', 'Luna', 'Destello', 'Rombo'][i]} aria-pressed={profileDraft.avatar === avatar} className={`icon-button${profileDraft.avatar === avatar ? ' chosen' : ''}`} onClick={() => setProfileDraft({ ...profileDraft, avatar })}><Icon name={avatar} /></button>)}</div></fieldset>
        <label className="check-line"><input type="checkbox" checked={profileDraft.sound} onChange={event => setProfileDraft({ ...profileDraft, sound: event.target.checked })} /> Sonidos del juego</label>
        <label className="check-line"><input type="checkbox" checked={profileDraft.increment} onChange={event => setProfileDraft({ ...profileDraft, increment: event.target.checked })} /> Incremento de 3 s en partidas con reloj</label>
        <label>Variante predeterminada<select value={profileDraft.variant} onChange={event => setProfileDraft({ ...profileDraft, variant: event.target.value as Variant })}><option value="classic">Clásico</option><option value="center">Blitz · Carrera al centro</option></select></label>
        {setupError && <p className="invalid-text" role="alert">{setupError}</p>}
        <Button primary type="submit" disabled={online.pending}>Guardar ajustes</Button>
      </form>
    </Overlay>}
    {(modal === 'new' || modal === 'ai') && <Overlay title={modal === 'ai' ? 'Práctica vs IA' : 'Nueva partida'} onClose={() => setModal(null)}>
      <div className="settings-form">
        <label>Variante<select value={variantChoice} onChange={event => setVariantChoice(event.target.value as Variant)}><option value="classic">Clásico · Fila opuesta</option><option value="center">Blitz · Carrera al centro (3 min)</option></select></label>
        {modal === 'ai' && <fieldset><legend>Dificultad</legend><div className="difficulty-list">{Object.entries(levels).map(([id, label]) => <button type="button" key={id} aria-pressed={levelChoice === id} className={`button${levelChoice === id ? ' primary' : ''}`} onClick={() => setLevelChoice(id as Difficulty)}>{label}</button>)}</div></fieldset>}
        <Button primary icon="arrow" onClick={() => start(modal === 'ai' ? 'ai' : 'local')}>Empezar partida</Button>
      </div>
    </Overlay>}
    {modal === 'resign' && <Overlay title="¿Rendirse?" onClose={() => setModal(null)}>
      <p>Esta acción concede la victoria al rival.</p>
      <div className="form-actions"><Button onClick={() => setModal(null)}>Seguir jugando</Button><Button primary onClick={() => {
        if (mode === 'online') void online.call({ action: 'resign', id: online.id });
        else setLocal(resign(clockView, mode === 'ai' ? 0 : state.turn));
        setModal(null);
      }}>Confirmar rendición</Button></div>
    </Overlay>}
    {showResult && state.result && <Overlay title={resultTitle} onClose={closeResult}>
      {state.result.winner !== null && <div className="confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ '--x': `${(i * 37) % 100}%`, '--delay': `${i % 7 / 14}s`, '--angle': `${i * 49}deg` } as CSSProperties} />)}</div>}
      <div className="result-icon"><Icon name="trophy" size={34} /></div>
      <p>{state.result.reason === 'goal' ? 'El peón llegó a su meta.' : state.result.reason === 'resign' ? 'El rival se rindió.' : state.result.reason === 'timeout' ? 'El rival se quedó sin tiempo.' : 'Se agotaron los dos relojes.'}</p>
      {mode === 'online' && server?.ranked && <p className="result-elo">{rankingDelta === undefined ? 'Calculando ELO…' : `${rankingDelta >= 0 ? '+' : ''}${rankingDelta} ELO`}</p>}
      <div className="form-actions"><Button onClick={closeResult}>Ver tablero</Button><Button primary icon="arrow" onClick={() => {
        closeResult(); if (mode === 'online') online.forget(); else openSetup(mode === 'ai' ? 'ai' : 'new');
      }}>{mode === 'online' ? 'Volver a la sala' : 'Jugar otra vez'}</Button></div>
    </Overlay>}
  </div>;
}
