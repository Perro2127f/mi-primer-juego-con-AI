import type { ReactNode } from 'react';

const paths: Record<string, ReactNode> = {
  local: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 12h18M12 5v14M7.5 8.5h.01m9 7h.01"/></>,
  cpu: <><rect x="4" y="6" width="16" height="14" rx="3"/><path d="M12 3v3M2 11v5m20-5v5M8 12h.01m8 0h.01M9 16h6"/></>,
  online: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/></>,
  rules: <><path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/></>,
  settings: <><path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 4v4m8 2v4m-6 2v4"/></>,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6"/>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  back: <path d="M19 12H5m6 6-6-6 6-6"/>,
  pawn: <><circle cx="12" cy="8" r="3.5"/><path d="M8.5 11 6 18a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l-2.5-7"/></>,
  wall: <><rect x="3" y="9" width="18" height="6" rx="1.5"/><path d="M9 9v6m6-6v6"/></>,
  rotate: <><path d="M4 11a8 8 0 1 1 2 6m-2-6V5m0 6h6"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  flag: <><path d="M5 21V4m0 2c4-5 8 4 14 0v9c-6 4-10-5-14 0"/></>,
  sound: <><path d="M4 10v4h4l4 4V6l-4 4H4Zm12-1a4 4 0 0 1 0 6m3-8a7 7 0 0 1 0 10"/></>,
  mute: <><path d="M4 10v4h4l4 4V6l-4 4H4Zm12 0 4 4m0-4-4 4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  trophy: <><path d="M8 4h8v6a4 4 0 0 1-8 0V4Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
  moon: <path d="M21 14.2A8.5 8.5 0 0 1 9.8 3 9 9 0 1 0 21 14.2Z"/>,
  spark: <path d="M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z"/>,
  diamond: <path d="m12 3 8 9-8 9-8-9Z"/>,
  grid: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
