import { useEffect, useRef, type ReactNode } from 'react';
import { registerBack } from '../backGuard';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Pas de close() au démontage : en StrictMode il déclencherait onClose à tort.
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  // Bouton retour du téléphone = fermer la fenêtre.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => registerBack(() => closeRef.current()), []);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} onCancel={onClose}>
      <header className="modal-header">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
