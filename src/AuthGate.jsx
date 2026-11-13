/**
 * Zeigt children nur bei bestätigter Session.
 * status: 'loading' | 'authenticated' | 'anonymous'
 * - loading: neutrale Ladeanzeige. Verhindert, dass die Bibliothek kurz aufblitzt.
 * - anonymous: nur fallback (Anmelde- bzw. Registrierungsseite).
 * Wichtig: Der Link-Handler für #login= und #confirm= muss AUSSERHALB dieses Gates laufen.
 */
export default function AuthGate({ status, fallback, children }) {
  if (status === 'authenticated') return children;

  if (status === 'loading') {
    return (
      <div className="fx-splash" role="status" aria-live="polite">
        Anmeldung wird geprüft …
      </div>
    );
  }

  return fallback;
}
