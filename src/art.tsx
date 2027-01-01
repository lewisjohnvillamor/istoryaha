import type { CSSProperties, ReactNode } from 'react';
import { Icon } from './Icon.tsx';

/**
 * Pictures appear by themselves once a file with the right name is in src/art.
 * Names and prompts: docs/ART.md
 */
const files = import.meta.glob<string>('./art/*.{webp,png,jpg,jpeg}', { eager: true, query: '?url', import: 'default' });
const art = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]));

export function Scene({ children }: { children?: ReactNode }) {
  const style: CSSProperties = art.scene ? { backgroundImage: `url("${art.scene}")` } : {};
  return <div className="scene" style={style}>{children}</div>;
}

/** The same question always gets the same house. */
export function Window({ id, lit }: { id: string; lit: boolean }) {
  const n = ([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 3) + 1;
  const src = art[`house-${n}-${lit ? 'lit' : 'dark'}`];
  return src ? <img className="window" src={src} alt="" /> : <Icon name="window" className="window" />;
}
