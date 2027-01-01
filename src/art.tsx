import type { CSSProperties } from 'react';
import { Icon } from './Icon.tsx';
import { t } from './lang.ts';

/** The pictures in src/art are made by scripts/art.py. See docs/ART.md. */
const files = import.meta.glob<string>('./art/*.{webp,svg}', { eager: true, query: '?url', import: 'default' });
const art = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]));

export function Scene() {
  const style: CSSProperties = art.scene ? { backgroundImage: `url("${art.scene}")` } : {};
  return <div className="scene" style={style} />;
}
export const Cottage = () => <img className="cottage" src={art.cottage} alt="" width={900} height={450} />;
export const Logo = () => <a className="logo" href="/"><img src={art.logo} alt="" />Istoryaha</a>;

export function Loading() {
  return <main><div className="load"><img src={art.loader} alt="" /><h1>Istoryaha</h1><p className="lead" role="status">{t('One moment…')}</p></div></main>;
}

/** The same question always gets the same house. */
export function Window({ id, lit }: { id: string; lit: boolean }) {
  const n = ([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 3) + 1;
  const src = art[`house-${n}-${lit ? 'lit' : 'dark'}`];
  return src ? <img className="window" src={src} alt="" /> : <Icon name="window" className="window" />;
}
