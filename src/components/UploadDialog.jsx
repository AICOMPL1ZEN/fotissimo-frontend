import React, { useState } from 'react';
import { kb } from '@nuwacom/sdk';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, Button, Input, Label, Checkbox } from '@shadcn/ui';
import { Upload, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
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

export async function persist(file, fields, me, spaceId) {
    const uploadedAt = new Date().toISOString();
    const mimeType = resolveMimeType(file) || file.type || 'image/jpeg';
    const metadata = {
        source: SOURCE, kind: fields.kind,
        uploadedBy: me?.name || me?.email || 'Unbekannt', uploadedById: me?.id || null, uploadedAt,
        title: fields.title, place: fields.place, people: fields.people,
        thumb: fields.thumb, fileMeta: fields.fileMeta,
        aiTags: fields.ai?.tags || [], aiCaption: fields.ai?.caption || '', aiText: fields.ai?.text || '',
        aiAnalyzedAt: fields.ai ? uploadedAt : null,
    };
    const saved = await kb.save(file.name, file, { mimeType, metadata });
    const id = saved?.id;
    const remoteUrl = saved?.url || saved?.metadata?.s3Url || null;
    const entry = buildFromDetail({ id, name: file.name, mime_type: mimeType, created_at: uploadedAt, metadata }, spaceId);
    return { ...entry, src: remoteUrl || URL.createObjectURL(file) || fields.thumb };
}

async function prepare(file) {
    const mimeType = resolveMimeType(file);
    const isVideo = VIDEO_TYPES.includes(mimeType) || mimeType.startsWith('video/');
    const isImage = IMAGE_TYPES.includes(mimeType) || mimeType.startsWith('image/');
    if (!isVideo && !isImage) throw new Error(`Format nicht unterstützt (${file.name})`);
    if (file.size > FILE_MAX_BYTES) throw new Error('Größer als 25 MB');
    const preview = isVideo ? await videoPoster(file) : await imageThumb(file);
    if (isVideo && preview.duration > VIDEO_MAX_SECONDS) throw new Error('Länger als 120 Sekunden');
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
            fileName: file.name, fileSize: file.size, format: mimeType,
            width: preview.width, height: preview.height,
            ...(isVideo ? { duration: preview.duration } : {}), ...exif,
        },
    };
}

const baseName = n => n.replace(/\.[^.]+$/, '');

export default function UploadDialog({ open, onOpenChange, me, spaceId, onUploaded }) {
    const [files, setFiles] = useState([]);
    const [consent, setConsent] = useState(false);
    const [place, setPlace] = useState('');
    const [people, setPeople] = useState('');
    const [status, setStatus] = useState({});
    const [busy, setBusy] = useState(false);
    const mark = (i, s) => setStatus(prev => ({ ...prev, [i]: s }));

    async function start() {
        setBusy(true);
        const done = [];
        const names = people.split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean);
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            try {
                mark(i, { state: 'work', text: 'Vorschau und Datei-Infos …' });
                const prep = await prepare(file);
                mark(i, { state: 'work', text: 'KI-Analyse …' });
                let aiResult = null;
                try {
                    aiResult = await analyzeImage(prep.thumb);
                } catch (e) {
                    const msg = e?.message || '';
                    if (!msg.includes('nicht angebunden')) {
                        toast.warning(`KI-Analyse für „${file.name}“ übersprungen`, { description: msg });
                    }
                }
                mark(i, { state: 'work', text: 'Speichern …' });
                done.push(await persist(file, { ...prep, ai: aiResult, title: baseName(file.name), place: place.trim(), people: names }, me, spaceId));
                mark(i, { state: 'ok', text: 'Gespeichert' });
            } catch (e) {
                mark(i, { state: 'error', text: e?.message || 'Fehlgeschlagen' });
            }
        }
        setBusy(false);
        if (done.length) {
            onUploaded(done);
            toast.success(`${done.length} ${done.length === 1 ? 'Element' : 'Elemente'} hochgeladen`);
        }
        if (done.length === files.length) {
            setFiles([]); setStatus({}); setPlace(''); setPeople(''); setConsent(false);
            onOpenChange(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Fotos und Videos hochladen</DialogTitle>
                    <DialogDescription>
                        JPEG, PNG, WebP, GIF, AVIF, HEIC sowie MP4, WebM, MOV · max. 25 MB · Videos bis 120 Sekunden.
                        Uploads sind für berechtigte Mitglieder in Fotissimo sichtbar.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="up-files">Dateien</Label>
                        <Input id="up-files" type="file" multiple accept={[...IMAGE_TYPES, ...VIDEO_TYPES, 'image/*', 'video/*', '.heic', '.heif', '.avif', '.jfif'].join(',')} disabled={busy}
                            onChange={e => { setFiles(Array.from(e.target.files || [])); setStatus({}); }} />
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="up-place">Ort (optional)</Label>
                            <Input id="up-place" value={place} onChange={e => setPlace(e.target.value)} disabled={busy} />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="up-people">Personen (Vornamen)</Label>
                            <Input id="up-people" value={people} onChange={e => setPeople(e.target.value)} placeholder="Anna, Tom" disabled={busy} />
                        </div>
                    </div>
                    {files.length > 0 && (
                        <ul className="max-h-48 overflow-y-auto divide-y divide-border rounded-md border border-border text-sm">
                            {files.map((f, i) => {
                                const s = status[i];
                                return (
                                    <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-3 py-2">
                                        {s?.state === 'work' && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground shrink-0" aria-hidden />}
                                        {s?.state === 'ok' && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" aria-hidden />}
                                        {s?.state === 'error' && <AlertCircle className="w-4 h-4 text-destructive shrink-0" aria-hidden />}
                                        <span className="flex-1 min-w-0 truncate">{f.name}</span>
                                        <span className={s?.state === 'error' ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
                                            {s?.text || formatBytes(f.size)}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <div className="flex items-start gap-2 rounded-md bg-muted p-3">
                        <Checkbox id="up-consent" checked={consent} onCheckedChange={v => setConsent(!!v)} disabled={busy} className="mt-0.5" />
                        <Label htmlFor="up-consent" className="text-sm font-normal leading-snug">
                            Ich habe die Rechte an diesen Aufnahmen, und abgebildete Personen sind mit der Bereitstellung in Fotissimo einverstanden.
                        </Label>
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>Abbrechen</Button>
                    <Button onClick={start} disabled={busy || !consent || !files.length}>
                        {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
                        {files.length > 1 ? `${files.length} Dateien hochladen` : 'Hochladen'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
