import React, { useState, useEffect, useRef } from 'react';
import { kb } from '@nuwacom/sdk';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
    Button,
    Input,
    Label,
    Checkbox,
    cn,
} from '@shadcn/ui';
import {
    Upload,
    Loader2,
    CheckCircle2,
    AlertCircle,
    ImagePlus,
    Film,
    X,
    MapPin,
    Users,
    Trash2,
} from 'lucide-react';
import { imageThumb, videoPoster } from '@/lib/thumbs.js';
import { readExif, formatBytes } from '@/lib/exif.js';
import { analyzeImage } from '@/lib/analyze.js';
import { buildFromDetail } from '@/hooks/useLibrary.js';
import { SOURCE, IMAGE_TYPES, VIDEO_TYPES, FILE_MAX_BYTES, VIDEO_MAX_SECONDS } from '@/data/sample.js';

const EXT_MIME_MAP = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    jfif: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    heic: 'image/heic',
    heif: 'image/heif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
};

function resolveMimeType(file) {
    const raw = (file?.type || '').toLowerCase().trim();
    if (raw === 'image/pjpeg' || raw === 'image/jpg') return 'image/jpeg';
    if (raw) return raw;
    const ext = (file?.name || '').split('.').pop()?.toLowerCase() || '';
    return EXT_MIME_MAP[ext] || '';
}

function captureFromImgElement(imgEl, maxEdge = 1280, quality = 0.82) {
    if (!imgEl) return null;
    const srcW = imgEl.naturalWidth || imgEl.width || 0;
    const srcH = imgEl.naturalHeight || imgEl.height || 0;
    if (!srcW || !srcH) return null;

    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(imgEl, 0, 0, targetW, targetH);

    let dataUrl = '';
    try {
        dataUrl = canvas.toDataURL('image/webp', quality);
    } catch {
        dataUrl = '';
    }
    if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length < 64) {
        try {
            dataUrl = canvas.toDataURL('image/jpeg', quality);
        } catch {
            dataUrl = '';
        }
    }
    if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length < 64) {
        return null;
    }
    return {
        thumb: dataUrl,
        width: srcW,
        height: srcH,
    };
}

function fallbackFileToDataUrlThumb(file, maxEdge = 1280, quality = 0.82) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden'));
        reader.onload = () => {
            const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
            if (!rawDataUrl) {
                reject(new Error('Leere Bilddaten'));
                return;
            }
            const img = new Image();
            img.onload = () => {
                const captured = captureFromImgElement(img, maxEdge, quality);
                if (captured && captured.thumb) {
                    resolve(captured);
                } else {
                    resolve({
                        thumb: rawDataUrl,
                        width: img.naturalWidth || 1280,
                        height: img.naturalHeight || 960,
                    });
                }
            };
            img.onerror = () => {
                resolve({
                    thumb: rawDataUrl,
                    width: 1280,
                    height: 960,
                });
            };
            img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);
    });
}

export async function persist(file, fields, me, spaceId) {
    const uploadedAt = new Date().toISOString();
    const mimeType = resolveMimeType(file) || file.type || 'image/jpeg';
    const metadata = {
        source: SOURCE,
        kind: fields.kind,
        uploadedBy: me?.name || me?.email || 'Unbekannt',
        uploadedById: me?.id || null,
        uploadedAt,
        title: fields.title,
        place: fields.place,
        people: fields.people,
        thumb: fields.thumb,
        fileMeta: fields.fileMeta,
        aiTags: fields.ai?.tags || [],
        aiCaption: fields.ai?.caption || '',
        aiText: fields.ai?.text || '',
        aiAnalyzedAt: fields.ai ? uploadedAt : null,
    };
    const saved = await kb.save(file.name, file, { mimeType, thumb: fields.thumb, metadata });
    const id = saved?.id;
    const remoteUrl =
        (typeof saved?.url === 'string' && saved.url.startsWith('http') ? saved.url : null) ||
        saved?.metadata?.s3Url ||
        null;
    const bestSrc = remoteUrl || fields.thumb || saved?.thumb || saved?.metadata?.thumb || null;
    const entry = buildFromDetail(
        { id, name: file.name, mime_type: mimeType, created_at: uploadedAt, thumb: bestSrc, metadata },
        spaceId
    );
    return {
        ...entry,
        src: bestSrc,
        thumb: bestSrc,
        url: bestSrc,
        previewUrl: bestSrc,
        dataUrl: bestSrc,
        kbHref: bestSrc,
    };
}

