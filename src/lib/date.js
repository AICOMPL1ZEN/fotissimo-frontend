const pad = n => String(n).padStart(2, '0');

export function localDayKey(value) {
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
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('de-DE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function exifToIso(s) {
    const m = String(s || '').match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
}