import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '@fontsource/newsreader/600.css';
import './tokens.css';
import './style.css';
import { useLang } from './lang.ts';
import { Start } from './screens/Start.tsx';
import { Tell } from './screens/Tell.tsx';
import { VillageScreen } from './screens/Village.tsx';

function App() {
  useLang(); // draw everything again when the language changes
  const [, kind, key] = location.pathname.split('/');
  if (kind === 'v' && key) return <VillageScreen id={key} />;
  if (kind === 'tell' && key) return <Tell token={key} />;
  return <Start />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
