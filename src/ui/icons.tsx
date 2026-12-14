import type { Tool } from '../core/types';

const PATHS: Record<string, string> = {
  select: 'M5 3l13 7-5.5 1.8L10 18z',
  hand: 'M8 13V6.5a1.5 1.5 0 013 0V11m0-1V4.5a1.5 1.5 0 013 0V11m0-.5V6a1.5 1.5 0 013 0v8a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L3.5 14a1.5 1.5 0 012.3-1.6L8 14',
  rectangle: 'M4 6h16v12H4z',
  diamond: 'M12 3l9 9-9 9-9-9z',
  ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z',
  arrow: 'M5 19L19 5m0 0h-7m7 0v7',
  line: 'M5 19L19 5',
  elbow: 'M4 18h7V6h6m0 0l-3-3m3 3l-3 3',
  curve: 'M4 18C4 8 10 6 19 6m0 0l-3-3m3 3l-3 3',
  cylinder: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6',
  frame: 'M4 6h16v13H4z M7 6V4h6v2',
  freedraw: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
  text: 'M6 6h12M12 6v13M9 19h6',
  formula: 'M17 5H8l5 7-5 7h9',
  eraser: 'M7 20h10M5 15l8-9 6 5-6 7H8z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  lock: 'M7 11h10v9H7z M9 11V8a3 3 0 016 0v3',
  unlock: 'M7 11h10v9H7z M9 11V8a3 3 0 015.6-1.5',
  shapes: 'M4 4h7v7H4z M15.5 4a3.5 3.5 0 100 7 3.5 3.5 0 000-7z M12 14l4 7H8z',
  more: 'M12 5h.01M12 12h.01M12 19h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  copy: 'M9 9h10v11H9z M5 15V4h10',
  alignLeft: 'M4 4v16 M8 7h12 M8 13h7',
  alignCenterX: 'M12 3v18 M6 7h12 M8 13h8',
  alignRight: 'M20 4v16 M4 7h12 M9 13h7',
  alignTop: 'M4 4h16 M7 8v12 M13 8v7',
  alignCenterY: 'M3 12h18 M7 6v12 M13 8v8',
  alignBottom: 'M4 20h16 M7 4v12 M13 9v7',
  distributeH: 'M4 4v16 M20 4v16 M10 8h4v8h-4z',
  distributeV: 'M4 4h16 M4 20h16 M8 10h8v4H8z',
  rotate: 'M19 8a8 8 0 10.5 6 M19 3v5h-5',
  front: 'M8 8h12v12H8z M4 4h8v4',
  back: 'M4 4h12v12H4z M12 20h8v-4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  moon: 'M20 14A8 8 0 0110 4a8 8 0 1010 10z',
  grid: 'M4 4h16v16H4z M4 12h16M12 4v16',
  help: 'M9 9a3 3 0 116 0c0 2-3 2-3 4M12 17h.01',
};

export type IconName = Tool | keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ''} />
    </svg>
  );
}
