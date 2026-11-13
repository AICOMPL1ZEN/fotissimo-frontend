import { useEffect, useRef, useState } from 'react';
import './sidebar.css';

/**
 * Sicherheitsabfrage für endgültiges Löschen.
 * - Der Fokus liegt zuerst auf "Abbrechen", Enter löscht also nicht versehentlich.
 * - Esc oder ein Klick neben den Dialog brechen ab.
 * - onConfirm muss ein Promise liefern. Erst nach Erfolg schließt der Elternteil den Dialog (open=false).
 */
export default function ConfirmDeleteDialog({ open, itemLabel, count = 1, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setError('');
      setBusy(false);
      dialog.showModal();
      cancelRef.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const cancel = () => {
    if (!busy) onCancel();
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch {
      setError('Löschen fehlgeschlagen. Bitte erneut versuchen.');
      setBusy(false);
    }
  };

  const title = count > 1 ? `${count} Fotos endgültig löschen?` : 'Foto endgültig löschen?';

  return (
    <dialog
      ref={dialogRef}
      className="fx-dialog"
      aria-labelledby="fx-delete-title"
      aria-describedby="fx-delete-desc"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) cancel();
      }}
    >
      <h2 id="fx-delete-title" className="fx-dialog-title">{title}</h2>
      <p id="fx-delete-desc" className="fx-dialog-text">
        {itemLabel && count === 1 ? <><strong>„{itemLabel}“</strong> wird </> : 'Die Auswahl wird '}
        dauerhaft entfernt. <strong>Bist du sicher?</strong> Diese Aktion kann nicht rückgängig gemacht werden.
      </p>

      {error && <p className="fx-dialog-error" role="alert">{error}</p>}

      <div className="fx-dialog-actions">
        <button ref={cancelRef} type="button" className="fx-btn" onClick={cancel} disabled={busy}>
          Abbrechen
        </button>
        <button type="button" className="fx-btn fx-btn-danger" onClick={confirm} disabled={busy}>
          {busy ? 'Wird gelöscht …' : 'Endgültig löschen'}
        </button>
      </div>
    </dialog>
  );
}
