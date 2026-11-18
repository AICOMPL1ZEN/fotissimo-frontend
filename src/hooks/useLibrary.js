import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { kb, user, getSpaceId, ready, store } from '@nuwacom/sdk';
import { toast } from 'sonner';
import { usePersisted } from '@/lib/persist.js';
import { LEGACY_SOURCES, SOURCE } from '@/data/sample.js';

const unionIds = (s, c) => (Array.isArray(s) ? [...new Set([...s, ...c])] : c);
const maxIso = (a, b) => (!a ? b || null : !b ? a : a > b ? a : b);
const mergeObj = (s, c) => (s && typeof s === 'object' ? { ...s, ...c } : c);
const rowTime = r => r.updated_at || r.created_at || '';

// Optionale Cloudflare R2 Custom-Domain (Class B GetObject / Edge-Cache ohne ListObjects)
const R2_PUBLIC_BASE =
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_R2_PUBLIC_BASE_URL)
        ? String(import.meta.env.VITE_R2_PUBLIC_BASE_URL).replace(/\/+$/, '')
        : '';

async function pool(items, limit, fn) {
    let i = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (i < items.length) await fn(items[i++]);
    });
    await Promise.all(workers);
}

function generateShareToken() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID().replace(/-/g, '');
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Löst eine Cloudflare R2 (Class B GetObject) URL auf, sofern s3_url oder s3_key vorhanden ist.
 * Vermeidet jegliche Class A ListObjects-Operationen.
 */
export function resolveR2ClassBUrl(d) {
    if (!d || typeof d !== 'object') return null;
    const md = d?.metadata || {};
    const directUrl = d?.s3_url || d?.s3Url || md?.s3Url || md?.r2Url || null;
    if (typeof directUrl === 'string' && /^https?:\/\//i.test(directUrl.trim())) {
        return directUrl.trim();
    }
    const objectKey = d?.s3_key || d?.s3Key || md?.s3Key || md?.r2Key || null;
    if (R2_PUBLIC_BASE && typeof objectKey === 'string' && objectKey.trim().length > 0) {
        const cleanKey = objectKey.trim().replace(/^\/+/, '');
        return `${R2_PUBLIC_BASE}/${cleanKey}`;
    }
    return null;
}

function resolveBestImageSrc(d) {
    const md = d?.metadata || {};
    if (md.deleted === true || md.kind === 'hide') return null;

    // 1. Priorität: Cloudflare R2 / S3 Class-B Direct Read URL (entlastet VPS RAM & PostgreSQL)
    const r2Url = resolveR2ClassBUrl(d);
    if (r2Url) return r2Url;

    // 2. Fallback: In PostgreSQL (fotissimo-postgres) gespeicherte 1280px WebP/JPEG Vorschau
    const candidates = [
        typeof d?.url === 'string' && !d.url.startsWith('blob:') ? d.url : null,
        d?.thumb,
        d?.thumb_data_url,
        d?.dataUrl,
        d?.previewUrl,
        md.thumb,
        md.thumb_data_url,
        md.dataUrl,
        md.previewUrl,
        md.preview,
        md.thumbnail,
        typeof d?.src === 'string' ? d.src : null,
        typeof d?.url === 'string' ? d.url : null,
    ];
    for (const c of candidates) {
        if (typeof c === 'string' && c.trim().length > 0) {
            return c.trim();
        }
    }
    return null;
}

export function managedWithThumb(d) {
    if (!d || typeof d !== 'object') return false;
    const md = d?.metadata || {};
    const nameStr = String(d?.name || d?.title || md?.title || '');
    if (
        md.deleted === true ||
        md.kind === 'hide' ||
        md.kind === 'albums_config' ||
        nameStr.startsWith('fotissimo-')
    ) {
        return false;
    }
    const hasValidSource = !md.source || LEGACY_SOURCES.includes(md.source) || md.source === SOURCE;
    const mime = String(d?.mime_type || d?.mimeType || md?.mimeType || 'image/jpeg');
    const isMedia = /^(image|video)\//.test(mime);
    const thumbCandidate = resolveBestImageSrc(d);
    const hasValidThumb = typeof thumbCandidate === 'string' && (
        thumbCandidate.startsWith('data:') ||
        thumbCandidate.startsWith('https://') ||
        thumbCandidate.startsWith('http://') ||
        thumbCandidate.startsWith('blob:') ||
        thumbCandidate.startsWith('/')
    );
    return hasValidSource && (hasValidThumb || isMedia);
}

