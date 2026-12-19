// Iconos de trazo de la libreta (originales, dibujados con trazos SVG de 24×24, como la web). Usan currentColor.
const ART = {
  pen: 'M4 20l1-4L16 5l3 3L8 19l-4 1z M14 7l3 3',
  marker: 'M4 20h7 M7 16l9-9 3 3-9 9H7v-3z M14 9l3 3',
  eraser: 'M9 20h11 M4.5 15.5l9-9 6 6-7.5 7.5H8.5l-4-4z M9.5 10.5l6 6',
  text: 'M5 7V5h14v2 M12 5v14 M9 19h6',
  undo: 'M9 6L4 11l5 5 M4 11h10a5 5 0 0 1 0 10h-2',
  redo: 'M15 6l5 5-5 5 M20 11H10a5 5 0 0 0 0 10h2',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3 M5.5 11h13v9h-13z',
  plus: 'M12 5v14 M5 12h14',
  trash: 'M4 7h16 M9.5 7V4.5h5V7 M6.5 7l1 13h9l1-13',
  close: 'M6 6l12 12 M18 6L6 18',
  full: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  side: 'M4 5h16v14H4z M14 5v14',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  more: 'M6 12h.01 M12 12h.01 M18 12h.01',
  mindmap: 'M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M3 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M17 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M16 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0 M6.5 6.5l3.7 3.7 M17.4 7.3l-3.5 3.2 M16.6 17.4l-2.8-3.4',
  move: 'M12 3v18 M3 12h18 M12 3l-3 3 M12 3l3 3 M12 21l-3-3 M12 21l3-3 M3 12l3-3 M3 12l3 3 M21 12l-3-3 M21 12l-3 3',
  rotate: 'M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7',
  scale: 'M14 4h6v6 M20 4l-7 7 M10 20H4v-6 M4 20l7-7',
  reset: 'M4 12a8 8 0 1 0 2.4-5.7 M4 4v5h5 M12 8v4l3 2',
  book: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z M5 19.5A1.5 1.5 0 0 0 6.5 21H19 M9 7h6',
} as const;
export type IconName = keyof typeof ART;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="nb-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3.2 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={ART[name]} />
    </svg>
  );
}
