import { dayLabel } from '@/lib/date.js';

export function normalize(s) {
    return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase();
}

function within1(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i++; j++; continue; }
        if (++edits > 1) return false;
        if (a.length > b.length) i++;
        else if (b.length > a.length) j++;
        else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
}

export function entryText(e) {
    const m = e.meta || {};
    const d = e.dateIso ? new Date(e.dateIso) : null;
    const dismissed = e.dismissedTags || [];
    return normalize([
        e.title, e.place,
        e.dateIso && dayLabel(e.dateIso),
        d && !Number.isNaN(d.getTime()) && d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }),
        ...(e.people || []).map(p => String(p).split(/\s+/)[0]),
        ...(e.tags || []),
        ...(e.aiTags || []).filter(t => !dismissed.includes(t)),
        e.aiCaption, e.aiText,
        m.make, m.model, m.lens, m.artist, m.software,
        m.gps && `${m.gps.lat} ${m.gps.lon}`,
        e.kind === 'video' ? 'video' : 'foto',
    ].filter(Boolean).join(' '));
}

export function buildIndex(entries) {
    const index = new Map();
    for (const e of entries) {
        const text = entryText(e);
        index.set(e.id, { text, words: [...new Set(text.split(/[^a-z0-9]+/).filter(Boolean))] });
    }
    return index;
}

function termScore(term, doc) {
    if (doc.text.includes(term)) return 2;
    if (term.length >= 4 && doc.words.some(w => within1(w, term) || (w.length > term.length && within1(w.slice(0, term.length), term)))) return 1;
    return 0;
}

export function searchEntries(entries, index, query) {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return entries;
    const hits = [];
    for (const e of entries) {
        const doc = index.get(e.id);
        if (!doc) continue;
        let total = 0;
        let ok = true;
        for (const t of terms) {
            const s = termScore(t, doc);
            if (!s) { ok = false; break; }
            total += s;
        }
        if (ok) hits.push({ e, total });
    }
    return hits
        .sort((a, b) => b.total - a.total || (b.e.dateIso || '').localeCompare(a.e.dateIso || ''))
        .map(h => h.e);
}