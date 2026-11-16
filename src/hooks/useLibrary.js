import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { kb, user, getSpaceId, ready, store } from '@nuwacom/sdk';
import { toast } from 'sonner';
import { usePersisted } from '@/lib/persist.js';
import { LEGACY_SOURCES, SOURCE } from '@/data/sample.js';

const unionIds = (s, c) => (Array.isArray(s) ? [...new Set([...s, ...c])] : c);
const maxIso = (a, b) => (!a ? b || null : !b ? a : a > b ? a : b);
const mergeObj = (s, c) => (s && typeof s === 'object' ? { ...s, ...c } : c);
const rowTime = r => r.updated_at || r.created_at || '';

async function pool(items, limit, fn) {
    let i = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (i < items.length) await fn(items[i++]);
    });
    await Promise.all(workers);
}

export function managedWithThumb(d) {
    const md = d?.metadata || {};
    const thumbCandidate = d?.thumb || md.thumb || d?.url || md.s3Url || '';
    const hasValidSource = !md.source || LEGACY_SOURCES.includes(md.source) || md.source === SOURCE;
    const hasValidThumb = typeof thumbCandidate === 'string' && (
        thumbCandidate.startsWith('data:') ||
        thumbCandidate.startsWith('https://') ||
        thumbCandidate.startsWith('http://') ||
        thumbCandidate.startsWith('/')
    );
    return hasValidSource && md.kind !== 'hide' && hasValidThumb;
}

export function buildFromDetail(d) {
    const md = d?.metadata || {};
    const fm = md.fileMeta || {};
    const createdAt = md.uploadedAt || d?.updated_at || d?.created_at || new Date().toISOString();
    const s3Url = md.s3Url || (typeof d?.url === 'string' && d.url.startsWith('http') ? d.url : null);
    const thumbData = md.thumb || d?.thumb || s3Url || null;
    const displaySrc = s3Url || thumbData || null;

    return {
        id: `kb-${String(d.id).replace(/^kb-/, '')}`,
        kbId: String(d.id).replace(/^kb-/, ''),
        kind: md.kind === 'video' || (d.mime_type || '').startsWith('video/') ? 'video' : 'photo',
        title: md.title || d.title || d.name || 'Unbenannt',
        dateIso: fm.dateTaken || createdAt,
        ratio: fm.width && fm.height ? fm.width / fm.height : 1,
        place: md.place || '',
        people: Array.isArray(md.people) ? md.people : [],
        tags: [],
        favorite: false,
        src: displaySrc,
        thumb: thumbData,
        // Kein toter /space/.../knowledge-base/... Pfad mehr -> nutzt S3-URL oder das HD-WebP-Bild
        kbHref: displaySrc,
        uploadedBy: md.uploadedBy || '',
        uploadedById: md.uploadedById || null,
        uploadedAt: md.uploadedAt || createdAt,
        createdAt,
        aiTags: md.aiTags || [],
        aiCaption: md.aiCaption || '',
        aiText: md.aiText || '',
        meta: fm,
        history: [],
    };
}

export function compactOverlay(overlay, removedKbIds, budget = 60000) {
    const out = {};
    for (const [id, v] of Object.entries(overlay)) {
        if (removedKbIds.has(id.replace(/^kb-/, '')) || removedKbIds.has(id)) continue;
        const next = { ...v };
        if (next.aiText) next.aiText = next.aiText.slice(0, 400);
        if (next.aiCaption) next.aiCaption = next.aiCaption.slice(0, 300);
        if (next.history) next.history = next.history.slice(-8);
        out[id] = next;
    }
    const size = () => JSON.stringify(out).length;
    if (size() > budget) Object.values(out).forEach(v => { if (v.history) v.history = v.history.slice(-1); });
    if (size() > budget) Object.values(out).forEach(v => { delete v.aiText; });
    return out;
}

