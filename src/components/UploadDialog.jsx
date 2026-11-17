import React, { useState, useRef } from 'react';
import {
    Dialog, DialogContent, DialogHeader, DialogTitle,
    Button, Input, Progress, Switch, Label,
} from '@shadcn/ui';
import { Upload, X, Image as ImageIcon, Film, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { imageThumb, videoPoster, readFileAsDataUrl } from '@/lib/thumbs.js';
import { readExif, formatBytes } from '@/lib/exif.js';
import { analyzeImage } from '@/lib/analyze.js';

export default function UploadDialog({ open, onOpenChange, me, onUploaded }) {
    const [files, setFiles] = useState([]);
    const [photographer, setPhotographer] = useState('');
    const [eventTitle, setEventTitle] = useState('');
    const [locationName, setLocationName] = useState('');
    const [tagsInput, setTagsInput] = useState('');
    const [runAi, setRunAi] = useState(true);
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState(0);
    const [statusText, setStatusText] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const inputRef = useRef(null);

    const addFiles = (fileList) => {
        if (!fileList || !fileList.length) return;
        const incoming = Array.from(fileList).filter(
            f => f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(jpe?g|png|webp|gif|heic|heif|avif|mp4|mov|webm|m4v)$/i.test(f.name)
        );
        if (!incoming.length) {
            toast.error('Bitte wähle Bild- oder Videodateien aus.');
            return;
        }
        setFiles(prev => {
            const existingKeys = new Set(prev.map(x => `${x.name}-${x.size}`));
            const unique = incoming.filter(f => !existingKeys.has(`${f.name}-${f.size}`));
            return [...prev, ...unique];
        });
    };

    const removeFile = (idx) => {
        setFiles(prev => prev.filter((_, i) => i !== idx));
    };

    const resetForm = () => {
        setFiles([]);
        setEventTitle('');
        setLocationName('');
        setTagsInput('');
        setProgress(0);
        setStatusText('');
    };

    const handleClose = (nextOpen) => {
        if (busy) return;
        if (!nextOpen) resetForm();
        onOpenChange?.(nextOpen);
    };

    const handleUpload = async () => {
        if (!files.length || busy) return;
        setBusy(true);
        setProgress(5);

        const defaultUploader = (photographer || me?.name || me?.email?.split('@')[0] || 'Team').trim();
        const manualTags = tagsInput
            .split(',')
            .map(t => t.trim())
            .filter(Boolean);

        const created = [];

        try {
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
                setStatusText(`Verarbeite ${i + 1} von ${files.length}: ${file.name} …`);

                let mediaInfo = { thumb: '', width: 1280, height: 960, duration: 0 };
                try {
                    if (isVideo) {
                        mediaInfo = await videoPoster(file, 1280, 0.85);
                    } else {
                        mediaInfo = await imageThumb(file, 1280, 0.85);
                    }
                } catch (thumbErr) {
                    console.warn('[UploadDialog] Vorschau-Fallback für', file.name, thumbErr);
                    if (!isVideo) {
                        try {
                            const raw = await readFileAsDataUrl(file);
                            mediaInfo = { thumb: raw, width: 1280, height: 960, duration: 0 };
                        } catch {}
                    }
                }

                let exifData = {};
                if (!isVideo) {
                    try {
                        exifData = (await readExif(file)) || {};
                    } catch {
                        exifData = {};
                    }
                }

                let aiResult = { tags: [], caption: '', text: '' };
                if (runAi && !isVideo && mediaInfo.thumb && mediaInfo.thumb.startsWith('data:image/')) {
                    try {
                        setStatusText(`KI-Analyse (${i + 1}/${files.length}): ${file.name} …`);
                        const r = await analyzeImage(mediaInfo.thumb);
                        if (r && typeof r === 'object') {
                            aiResult = {
                                tags: Array.isArray(r.tags) ? r.tags : [],
                                caption: r.caption || '',
                                text: r.text || '',
                            };
                        }
                    } catch (aiErr) {
                        console.warn('[UploadDialog] KI-Analyse übersprungen:', aiErr?.message);
                    }
                }

                const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
                const nowIso = new Date().toISOString();
                const takenAt = exifData.takenAt || exifData.date || (file.lastModified ? new Date(file.lastModified).toISOString() : nowIso);

                const entry = {
                    id: `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
                    kind: isVideo ? 'video' : 'photo',
                    title: cleanTitle,
                    filename: file.name,
                    mime: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
                    bytes: file.size || 0,
                    width: mediaInfo.width || exifData.width || 1280,
                    height: mediaInfo.height || exifData.height || 960,
                    duration: isVideo ? (mediaInfo.duration || 0) : undefined,
                    thumb: mediaInfo.thumb || '',
                    file,
                    takenAt,
                    uploadedAt: nowIso,
                    photographer: defaultUploader,
                    uploadedBy: me?.email || defaultUploader,
                    event: eventTitle.trim() || '',
                    location: locationName.trim() || exifData.location || '',
                    camera: exifData.camera || '',
                    lens: exifData.lens || '',
                    iso: exifData.iso || '',
                    aperture: exifData.aperture || '',
                    shutter: exifData.shutter || '',
                    focalLength: exifData.focalLength || '',
                    tags: manualTags,
                    aiTags: aiResult.tags,
                    aiCaption: aiResult.caption,
                    aiText: aiResult.text,
                    aiAnalyzedAt: aiResult.caption || aiResult.tags.length ? nowIso : undefined,
                    favorite: false,
                    shared: true,
                };

                created.push(entry);
                setProgress(Math.round(((i + 1) / files.length) * 90));
            }

            setStatusText('Speichere in der Mediathek …');
            await onUploaded?.(created);
            setProgress(100);
            toast.success(
                created.length === 1
                    ? '1 Datei erfolgreich hochgeladen'
                    : `${created.length} Dateien erfolgreich hochgeladen`
            );
            resetForm();
            onOpenChange?.(false);
        } catch (err) {
            console.error('[UploadDialog] Upload-Fehler:', err);
            toast.error('Upload fehlgeschlagen', {
                description: err?.message || 'Bitte versuche es erneut.',
            });
        } finally {
            setBusy(false);
            setStatusText('');
        }
    };

    const totalSize = files.reduce((acc, f) => acc + (f.size || 0), 0);

    return (
        <Dialog open={open} onOpenChange={handleClose}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                        <Upload className="w-5 h-5 text-primary" />
                        Fotos & Videos hochladen
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    {/* Drag & Drop Zone + Mobile File Picker */}
                    <div
                        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={e => {
                            e.preventDefault();
                            setDragOver(false);
                            addFiles(e.dataTransfer?.files);
                        }}
                        onClick={() => !busy && inputRef.current?.click()}
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => {
                            if ((e.key === 'Enter' || e.key === ' ') && !busy) {
                                e.preventDefault();
                                inputRef.current?.click();
                            }
                        }}
                        className={`cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                            dragOver
                                ? 'border-primary bg-primary/10'
                                : 'border-border hover:border-primary/60 bg-muted/40'
                        }`}
                    >
                        <input
                            ref={inputRef}
                            type="file"
                            multiple
                            accept="image/*,video/*"
                            className="hidden"
                            onChange={e => {
                                addFiles(e.target.files);
                                e.target.value = '';
                            }}
                        />
                        <Upload className="w-8 h-8 mx-auto mb-2 text-primary" />
                        <p className="text-sm font-semibold text-foreground">
                            Tippen zum Auswählen oder Dateien hierher ziehen
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                            JPG, PNG, WebP, HEIC sowie MP4 & MOV (automatische 1280px HD-Vorschau)
                        </p>
                    </div>

                    {/* Ausgewählte Dateien */}
                    {files.length > 0 && (
                        <div className="rounded-md border border-border bg-card p-3 space-y-2">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span className="font-semibold text-foreground">
                                    {files.length} {files.length === 1 ? 'Datei' : 'Dateien'} ausgewählt
                                </span>
                                <span>{formatBytes(totalSize)}</span>
                            </div>
                            <ul className="max-h-36 overflow-y-auto divide-y divide-border text-xs">
                                {files.map((f, idx) => {
                                    const isVid = f.type.startsWith('video/');
                                    return (
                                        <li key={`${f.name}-${idx}`} className="py-1.5 flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                {isVid ? (
                                                    <Film className="w-4 h-4 text-primary shrink-0" />
                                                ) : (
                                                    <ImageIcon className="w-4 h-4 text-primary shrink-0" />
                                                )}
                                                <span className="truncate text-foreground">{f.name}</span>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="text-muted-foreground">{formatBytes(f.size)}</span>
                                                {!busy && (
                                                    <button
                                                        type="button"
                                                        onClick={() => removeFile(idx)}
                                                        className="p-1 text-muted-foreground hover:text-destructive rounded"
                                                        aria-label={`${f.name} entfernen`}
                                                    >
                                                        <X className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    {/* Optionale Metadaten für alle Dateien dieses Uploads */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <Label className="text-xs">Fotograf:in / Vorname</Label>
                            <Input
                                value={photographer}
                                onChange={e => setPhotographer(e.target.value)}
                                placeholder={me?.name || 'z. B. Boris'}
                                disabled={busy}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Event / Anlass</Label>
                            <Input
                                value={eventTitle}
                                onChange={e => setEventTitle(e.target.value)}
                                placeholder="z. B. KI-Barcamp"
                                disabled={busy}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Ort</Label>
                            <Input
                                value={locationName}
                                onChange={e => setLocationName(e.target.value)}
                                placeholder="z. B. Dortmund"
                                disabled={busy}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Schlagwörter (Komma-getrennt)</Label>
                            <Input
                                value={tagsInput}
                                onChange={e => setTagsInput(e.target.value)}
                                placeholder="Team, Bühne, Workshop"
                                disabled={busy}
                            />
                        </div>
                    </div>

                    {/* KI-Analyse Schalter */}
                    <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                            <Sparkles className="w-4 h-4 text-primary shrink-0" />
                            <div>
                                <p className="text-xs font-semibold text-foreground">Automatische KI-Verschlagwortung</p>
                                <p className="text-[11px] text-muted-foreground">Erkennt Motive & Text im Bild (ohne Personennamen)</p>
                            </div>
                        </div>
                        <Switch checked={runAi} onCheckedChange={setRunAi} disabled={busy} />
                    </div>

                    {/* Fortschrittsanzeige während des Uploads */}
                    {busy && (
                        <div className="space-y-1.5">
                            <Progress value={progress} aria-label="Upload-Fortschritt" />
                            <p className="text-xs text-muted-foreground text-center">{statusText}</p>
                        </div>
                    )}

                    {/* Aktions-Buttons */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                        <Button type="button" variant="outline" onClick={() => handleClose(false)} disabled={busy}>
                            Abbrechen
                        </Button>
                        <Button type="button" onClick={handleUpload} disabled={!files.length || busy}>
                            <Upload className="w-4 h-4 mr-2" />
                            {busy ? 'Wird hochgeladen …' : `${files.length || ''} Hochladen`.trim()}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