async function prepare(item, liveImgEl) {
    const { file, previewUrl, capturedThumb, capturedWidth, capturedHeight } = item;
    const mimeType = resolveMimeType(file);
    const isVideo = VIDEO_TYPES.includes(mimeType) || mimeType.startsWith('video/');
    const isImage = IMAGE_TYPES.includes(mimeType) || mimeType.startsWith('image/');
    if (!isVideo && !isImage) throw new Error(`Format nicht unterstützt (${file.name})`);
    if (file.size > FILE_MAX_BYTES) throw new Error('Größer als 25 MB');

    let preview = null;
    if (isVideo) {
        preview = await videoPoster(file);
        if (preview.duration > VIDEO_MAX_SECONDS) throw new Error('Länger als 120 Sekunden');
    } else {
        if (capturedThumb && capturedThumb.startsWith('data:image/')) {
            preview = {
                thumb: capturedThumb,
                width: capturedWidth || 1280,
                height: capturedHeight || 960,
            };
        }
        if (!preview?.thumb && liveImgEl) {
            preview = captureFromImgElement(liveImgEl, 1280, 0.82);
        }
        if (!preview?.thumb) {
            try {
                preview = await imageThumb(file, 1280, 0.82, previewUrl);
            } catch (err) {
                console.warn('[Fotissimo] imageThumb fehlgeschlagen, nutze FileReader-Fallback:', err);
            }
        }
        if (!preview?.thumb || !String(preview.thumb).startsWith('data:image/')) {
            preview = await fallbackFileToDataUrlThumb(file, 1280, 0.82);
        }
    }

    let exif = {};
    if (mimeType === 'image/jpeg') {
        try {
            exif = (await readExif(file)) || {};
        } catch (err) {
            console.warn('[Fotissimo] EXIF konnte nicht gelesen werden, überspringe:', file.name, err);
        }
    }
    return {
        kind: isVideo ? 'video' : 'photo',
        thumb: preview.thumb,
        fileMeta: {
            fileName: file.name,
            fileSize: file.size,
            format: mimeType,
            width: preview.width || 1280,
            height: preview.height || 960,
            ...(isVideo ? { duration: preview.duration } : {}),
            ...exif,
        },
    };
}

const baseName = n => n.replace(/\.[^.]+$/, '');
const ACCEPT_STRING = [
    ...IMAGE_TYPES,
    ...VIDEO_TYPES,
    'image/*',
    'video/*',
    '.heic',
    '.heif',
    '.avif',
    '.jfif',
].join(',');