export function normalizeShareConfig(rawShare, fallbackOwner = '') {
    const sc = rawShare && typeof rawShare === 'object' ? rawShare : {};
    const sharedWith = Array.isArray(sc.sharedWith)
        ? [...new Set(sc.sharedWith.map(u => String(u || '').trim().toLowerCase()).filter(Boolean))]
        : [];
    return {
        isPublic: Boolean(sc.isPublic),
        token: typeof sc.token === 'string' ? sc.token : null,
        hideGps: sc.hideGps !== undefined ? Boolean(sc.hideGps) : true, // DSGVO-Default: GPS im externen Link ausblenden
        allowDownload: sc.allowDownload !== undefined ? Boolean(sc.allowDownload) : true,
        sharedWith,
        sharedBy: sc.sharedBy || fallbackOwner || '',
        updatedAt: sc.updatedAt || null,
        expiresAt: sc.expiresAt || null,
    };
}

function buildFallbackAltFromMetadata(md = {}, title = '') {
    if (md.isDecorative) return '';
    const explicit = String(md.altText || md.aiAltText || '').trim();
    if (explicit) return explicit;

    const rawCaption = String(md.aiCaption || md.notes || md.description || '')
        .replace(/\s*\(aufgenommen mit[^)]+\)\.?\s*$/i, '')
        .trim();
    if (rawCaption) return rawCaption.endsWith('.') ? rawCaption : `${rawCaption}.`;

    const cleanTitle = String(title || '')
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();
    const isCameraNumber = /^(img|dsc|pxl|vid|whatsapp|photo|image|screenshot|sam|202\d)[\s_-]*\d+$/i.test(cleanTitle);
    const subject = cleanTitle && !isCameraNumber ? cleanTitle : (Array.isArray(md.tags) && md.tags[0]) || 'Fotografische Aufnahme';
    const place = String(md.place || '').trim();
    return place ? `${subject} in ${place}.` : `${subject}.`;
}

export function buildFromDetail(d) {
    const md = d?.metadata || {};
    const fm = md.fileMeta || {};
    const createdAt = md.uploadedAt || d?.updated_at || d?.created_at || new Date().toISOString();
    const r2Url = resolveR2ClassBUrl(d);
    const bestSrc = resolveBestImageSrc(d);
    const fileSize = Number(fm.fileSize ?? d?.size ?? d?.size_bytes ?? md.size ?? 0) || 0;
    const s3Key = d?.s3_key || d?.s3Key || md?.s3Key || md?.r2Key || null;
    const share = normalizeShareConfig(md.share, md.uploadedBy || '');
    const title = md.title || d.title || d.name || 'Unbenannt';
    const isDecorative = Boolean(md.isDecorative);
    const altText = isDecorative ? '' : buildFallbackAltFromMetadata(md, title);
    const altContext = md.altContext || (isDecorative ? 'decorative' : 'standard');

    return {
        id: `kb-${String(d.id).replace(/^kb-/, '')}`,
        kbId: String(d.id).replace(/^kb-/, ''),
        kind: md.kind === 'video' || (d.mime_type || d.mimeType || '').startsWith('video/') ? 'video' : 'photo',
        title,
        dateIso: fm.dateTaken || md.dateIso || createdAt,
        ratio: fm.width && fm.height ? fm.width / fm.height : (md.ratio || 1),
        place: md.place || '',
        people: Array.isArray(md.people) ? md.people : [],
        tags: Array.isArray(md.tags) ? md.tags : [],
        albumIds: Array.isArray(md.albumIds) ? md.albumIds : [],
        notes: md.notes || md.description || '',
        altText,
        isDecorative,
        altContext,
        rating: Number(md.rating || 0) || 0,
        favorite: Boolean(md.favorite),
        src: bestSrc,
        thumb: bestSrc,
        url: bestSrc,
        previewUrl: bestSrc,
        dataUrl: bestSrc,
        kbHref: bestSrc,
        // Cloudflare R2 Class-B Metadaten
        s3Key,
        s3Url: r2Url,
        storageProvider: r2Url ? 'r2-class-b' : 'postgres-inline',
        mimeType: d.mime_type || d.mimeType || fm.mimeType || 'image/jpeg',
        size: fileSize,
        uploadedBy: md.uploadedBy || '',
        uploadedById: md.uploadedById || null,
        uploadedAt: md.uploadedAt || createdAt,
        createdAt,
        aiTags: Array.isArray(md.aiTags) ? md.aiTags : [],
        aiCaption: md.aiCaption || '',
        aiAltText: md.aiAltText || altText,
        aiText: md.aiText || '',
        share,
        meta: {
            ...fm,
            fileSize,
            mimeType: fm.mimeType || d.mime_type || d.mimeType || 'image/jpeg',
        },
        history: Array.isArray(md.history) ? md.history : [],
    };
}

