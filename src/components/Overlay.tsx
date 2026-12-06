import { useEffect, useRef, type ReactNode } from 'react';

/** Dimmed full-screen layer with a centred sheet. Focuses the first button on open. */
export default function Overlay({ children, onDismiss, className = '' }: { children: ReactNode; onDismiss?: () => void; className?: string }) {
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { sheet.current?.querySelector<HTMLButtonElement>('button')?.focus(); }, []);
  return (
    <div className="ov" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onDismiss?.(); }}>
      <div className={`sheet ${className}`} ref={sheet}>{children}</div>
    </div>
  );
}
