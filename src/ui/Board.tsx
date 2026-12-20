import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { equalCell, getPawnMoves, SIZE, wallIssue, type GameState, type Move, type Orientation, type Wall } from '../engine/game';

const letters = 'ABCDEFGHI';
export const cellName = (row: number, col: number) => `${letters[col]}${row + 1}`;
const coords = (row: number, col: number) => ({ '--row': row, '--col': col }) as CSSProperties;
const cells = Array.from({ length: SIZE * SIZE }, (_, i) => ({ row: Math.floor(i / SIZE), col: i % SIZE }));
const anchors = cells.filter(({ row, col }) => row < SIZE - 1 && col < SIZE - 1);

interface Props {
  state: GameState;
  interactive: boolean;
  tool: 'pawn' | 'wall';
  orientation: Orientation;
  selected: Wall | null;
  onSelect: (wall: Wall) => void;
  onMove: (move: Move) => void;
}

export function Board({ state, interactive, tool, orientation, selected, onSelect, onMove }: Props) {
  const [hover, setHover] = useState<Wall | null>(null);
  const [focus, setFocus] = useState(0);
  const ignoreClick = useRef(false);
  const drag = useRef<{ x: number; y: number; wall: Wall; moved: boolean } | null>(null);
  const legal = useMemo(() => new Set(getPawnMoves(state).map(move => move.type === 'pawn' && cellName(move.to.row, move.to.col))), [state]);
  const draft = interactive && tool === 'wall' ? (hover?.orientation === orientation ? hover : selected) : null;
  const issue = draft ? wallIssue(state, draft) : null;

  function wallUnder(x: number, y: number): Wall | null {
    const element = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>('button[data-slot]');
    if (!element) return null;
    const cell = anchors[Number(element.dataset.slot)];
    return cell ? { ...cell, orientation } : null;
  }
  function movePointer(event: PointerEvent) {
    const pointer = drag.current;
    if (!pointer) return;
    const wall = wallUnder(event.clientX, event.clientY);
    if (wall && (pointer.moved || Math.hypot(pointer.x - event.clientX, pointer.y - event.clientY) > 5)) {
      drag.current = { ...pointer, wall, moved: true };
      setHover(wall);
    }
  }
  function endPointer() {
    if (drag.current?.moved) {
      ignoreClick.current = true;
      onSelect(drag.current.wall);
    }
    drag.current = null;
    setHover(null);
  }
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, i: number) {
    const shifts: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
    const shift = shifts[event.key];
    if (shift === undefined) return;
    event.preventDefault();
    const next = Math.min(63, Math.max(0, i + shift));
    const board = event.currentTarget.closest('.board');
    board?.querySelector<HTMLButtonElement>(`[data-slot="${next}"]`)?.focus();
  }

  return <div className="board-surround">
    <div className="coordinate-top" aria-hidden="true">{[...letters].map(letter => <span key={letter}>{letter}</span>)}</div>
    <div className="coordinate-side" aria-hidden="true">{[...letters].map((letter, i) => <span key={letter}>{i + 1}</span>)}</div>
    <div className="board" aria-label="Tablero de 9 por 9" onPointerMove={movePointer} onPointerUp={endPointer}
      onPointerLeave={() => { if (!drag.current) setHover(null); }} onPointerCancel={() => { drag.current = null; setHover(null); }}>
      {cells.map(({ row, col }) => {
        const name = cellName(row, col);
        const isLegal = interactive && tool === 'pawn' && legal.has(name);
        const goal = state.variant === 'center' ? row === 4 && col === 4 ? ' center-goal' : ''
          : row === 0 ? ' mint-goal' : row === 8 ? ' gold-goal' : '';
        const last = state.lastMove?.type === 'pawn' && equalCell(state.lastMove.to, { row, col });
        return <button type="button" key={name} className={`cell${goal}${isLegal ? ' legal' : ''}${last ? ' last-cell' : ''}`}
          aria-label={isLegal ? `Mover a ${name}` : name} aria-disabled={!isLegal} tabIndex={isLegal ? 0 : -1}
          style={coords(row, col)} onClick={() => isLegal && onMove({ type: 'pawn', to: { row, col } })}>
          {state.variant === 'center' && row === 4 && col === 4 && <span className="center-marker" />}
        </button>;
      })}
      {state.walls.map((wall, i) => <span key={i} className={`wall-piece ${wall.orientation}`} style={coords(wall.row, wall.col)} />)}
      {state.pawns.map(({ row, col }, player) => <div key={player} className={`pawn-position side-${player}${state.turn === player ? ' active' : ''}`}
        style={coords(row, col)} role="img" aria-label={`Jugador ${player + 1} en ${cellName(row, col)}`}>
        <span className="pawn-disc"><span /></span>
      </div>)}
      {interactive && tool === 'wall' && anchors.map(({ row, col }, i) => {
        const wall = { row, col, orientation };
        return <button key={i} type="button" className={`wall-target ${orientation}`} style={coords(row, col)} data-slot={i}
          tabIndex={focus === i ? 0 : -1} aria-label={`Previsualizar muro ${orientation === 'h' ? 'horizontal' : 'vertical'} en ${cellName(row, col)}`}
          onFocus={() => { setFocus(i); setHover(wall); }} onBlur={() => setHover(null)}
          onKeyDown={event => moveFocus(event, i)} onPointerEnter={event => {
            if (event.pointerType === 'mouse') setHover(wall);
          }} onPointerLeave={event => {
            if (event.pointerType === 'mouse' && !drag.current) setHover(null);
          }} onPointerDown={event => {
            ignoreClick.current = false;
            drag.current = { x: event.clientX, y: event.clientY, wall, moved: false };
          }} onClick={() => {
            if (!ignoreClick.current) onSelect(wall);
            ignoreClick.current = false;
          }} />;
      })}
      {draft && <span className={`wall-piece preview ${draft.orientation} ${issue ? 'invalid' : 'valid'}`} style={coords(draft.row, draft.col)} />}
    </div>
    <div className="coordinate-bottom" aria-hidden="true">{[...letters].map(letter => <span key={letter}>{letter}</span>)}</div>
  </div>;
}
