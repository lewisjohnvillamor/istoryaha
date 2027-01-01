import { useEffect, useRef, type ReactNode } from 'react';
import { Scene } from './art.tsx';
import { Icon } from './Icon.tsx';
import { t } from './lang.ts';
import { Top } from './Top.tsx';

/** On a phone, a panel from the bottom. On a wide screen, a page with the picture beside it. */
export function Sheet({ about, label, onClose, children }: { about: string; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  const close = () => ref.current!.close();
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose}
      onClick={(e) => {
        // A tap on the dimmed page above the panel closes it.
        if (e.target === ref.current && e.clientY < ref.current!.getBoundingClientRect().top) close();
      }}>
      <Top className="wide" />
      <Reader bar={<div className="bar"><button className="plain phone" onClick={close}>{t('Close')}</button><span className="phone">{t('About {about}', { about })}</span><BackLink about={about} onClick={close} /></div>}>
        {children}
      </Reader>
    </dialog>
  );
}

export const BackLink = ({ about, onClick }: { about: string; onClick: () => void }) => (
  <button className="plain wide" onClick={onClick}><Icon name="back" />{t('{about}’s stories', { about })}</button>
);

export function Reader({ bar, children }: { bar: ReactNode; children: ReactNode }) {
  return <div className="reader"><aside><Scene /></aside><div className="body">{bar}{children}</div></div>;
}