export function compactOverlay(overlay, removedKbIds, budget = 60000) {
    const out = {};
    for (const [id, v] of Object.entries(overlay)) {
        if (removedKbIds.has(id.replace(/^kb-/, '')) || removedKbIds.has(id)) continue;
        const next = { ...v };
        if (next.aiText) next.aiText = next.aiText.slice(0, 400);
        if (next.aiCaption) next.aiCaption = next.aiCaption.slice(0, 300);
        if (next.altText) next.altText = next.altText.slice(0, 300);
        if (next.history) next.history = next.history.slice(-8);
        out[id] = next;
    }
    const size = () => JSON.stringify(out).length;
    if (size() > budget) Object.values(out).forEach(v => { if (v.history) v.history = v.history.slice(-1); });
    if (size() > budget) Object.values(out).forEach(v => { delete v.aiText; });
    return out;
}

export function buildPublicShareUrl(photo, shareConfig) {
    if (!photo || !shareConfig?.token) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://fotissimo.compl1zen.de';
    const cleanId = String(photo.kbId || photo.id || '').replace(/^kb-/, '');
    const params = new URLSearchParams();
    params.set('share', shareConfig.token);
    if (cleanId) params.set('id', cleanId);
    return `${origin}/?${params.toString()}`;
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
                const d = (r?.thumb || r?.metadata?.thumb || r?.s3_url || r?.metadata?.s3Url) ? r : await kb.get(r.id);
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

                // Alle gelöschten / ausgeblendeten Einträge geräteübergreifend einsammeln
                const ids = new Set();
                let before = null;
                const hideMarkers = rows.filter(r => {
                    const nm = String(r?.name || r?.title || '');
                    const md = r?.metadata || {};
                    return nm.startsWith('fotissimo-hide-') || md.kind === 'hide' || md.deleted === true;
                });

                await pool(hideMarkers, 4, async m => {
                    try {
                        const md = m?.metadata && (m.metadata.kind === 'hide' || m.metadata.deleted === true)
                            ? m.metadata
                            : ((await kb.get(m.id))?.metadata || {});
                        if (md.deleted === true && m.id) {
                            ids.add(String(m.id).replace(/^kb-/, ''));
                        }
                        if (md.kind === 'hide') {
                            (md.ids || []).forEach(x => ids.add(String(x).replace(/^kb-/, '')));
                            before = maxIso(before, md.before);
                        }
                    } catch {
                        // ignorieren
                    }
                });

                if (!alive) return;
                setKbHidden({ ids: [...ids], before });

                const cands = rows
                    .filter(r => !ids.has(String(r.id).replace(/^kb-/, '')) && managedWithThumb(r))
                    .sort((a, b) => rowTime(b).localeCompare(rowTime(a)));
                setCandidates(cands);
                await ready;

                const serverFavIds = cands
                    .filter(r => r?.metadata?.favorite === true)
                    .map(r => `kb-${String(r.id).replace(/^kb-/, '')}`);
                if (serverFavIds.length > 0) {
                    setFavIds(prev => [...new Set([...(Array.isArray(prev) ? prev : []), ...serverFavIds])]);
                }

                const storedFavs = store.get('favIds', []);
                const fav = new Set([...(Array.isArray(storedFavs) ? storedFavs : []), ...serverFavIds]);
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
    }, [hydrate, setFavIds]);

    const hiddenSet = useMemo(() => {
        const raw = [...hiddenIds, ...kbHidden.ids];
        const expanded = [];
        for (const id of raw) {
            const clean = String(id).replace(/^kb-/, '');
            expanded.push(clean, `kb-${clean}`);
        }
        return new Set(expanded);
    }, [hiddenIds, kbHidden.ids]);

    const cutoff = maxIso(hiddenBefore, kbHidden.before);

    const photos = useMemo(() => {
        const map = new Map();
        session.forEach(e => map.set(e.id, e));
        Object.values(details).forEach(e => {
            if (!map.has(e.id)) {
                map.set(e.id, e);
            } else {
                const sess = map.get(e.id);
                const best = e.s3Url || sess.s3Url || e.thumb || e.src || sess.thumb || sess.src || null;
                map.set(e.id, { ...e, ...sess, src: best, thumb: best, url: best, previewUrl: best, kbHref: best });
            }
        });
        const fav = new Set(favIds);
        const myEmail = String(me?.email || '').trim().toLowerCase();
        const myName = String(me?.name || me?.displayName || '').trim().toLowerCase();

        return [...map.values()]
            .filter(e => !(hiddenSet.has(e.kbId) || hiddenSet.has(e.id) || (cutoff && (e.createdAt || e.uploadedAt) <= cutoff)))
            .map(e => {
                const localPatch = overlay[e.id] || {};
                const isFav = localPatch.favorite !== undefined ? Boolean(localPatch.favorite) : (fav.has(e.id) || Boolean(e.favorite));
                const bestImg = localPatch.s3Url || e.s3Url || localPatch.thumb || localPatch.src || e.thumb || e.src || e.url || null;
                const mergedShare = normalizeShareConfig(
                    localPatch.share ? { ...(e.share || {}), ...localPatch.share } : e.share,
                    e.uploadedBy
                );
                const isSharedWithMe = Boolean(
                    (myEmail && mergedShare.sharedWith.includes(myEmail)) ||
                    (myName && mergedShare.sharedWith.includes(myName))
                );
                const isSharedByMe = Boolean(mergedShare.isPublic || mergedShare.sharedWith.length > 0);

                return {
                    ...e,
                    ...localPatch,
                    src: bestImg,
                    thumb: bestImg,
                    url: bestImg,
                    previewUrl: bestImg,
                    kbHref: bestImg,
                    favorite: isFav,
                    share: mergedShare,
                    isSharedWithMe,
                    isSharedByMe,
                };
            })
            .sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''));
    }, [session, details, hiddenSet, cutoff, overlay, favIds, me]);

    const usedBytes = useMemo(
        () => photos.reduce((s, p) => s + (Number(p.meta?.fileSize ?? p.size ?? 0) || 0), 0),
        [photos]
    );

    const storageStats = useMemo(() => {
        let r2Count = 0;
        let pgCount = 0;
        for (const p of photos) {
            if (p.storageProvider === 'r2-class-b' || p.s3Url) r2Count++;
            else pgCount++;
        }
        return {
            totalCount: photos.length,
            r2Count,
            pgCount,
            r2CustomDomainConfigured: Boolean(R2_PUBLIC_BASE),
        };
    }, [photos]);

    const syncPhotoMetadataToServer = useCallback(async (entryId, patch = {}) => {
        const cleanId = String(entryId || '').replace(/^kb-/, '');
        const normId = `kb-${cleanId}`;
        const currentPhoto =
            session.find(p => p.id === normId || p.kbId === cleanId) ||
            details[normId] ||
            null;
        const currentOverlay = overlay[normId] || {};
        const merged = { ...(currentPhoto || {}), ...currentOverlay, ...patch };
        const bestThumb = merged.thumb || merged.src || merged.url || null;

        try {
            const existingRaw = await kb.get(cleanId).catch(() => null);
            const baseMeta = existingRaw?.metadata || {};
            const mergedShare = normalizeShareConfig(
                merged.share ? { ...(baseMeta.share || {}), ...merged.share } : baseMeta.share,
                merged.uploadedBy || baseMeta.uploadedBy || me?.email || ''
            );

            const isDecorative = merged.isDecorative !== undefined ? Boolean(merged.isDecorative) : Boolean(baseMeta.isDecorative);
            const altText = isDecorative ? '' : (merged.altText ?? baseMeta.altText ?? '');
            const altContext = merged.altContext || baseMeta.altContext || (isDecorative ? 'decorative' : 'standard');

            const nextMeta = {
                ...baseMeta,
                source: baseMeta.source || SOURCE,
                title: merged.title || existingRaw?.title || existingRaw?.name || 'Unbenannt',
                place: merged.place ?? baseMeta.place ?? '',
                people: Array.isArray(merged.people) ? merged.people : (baseMeta.people || []),
                tags: Array.isArray(merged.tags) ? merged.tags : (baseMeta.tags || []),
                albumIds: Array.isArray(merged.albumIds) ? merged.albumIds : (baseMeta.albumIds || []),
                notes: merged.notes ?? baseMeta.notes ?? '',
                altText,
                isDecorative,
                altContext,
                rating: merged.rating ?? baseMeta.rating ?? 0,
                favorite: merged.favorite !== undefined ? Boolean(merged.favorite) : Boolean(baseMeta.favorite),
                aiTags: Array.isArray(merged.aiTags) ? merged.aiTags : (baseMeta.aiTags || []),
                aiCaption: merged.aiCaption ?? baseMeta.aiCaption ?? '',
                aiAltText: merged.aiAltText ?? baseMeta.aiAltText ?? altText,
                aiText: merged.aiText ?? baseMeta.aiText ?? '',
                history: Array.isArray(merged.history) ? merged.history.slice(-8) : (baseMeta.history || []),
                fileMeta: { ...(baseMeta.fileMeta || {}), ...(merged.meta || {}) },
                share: mergedShare,
                ...(merged.s3Key || baseMeta.s3Key ? { s3Key: merged.s3Key || baseMeta.s3Key } : {}),
                ...(merged.s3Url || baseMeta.s3Url ? { s3Url: merged.s3Url || baseMeta.s3Url } : {}),
                ...(bestThumb && !bestThumb.startsWith('blob:') ? { thumb: bestThumb } : {}),
            };

            await kb.save({
                id: cleanId,
                name: nextMeta.title,
                title: nextMeta.title,
                mimeType: merged.mimeType || existingRaw?.mimeType || existingRaw?.mime_type || 'image/jpeg',
                size: Number(merged.meta?.fileSize ?? merged.size ?? existingRaw?.size ?? 0) || 0,
                s3_key: merged.s3Key || existingRaw?.s3_key || baseMeta.s3Key || null,
                s3_url: merged.s3Url || existingRaw?.s3_url || baseMeta.s3Url || null,
                thumb: bestThumb && !bestThumb.startsWith('blob:') ? bestThumb : (existingRaw?.thumb || baseMeta.thumb || null),
                metadata: nextMeta,
                createdAt: merged.createdAt || existingRaw?.created_at || new Date().toISOString(),
            });
        } catch (err) {
            console.warn('[useLibrary] Server-Sync für Foto-Metadaten fehlgeschlagen:', cleanId, err?.message);
        }
    }, [session, details, overlay, me]);

    const addPhotos = useCallback(entries => {
        setSession(prev => [...entries, ...prev.filter(p => !entries.some(e => e.id === p.id))]);
        setDetails(prev => {
            const next = { ...prev };
            for (const e of entries) {
                if (e && e.id) next[e.id] = e;
            }
            return next;
        });
    }, []);

    const toggleFavorite = useCallback(id => {
        const normId = id.startsWith('kb-') ? id : `kb-${id}`;
        const currentPhoto = photos.find(p => p.id === normId);
        const nextFav = !(currentPhoto ? currentPhoto.favorite : favIds.includes(normId));

        setFavIds(prev => (nextFav ? [...new Set([...prev, normId])] : prev.filter(x => x !== normId)));
        setOverlay(prev => compactOverlay({ ...prev, [normId]: { ...(prev[normId] || {}), favorite: nextFav } }, hiddenSet));
        setDetails(prev => (prev[normId] ? { ...prev, [normId]: { ...prev[normId], favorite: nextFav } } : prev));

        syncPhotoMetadataToServer(normId, { favorite: nextFav });
    }, [photos, favIds, setFavIds, setOverlay, hiddenSet, syncPhotoMetadataToServer]);

    const updateEntry = useCallback((id, patch) => {
        const normId = id.startsWith('kb-') ? id : `kb-${id}`;
        setOverlay(prev => compactOverlay({ ...prev, [normId]: { ...(prev[normId] || {}), ...patch } }, hiddenSet));
        setDetails(prev => (prev[normId] ? { ...prev, [normId]: { ...prev[normId], ...patch } } : prev));
        setSession(prev => prev.map(p => (p.id === normId ? { ...p, ...patch } : p)));

        syncPhotoMetadataToServer(normId, patch);
    }, [setOverlay, hiddenSet, syncPhotoMetadataToServer]);

    /**
     * Erzeugt oder aktualisiert die Freigabe (Öffentlicher Link + Teilen mit Fotissimo-Nutzer:innen)
     */
    const updateShareConfig = useCallback(async (id, sharePatch = {}) => {
        const normId = String(id).startsWith('kb-') ? String(id) : `kb-${id}`;
        const currentPhoto = photos.find(p => p.id === normId) || details[normId] || session.find(p => p.id === normId);
        const currentShare = normalizeShareConfig(currentPhoto?.share, me?.email || me?.name || '');

        const wantPublic = sharePatch.isPublic !== undefined ? Boolean(sharePatch.isPublic) : currentShare.isPublic;
        const nextToken = wantPublic ? (currentShare.token || generateShareToken()) : currentShare.token;

        const nextShare = normalizeShareConfig({
            ...currentShare,
            ...sharePatch,
            isPublic: wantPublic,
            token: nextToken,
            sharedBy: currentShare.sharedBy || me?.email || me?.name || 'Fotissimo Nutzer:in',
            updatedAt: new Date().toISOString(),
        });

        updateEntry(normId, { share: nextShare });
        const shareUrl = nextShare.isPublic ? buildPublicShareUrl(currentPhoto || { id: normId }, nextShare) : '';
        return { share: nextShare, shareUrl };
    }, [photos, details, session, me, updateEntry]);

    const revokeShareConfig = useCallback(async id => {
        const normId = String(id).startsWith('kb-') ? String(id) : `kb-${id}`;
        const resetShare = normalizeShareConfig({
            isPublic: false,
            token: null,
            hideGps: true,
            allowDownload: true,
            sharedWith: [],
            updatedAt: new Date().toISOString(),
        });
        updateEntry(normId, { share: resetShare });
        return resetShare;
    }, [updateEntry]);

    /**
     * Löst einen öffentlichen Share-Link (?share=<token>&id=<kbId>) auf – auch für Gäste ohne Anmeldung
     */
    const resolveSharedPhoto = useCallback(async (token, kbIdHint = null) => {
        if (!token) return null;
        const foundLocal = photos.find(p => p.share?.isPublic && p.share?.token === token);
        if (foundLocal) return foundLocal;

        if (kbIdHint) {
            const cleanId = String(kbIdHint).replace(/^kb-/, '');
            try {
                const raw = typeof kb.getPublic === 'function'
                    ? await kb.getPublic(cleanId, token).catch(() => null)
                    : await kb.get(cleanId).catch(() => null);
                if (raw && managedWithThumb(raw)) {
                    const built = buildFromDetail(raw);
                    if (built.share?.isPublic && (!built.share?.token || built.share.token === token)) {
                        return built;
                    }
                }
            } catch {
                // ignorieren
            }
        }
        return null;
    }, [photos]);

    const writeHideMarker = useCallback(async ({ ids = [], before = null }) => {
        const userId = me?.id || me?.email || 'global';
        const cleanIds = ids.map(x => String(x).replace(/^kb-/, ''));
        await kb.save(`fotissimo-hide-${userId}-${Date.now()}.json`, JSON.stringify({ ids: cleanIds, before }), {
            mimeType: 'application/json',
            metadata: { source: SOURCE, kind: 'hide', userId, ids: cleanIds, before },
        });
    }, [me]);

    const remove = useCallback(async (kbIds = [], entryIds = []) => {
        const rawIds = [...new Set([...kbIds, ...entryIds].filter(Boolean))];
        if (!rawIds.length) return;

        const kbIdSet = new Set(rawIds.map(x => String(x).replace(/^kb-/, '')));
        const entryIdSet = new Set([
            ...rawIds,
            ...[...kbIdSet].map(x => `kb-${x}`),
        ]);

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
        setCandidates(prev => prev.filter(r => !kbIdSet.has(String(r.id).replace(/^kb-/, '')) && !entryIdSet.has(r.id)));
        setFavIds(prev => prev.filter(id => !entryIdSet.has(id) && !kbIdSet.has(id)));
        setOverlay(prev => compactOverlay(prev, new Set([...kbIdSet, ...entryIdSet])));
        setHiddenIds(prev => [...new Set([...prev, ...kbIdSet])]);
        setKbHidden(prev => ({ ...prev, ids: [...new Set([...prev.ids, ...kbIdSet])] }));

        const deleteFn = typeof kb.remove === 'function'
            ? kb.remove.bind(kb)
            : typeof kb.delete === 'function'
                ? kb.delete.bind(kb)
                : typeof kb.del === 'function'
                    ? kb.del.bind(kb)
                    : null;

        // 1. Server-seitig als gelöscht markieren + physisch löschen
        await pool([...kbIdSet], 4, async id => {
            try {
                await kb.save({
                    id,
                    name: `fotissimo-hide-${id}`,
                    title: `fotissimo-hide-${id}`,
                    mimeType: 'application/json',
                    size: 0,
                    thumb: '',
                    metadata: {
                        source: SOURCE,
                        kind: 'hide',
                        deleted: true,
                        ids: [id],
                        deletedAt: new Date().toISOString(),
                    },
                });
            } catch {
                // ignorieren, falls Update nicht unterstützt
            }

            if (deleteFn) {
                try {
                    await deleteFn(id);
                } catch (e) {
                    console.warn('Fotissimo: Löschen in KB fehlgeschlagen, Fallback-Marker aktiv', id, e?.message);
                }
            }
        });

        // 2. Zusätzlich globalen Hide-Marker schreiben (für alle Geräte)
        try {
            await writeHideMarker({ ids: [...kbIdSet] });
        } catch (e) {
            console.warn('Fotissimo: Lösch-Marker konnte nicht geschrieben werden', e?.message);
        }
    }, [setFavIds, setOverlay, setHiddenIds, writeHideMarker]);

    const hide = useCallback(async kbIds => remove(kbIds), [remove]);

    const resetAll = useCallback(async () => {
        const allKbIds = [
            ...candidates.map(r => String(r.id).replace(/^kb-/, '')),
            ...Object.values(details).map(d => String(d.kbId || d.id).replace(/^kb-/, '')),
        ];
        setSession([]);
        setDetails({});
        setCandidates([]);
        setFavIds([]);
        setHiddenIds([]);
        setHiddenBefore(null);
        setOverlay({});
        try {
            if (typeof kb.clear === 'function') {
                await kb.clear();
            }
            const now = new Date().toISOString();
            setHiddenBefore(now);
            await writeHideMarker({ ids: allKbIds, before: now });
            toast.success('Galerie vollständig geleert');
        } catch (e) {
            toast.error('Zurücksetzen fehlgeschlagen', { description: e?.message });
        }
    }, [candidates, details, setFavIds, setHiddenIds, setHiddenBefore, setOverlay, writeHideMarker]);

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
        storageStats,
        addPhotos,
        toggleFavorite,
        updateEntry,
        updateShareConfig,
        revokeShareConfig,
        resolveSharedPhoto,
        remove,
        hide,
        resetAll,
        ensureMore,
    };
}