export default function useLibrary() {
    const [me, setMe] = useState(null);
    const [spaceId, setSpaceId] = useState(null);
    const [session, setSession] = useState([]);
    const [details, setDetails] = useState({});
    const [candidates, setCandidates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [backgroundDone, setBackgroundDone] = useState(false);
    const [error, setError] = useState(null);
    const [kbHidden, setKbHidden] = useState({ ids: [], before: null });
    const [favIds, setFavIds] = usePersisted('favIds', [], unionIds);
    const [hiddenIds, setHiddenIds] = usePersisted('hiddenIds', [], unionIds);
    const [hiddenBefore, setHiddenBefore] = usePersisted('hiddenBefore', null, maxIso);
    const [overlay, setOverlay] = usePersisted('photoMeta', {}, mergeObj);
    const tried = useRef(new Set());
    const spaceRef = useRef(null);

    const hydrate = useCallback(async (rows, limit) => {
        const todo = rows.filter(r => !tried.current.has(r.id));
        todo.forEach(r => tried.current.add(r.id));
        let buffer = {};
        let n = 0;
        const flush = () => {
            const b = buffer;
            buffer = {};
            if (Object.keys(b).length) setDetails(prev => ({ ...prev, ...b }));
        };
        await pool(todo, limit, async r => {
            try {
                // Wenn r aus kb.search() bereits thumb/metadata mitbringt, sparen wir uns unnötige Einzel-Requests
                const d = managedWithThumb(r) ? r : await kb.get(r.id);
                if (managedWithThumb(d)) {
                    const e = buildFromDetail(d, spaceRef.current);
                    buffer[e.id] = e;
                }
            } catch (e) {
                tried.current.delete(r.id);
                console.warn('Fotissimo: Asset konnte nicht geladen werden', r.id, e?.message);
            }
            if (++n % 8 === 0) flush();
        });
        flush();
    }, []);

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const [info, sid] = await Promise.all([user.me(), getSpaceId().catch(() => null)]);
                if (!alive) return;
                spaceRef.current = sid;
                setMe(info);
                setSpaceId(sid);
                const rows = [];
                let cursor = null;
                do {
                    const page = await kb.search('', { limit: 100, cursor });
                    const list = page?.data || page?.items || [];
                    rows.push(...list);
                    cursor = page?.hasMore ? page.nextCursor : null;
                } while (cursor && rows.length < 5000);

                if (info?.id) {
                    const prefix = `fotissimo-hide-${info.id}-`;
                    const ids = new Set();
                    let before = null;
                    await pool(rows.filter(r => (r.name || '').startsWith(prefix)), 4, async m => {
                        const md = (await kb.get(m.id)).metadata || {};
                        if (md.kind !== 'hide' || (md.userId && md.userId !== info.id)) return;
                        (md.ids || []).forEach(x => ids.add(x));
                        before = maxIso(before, md.before);
                    });
                    if (!alive) return;
                    setKbHidden({ ids: [...ids], before });
                }

                const cands = rows
                    .filter(r => /^(image|video)\//.test(r.mime_type || r.mimeType || 'image/jpeg'))
                    .sort((a, b) => rowTime(b).localeCompare(rowTime(a)));
                setCandidates(cands);
                await ready;
                const storedFavs = store.get('favIds', []);
                const fav = new Set(Array.isArray(storedFavs) ? storedFavs : []);
                const weekAgo = Date.now() - 7 * 864e5;
                const prio = cands.filter((r, i) => i < 50 || fav.has(`kb-${r.id}`) || Date.parse(rowTime(r)) >= weekAgo);
                await hydrate(prio, 4);
                if (!alive) return;
                setLoading(false);
                await hydrate(cands, 2);
                if (alive) setBackgroundDone(true);
            } catch (e) {
                if (alive) {
                    setError(e);
                    setLoading(false);
                    setBackgroundDone(true);
                }
            }
        })();
        return () => { alive = false; };
    }, [hydrate]);

    const hiddenSet = useMemo(() => new Set([...hiddenIds, ...kbHidden.ids]), [hiddenIds, kbHidden.ids]);
    const cutoff = maxIso(hiddenBefore, kbHidden.before);

    const photos = useMemo(() => {
        const map = new Map();
        session.forEach(e => map.set(e.id, e));
        Object.values(details).forEach(e => { if (!map.has(e.id)) map.set(e.id, e); });
        const fav = new Set(favIds);
        return [...map.values()]
            .filter(e => !(hiddenSet.has(e.kbId) || hiddenSet.has(e.id) || (cutoff && (e.createdAt || e.uploadedAt) <= cutoff)))
            .map(e => ({ ...e, ...(overlay[e.id] || {}), favorite: fav.has(e.id) }))
            .sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''));
    }, [session, details, hiddenSet, cutoff, overlay, favIds]);

    const usedBytes = useMemo(() => photos.reduce((s, p) => s + (Number(p.meta?.fileSize) || 0), 0), [photos]);

    const addPhotos = useCallback(entries => {
        setSession(prev => [...entries, ...prev.filter(p => !entries.some(e => e.id === p.id))]);
    }, []);

    const toggleFavorite = useCallback(id => {
        setFavIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    }, [setFavIds]);

    const updateEntry = useCallback((id, patch) => {
        setOverlay(prev => compactOverlay({ ...prev, [id]: { ...(prev[id] || {}), ...patch } }, hiddenSet));
    }, [setOverlay, hiddenSet]);

    const writeHideMarker = useCallback(async ({ ids = [], before = null }) => {
        if (!me?.id) return;
        await kb.save(`fotissimo-hide-${me.id}-${Date.now()}.json`, JSON.stringify({ ids, before }), {
            mimeType: 'application/json',
            metadata: { source: SOURCE, kind: 'hide', userId: me.id, ids, before },
        });
    }, [me]);

    // Unwiderrufliches Löschen aus State, Favoriten, Overlay und PostgreSQL/IndexedDB
    const remove = useCallback(async (kbIds = [], entryIds = []) => {
        const rawIds = [...new Set([...kbIds, ...entryIds].filter(Boolean))];
        if (!rawIds.length) return;

        const kbIdSet = new Set(rawIds.map(x => String(x).replace(/^kb-/, '')));
        const entryIdSet = new Set([
            ...rawIds,
            ...[...kbIdSet].map(x => `kb-${x}`),
        ]);

        // 1. Sofort aus dem laufenden Speicher und der Ansicht entfernen
        setSession(prev => prev.filter(p => !entryIdSet.has(p.id) && !kbIdSet.has(p.kbId)));
        setDetails(prev => {
            const next = { ...prev };
            for (const key of Object.keys(next)) {
                if (entryIdSet.has(key) || kbIdSet.has(next[key]?.kbId)) {
                    delete next[key];
                }
            }
            return next;
        });
        setCandidates(prev => prev.filter(r => !kbIdSet.has(r.id) && !entryIdSet.has(r.id)));
        setFavIds(prev => prev.filter(id => !entryIdSet.has(id) && !kbIdSet.has(id)));
        setOverlay(prev => compactOverlay(prev, new Set([...kbIdSet, ...entryIdSet])));

        // 2. Physisch über Backend (/kb/:id) + IndexedDB löschen
        const deleteFn = typeof kb.remove === 'function'
            ? kb.remove.bind(kb)
            : typeof kb.delete === 'function'
                ? kb.delete.bind(kb)
                : typeof kb.del === 'function'
                    ? kb.del.bind(kb)
                    : null;

        if (deleteFn) {
            await pool([...kbIdSet], 4, async id => {
                try {
                    await deleteFn(id);
                } catch (e) {
                    console.warn('Fotissimo: Löschen in KB fehlgeschlagen, Fallback aktiv', id, e?.message);
                    setHiddenIds(prev => [...new Set([...prev, id])]);
                }
            });
        } else {
            setHiddenIds(prev => [...new Set([...prev, ...kbIdSet])]);
            try {
                await writeHideMarker({ ids: [...kbIdSet] });
            } catch (e) {
                console.warn('Fotissimo: Lösch-Marker konnte nicht geschrieben werden', e?.message);
            }
        }
    }, [setFavIds, setOverlay, setHiddenIds, writeHideMarker]);

    // Alias für Abwärtskompatibilität
    const hide = useCallback(async kbIds => remove(kbIds), [remove]);

    const resetAll = useCallback(async () => {
        setSession([]);
        setDetails({});
        setCandidates([]);
        setFavIds([]);
        setHiddenIds([]);
        setHiddenBefore(null);
        try {
            if (typeof kb.clear === 'function') {
                await kb.clear();
            } else {
                const now = new Date().toISOString();
                setHiddenBefore(now);
                await writeHideMarker({ before: now });
            }
            toast.success('Galerie vollständig geleert');
        } catch (e) {
            toast.error('Zurücksetzen fehlgeschlagen', { description: e?.message });
        }
    }, [setFavIds, setHiddenIds, setHiddenBefore, writeHideMarker]);

    const ensureMore = useCallback((count = 24) => {
        const next = candidates.filter(r => !tried.current.has(r.id)).slice(0, count);
        if (next.length) hydrate(next, 4);
    }, [candidates, hydrate]);

    return {
        me,
        spaceId,
        photos,
        loading,
        backgroundDone,
        error,
        usedBytes,
        addPhotos,
        toggleFavorite,
        updateEntry,
        remove,
        hide,
        resetAll,
        ensureMore,
    };
}
