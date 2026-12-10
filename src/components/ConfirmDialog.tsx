import { Modal } from './Modal';

export interface ConfirmRequest {
  title: string;
  message: string;
  /** Absent : simple message d'information avec un bouton OK. */
  onConfirm?: () => void;
  confirmLabel?: string;
  danger?: boolean;
}

/** Remplace confirm()/alert(), bloqués dans certains environnements (artefacts Claude). */
export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  return (
    <Modal title={request.title} onClose={onClose}>
      <p>{request.message}</p>
      <footer className="form-actions">
        {request.onConfirm ? (
          <>
            <button type="button" onClick={onClose}>
              Annuler
            </button>
            <button
              type="button"
              className={request.danger ? 'primary danger-fill' : 'primary'}
              onClick={() => {
                request.onConfirm!();
                onClose();
              }}
            >
              {request.confirmLabel ?? 'Confirmer'}
            </button>
          </>
        ) : (
          <button type="button" className="primary" onClick={onClose}>
            OK
          </button>
        )}
      </footer>
    </Modal>
  );
}
