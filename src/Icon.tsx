const PATHS = {
  close: 'M6 6l12 12M18 6 6 18',
  go: 'M9 5l7 7-7 7',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  stop: 'M7 7h10v10H7z',
  play: 'M8 5v14l11-7z',
  pause: 'M8 5v14M16 5v14',
  window: 'M4 3h16v18H4zM12 3v18M4 12h16',
};
export function Icon({ name, className, fill }: { name: keyof typeof PATHS; className?: string; fill?: boolean }) {
  return <svg viewBox="0 0 24 24" className={className} aria-hidden="true"><path d={PATHS[name]} fill={fill ? 'currentColor' : undefined} /></svg>;
}
