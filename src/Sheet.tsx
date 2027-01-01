import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon.tsx';

/** A glass panel that comes up from the bottom, within reach of a thumb. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} className="glass" aria-label={title} onClose={onClose}
      onClick={(e) => {
        // A tap on the dimmed page above the panel closes it.
        if (e.target === ref.current && e.clientY < ref.current!.getBoundingClientRect().top) ref.current!.close();
      }}>
      <h2>{title}</h2>
      {children}
      <button className="close" aria-label="Close" onClick={() => ref.current!.close()}><Icon name="close" /></button>
    </dialog>
  );
}