export default function UploadDialog({ open, onOpenChange, me, spaceId, onUploaded }) {
    const [items, setItems] = useState([]);
    const [consent, setConsent] = useState(false);
    const [place, setPlace] = useState('');
    const [people, setPeople] = useState('');
    const [status, setStatus] = useState({});
    const [busy, setBusy] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const inputRef = useRef(null);
    const imgRefs = useRef({});

    const mark = (id, s) => setStatus(prev => ({ ...prev, [id]: s }));

    useEffect(() => {
        if (!open && !busy) {
            items.forEach(it => {
                if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
            });
            imgRefs.current = {};
            setItems([]);
            setStatus({});
            setDragOver(false);
        }
    }, [open, busy]);

    function addFiles(fileList) {
        const incoming = Array.from(fileList || []);
        if (!incoming.length) return;
        setItems(prev => {
            const existingKeys = new Set(prev.map(p => `${p.file.name}-${p.file.size}`));
            const additions = [];
            for (const file of incoming) {
                const key = `${file.name}-${file.size}`;
                if (existingKeys.has(key)) continue;
                existingKeys.add(key);
                const mime = resolveMimeType(file);
                const isVideo = VIDEO_TYPES.includes(mime) || mime.startsWith('video/');
                let previewUrl = null;
                try {
                    previewUrl = URL.createObjectURL(file);
                } catch {
                    previewUrl = null;
                }
                additions.push({
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    file,
                    previewUrl,
                    isVideo,
                    capturedThumb: null,
                    capturedWidth: 0,
                    capturedHeight: 0,
                });
            }
            return [...prev, ...additions];
        });
    }

    function handlePreviewLoaded(id, imgEl) {
        if (!imgEl) return;
        imgRefs.current[id] = imgEl;
        try {
            const captured = captureFromImgElement(imgEl, 1280, 0.82);
            if (captured && captured.thumb) {
                setItems(prev =>
                    prev.map(it =>
                        it.id === id
                            ? {
                                  ...it,
                                  capturedThumb: captured.thumb,
                                  capturedWidth: captured.width,
                                  capturedHeight: captured.height,
                              }
                            : it
                    )
                );
            }
        } catch (err) {
            console.warn('[Fotissimo] Direkt-Capture aus Vorschau fehlgeschlagen:', err);
        }
    }

    function removeItem(id) {
        if (busy) return;
        delete imgRefs.current[id];
        setItems(prev => {
            const target = prev.find(p => p.id === id);
            if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
            return prev.filter(p => p.id !== id);
        });
        setStatus(prev => {
            const next = { ...prev };
            delete next[id];
            return next;
        });
    }

    function clearAll() {
        if (busy) return;
        items.forEach(it => {
            if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
        });
        imgRefs.current = {};
        setItems([]);
        setStatus({});
    }

    async function start() {
        if (!items.length || !consent || busy) return;
        setBusy(true);
        const done = [];
        const names = people
            .split(',')
            .map(s => s.trim().split(/\s+/)[0])
            .filter(Boolean);

        for (let i = 0; i < items.length; i++) {
            const currentItem = items[i];
            const { id, file } = currentItem;
            try {
                mark(id, { state: 'work', text: 'HD-Vorschau & EXIF …' });
                const prep = await prepare(currentItem, imgRefs.current[id]);

                mark(id, { state: 'work', text: 'KI-Analyse …' });
                let aiResult = null;
                try {
                    aiResult = await analyzeImage(prep.thumb);
                } catch (e) {
                    const msg = e?.message || '';
                    if (!msg.includes('nicht angebunden')) {
                        toast.warning(`KI-Analyse für „${file.name}“ übersprungen`, { description: msg });
                    }
                }

                mark(id, { state: 'work', text: 'In Datenbank speichern …' });
                const savedEntry = await persist(
                    file,
                    {
                        ...prep,
                        ai: aiResult,
                        title: baseName(file.name),
                        place: place.trim(),
                        people: names,
                    },
                    me,
                    spaceId
                );
                done.push(savedEntry);
                mark(id, { state: 'ok', text: 'Gespeichert' });
            } catch (e) {
                mark(id, { state: 'error', text: e?.message || 'Fehlgeschlagen' });
            }
        }

        setBusy(false);
        if (done.length) {
            onUploaded(done);
            toast.success(`${done.length} ${done.length === 1 ? 'Medienelement' : 'Medienelemente'} hochgeladen`);
        }
        if (done.length === items.length) {
            clearAll();
            setPlace('');
            setPeople('');
            setConsent(false);
            onOpenChange(false);
        }
    }

    const totalSize = items.reduce((sum, it) => sum + (it.file?.size || 0), 0);
    const completedCount = items.filter(it => status[it.id]?.state === 'ok').length;
    const progressPercent = items.length ? Math.round((completedCount / items.length) * 100) : 0;

    return (
        <Dialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }}>
            <DialogContent className="!max-w-2xl sm:!max-w-2xl w-[95vw]">
                <DialogHeader>
                    <DialogTitle className="text-xl font-bold">Fotos und Videos hochladen</DialogTitle>
                    <DialogDescription>
                        JPEG, PNG, WebP, GIF, AVIF, HEIC sowie MP4, WebM, MOV · max. 25 MB pro Datei · Videos bis 120 Sekunden.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <input
                        ref={inputRef}
                        id="up-files"
                        type="file"
                        multiple
                        accept={ACCEPT_STRING}
                        disabled={busy}
                        className="sr-only"
                        onChange={e => {
                            addFiles(e.target.files);
                            e.target.value = '';
                        }}
                    />

                    <div
                        role="button"
                        tabIndex={busy ? -1 : 0}
                        aria-label="Dateien auswählen oder hierher ziehen"
                        onClick={() => { if (!busy) inputRef.current?.click(); }}
                        onKeyDown={e => {
                            if (!busy && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                inputRef.current?.click();
                            }
                        }}
                        onDragOver={e => {
                            e.preventDefault();
                            if (!busy) setDragOver(true);
                        }}
                        onDragLeave={e => {
                            e.preventDefault();
                            setDragOver(false);
                        }}
                        onDrop={e => {
                            e.preventDefault();
                            setDragOver(false);
                            if (!busy && e.dataTransfer?.files?.length) {
                                addFiles(e.dataTransfer.files);
                            }
                        }}
                        className={cn(
                            'group relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-all cursor-pointer select-none',
                            dragOver
                                ? 'border-primary bg-primary/10 scale-[1.01]'
                                : 'border-border bg-muted/30 hover:border-primary/60 hover:bg-muted/60',
                            busy && 'opacity-60 pointer-events-none'
                        )}
                    >
                        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary transition-transform group-hover:scale-105">
                            <ImagePlus className="h-6 w-6" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">
                            Dateien hierher ziehen oder <span className="text-primary underline">durchsuchen</span>
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            Automatische 1280px-HD-WebP-Optimierung & EXIF-Erkennung beim Upload
                        </p>
                    </div>

                    {items.length > 0 && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                                <span className="font-medium text-foreground">
                                    {items.length} {items.length === 1 ? 'Datei ausgewählt' : 'Dateien ausgewählt'} ({formatBytes(totalSize)})
                                </span>
                                {!busy && (
                                    <button
                                        type="button"
                                        onClick={clearAll}
                                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" /> Auswahl leeren
                                    </button>
                                )}
                            </div>

                            {busy && (
                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                    <div
                                        className="h-full bg-primary transition-all duration-300"
                                        style={{ width: `${Math.max(8, progressPercent)}%` }}
                                    />
                                </div>
                            )}

                            <ul className="max-h-56 overflow-y-auto divide-y divide-border rounded-lg border border-border bg-card">
                                {items.map(it => {
                                    const s = status[it.id];
                                    return (
                                        <li key={it.id} className="flex items-center gap-3 p-2.5 text-sm">
                                            <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md bg-muted border border-border flex items-center justify-center">
                                                {it.isVideo ? (
                                                    <Film className="h-5 w-5 text-muted-foreground" />
                                                ) : (it.capturedThumb || it.previewUrl) ? (
                                                    <img
                                                        ref={el => {
                                                            if (el) imgRefs.current[it.id] = el;
                                                        }}
                                                        src={it.capturedThumb || it.previewUrl}
                                                        alt={it.file.name}
                                                        onLoad={e => {
                                                            if (!it.capturedThumb) {
                                                                handlePreviewLoaded(it.id, e.currentTarget);
                                                            }
                                                        }}
                                                        className="h-full w-full object-cover"
                                                    />
                                                ) : (
                                                    <ImagePlus className="h-5 w-5 text-muted-foreground" />
                                                )}
                                            </div>

                                            <div className="flex-1 min-w-0">
                                                <p className="font-medium text-foreground truncate">{it.file.name}</p>
                                                <p className="text-xs text-muted-foreground">
                                                    {formatBytes(it.file.size)}
                                                    {s?.text ? ` · ${s.text}` : ''}
                                                </p>
                                            </div>

                                            <div className="shrink-0 flex items-center gap-2">
                                                {s?.state === 'work' && (
                                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                                                        Läuft
                                                    </span>
                                                )}
                                                {s?.state === 'ok' && (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary">
                                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                                        Fertig
                                                    </span>
                                                )}
                                                {s?.state === 'error' && (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2.5 py-1 text-xs font-medium text-destructive">
                                                        <AlertCircle className="w-3.5 h-3.5" />
                                                        Fehler
                                                    </span>
                                                )}
                                                {!busy && s?.state !== 'ok' && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                                        onClick={() => removeItem(it.id)}
                                                        aria-label={`${it.file.name} aus Auswahl entfernen`}
                                                        title="Aus Auswahl entfernen"
                                                    >
                                                        <X className="w-4 h-4" />
                                                    </Button>
                                                )}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1.5">
                            <Label htmlFor="up-place" className="inline-flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                                Ort / Event (optional)
                            </Label>
                            <Input
                                id="up-place"
                                value={place}
                                onChange={e => setPlace(e.target.value)}
                                placeholder="z. B. Düsseldorf · Barcamp"
                                disabled={busy}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="up-people" className="inline-flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5 text-muted-foreground" />
                                Personen (Vornamen, optional)
                            </Label>
                            <Input
                                id="up-people"
                                value={people}
                                onChange={e => setPeople(e.target.value)}
                                placeholder="z. B. Boris, Anna, Tom"
                                disabled={busy}
                            />
                        </div>
                    </div>

                    <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3.5">
                        <Checkbox
                            id="up-consent"
                            checked={consent}
                            onCheckedChange={v => setConsent(!!v)}
                            disabled={busy}
                            className="mt-0.5"
                        />
                        <Label htmlFor="up-consent" className="text-sm font-normal leading-snug cursor-pointer">
                            Ich besitze die Nutzungsrechte an diesen Aufnahmen, und abgebildete Personen sind mit der Bereitstellung in Fotissimo einverstanden.
                        </Label>
                    </div>
                </div>

                <DialogFooter className="gap-2 sm:gap-0">
                    <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
                        Abbrechen
                    </Button>
                    <Button onClick={start} disabled={busy || !consent || !items.length}>
                        {busy ? (
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                            <Upload className="w-4 h-4 mr-2" />
                        )}
                        {items.length > 1 ? `${items.length} Dateien hochladen` : 'Jetzt hochladen'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
