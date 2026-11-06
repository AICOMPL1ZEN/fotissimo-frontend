const pad = n => String(n).padStart(2, '0');

export function localDayKey(value) {
    if (!value) return 'unbekannt';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'unbekannt';
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayLabel(value, now = new Date()) {
    const key = localDayKey(value);
    if (key === 'unbekannt') return 'Ohne Datum';
    if (key === localDayKey(now)) return 'Heute';
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    if (key === localDayKey(y)) return 'Gestern';
    const d = new Date(value);
    const sameYear = d.getFullYear() === now.getFullYear();
    return d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function formatDateTime(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('de-DE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function exifToIso(s) {
    const m = String(s || '').match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!m) return null;
    const [y, mo, da, h, mi, se] = m.slice(1).map(Number);
    const d = new Date(y, mo - 1, da, h, mi, se);
    if (Number.isNaN(d.getTime())) return null;
    // Kalender-Ueberlauf (z. B. 31.02., Stunde 24, Jahr 0000) verwerfen
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    // Unplausible Kamerauhren (< 1990 oder > 24h in der Zukunft) verwerfen
    if (y < 1990 || d.getTime() > Date.now() + 24 * 3600 * 1000) return null;
    return d.toISOString();
}
