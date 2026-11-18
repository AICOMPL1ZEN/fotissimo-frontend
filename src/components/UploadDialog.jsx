import React, { useState, useRef } from 'react';
import {
    Dialog, DialogContent, DialogHeader, DialogTitle,
    Button, Input, Progress, Switch, Label,
} from '@shadcn/ui';
import {
    Upload, X, Image as ImageIcon, Film, Sparkles,
    Camera, MapPin, Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import { kb } from '@nuwacom/sdk';
import { SOURCE } from '@/data/sample.js';
import { buildFromDetail } from '@/hooks/useLibrary.js';
import { imageThumb, videoPoster, readFileAsDataUrl } from '@/lib/thumbs.js';
import { readExif, formatBytes } from '@/lib/exif.js';
import { analyzeImage, resolveGeoLocation, buildContextualAltText, sanitizeAltText } from '@/lib/analyze.js';

export default function UploadDialog({ open, onOpenChange, me, onUploaded }) {
    const [items, setItems] = useState([]);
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

    const addFiles = async (fileList) => {
        if (!fileList || !fileList.length) return;
        const incoming = Array.from(fileList).filter(
            f =>
                f.type.startsWith('image/') ||
                f.type.startsWith('video/') ||
                /\.(jpe?g|png|webp|gif|heic|heif|avif|mp4|mov|webm|m4v)$/i.test(f.name)
        );
        if (!incoming.length) {
            toast.error('Bitte wähle Bild- oder Videodateien aus.');
            return;
        }

        const newItems = incoming.map(file => ({
            id: `${file.name}-${file.size}-${file.lastModified || Date.now()}`,
            file,
            isVideo: file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name),
            preview: '',
            width: 1280,
            height: 960,
            duration: 0,
            exif: {},
            geoLocation: '',
            ready: false,
        }));

        setItems(prev => {
            const existingIds = new Set(prev.map(x => x.id));
            return [...prev, ...newItems.filter(x => !existingIds.has(x.id))];
        });

        for (const item of newItems) {
            try {
                let mediaInfo = { thumb: '', width: 1280, height: 960, duration: 0 };
                if (item.isVideo) {
                    mediaInfo = await videoPoster(item.file, 1280, 0.82);
                } else {
                    mediaInfo = await imageThumb(item.file, 1280, 0.82);
                }

                let exifData = {};
                let geoPlace = '';
                if (!item.isVideo) {
                    try {
                        exifData = (await readExif(item.file)) || {};
                    } catch {
                        exifData = {};
                    }
                    const lat = exifData.lat ?? exifData.latitude ?? exifData.gpsLat;
                    const lng = exifData.lng ?? exifData.longitude ?? exifData.lon ?? exifData.gpsLng;
                    if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
                        geoPlace = await resolveGeoLocation(Number(lat), Number(lng));
                    }
                }

                setItems(prev =>
                    prev.map(x =>
                        x.id === item.id
                            ? {
                                  ...x,
                                  preview: mediaInfo.thumb || '',
                                  width: mediaInfo.width || exifData.width || 1280,
                                  height: mediaInfo.height || exifData.height || 960,
                                  duration: mediaInfo.duration || 0,
                                  exif: exifData,
                                  geoLocation: geoPlace,
                                  ready: true,
                              }
                            : x
                    )
                );

                if (geoPlace) {
                    setLocationName(prevLoc => prevLoc || geoPlace);
                }
            } catch (err) {
                console.warn('[UploadDialog] Voranalyse-Hinweis:', item.file.name, err);
                setItems(prev => prev.map(x => (x.id === item.id ? { ...x, ready: true } : x)));
            }
        }
    };

    const removeFile = (id) => {
        setItems(prev => prev.filter(x => x.id !== id));
    };

    const resetForm = () => {
        setItems([]);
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
        if (!items.length || busy) return;
        setBusy(true);
        setProgress(5);

        const defaultUploader = (photographer || me?.name || me?.email?.split('@')[0] || 'Team').trim();
        const manualTags = tagsInput
            .split(',')
            .map(t => t.trim())
            .filter(Boolean);

        const created = [];

        try {
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                const { file, isVideo } = item;
                setStatusText(`Verarbeite ${i + 1} von ${items.length}: ${file.name} …`);

                // 1. 1280px WebP/JPEG Vorschaubild sicherstellen (wird in PostgreSQL gespeichert)
                let thumbDataUrl = item.preview;
                let width = item.width || 1280;
                let height = item.height || 960;
                let duration = item.duration || 0;

                if (!thumbDataUrl || !thumbDataUrl.startsWith('data:')) {
                    try {
                        const info = isVideo
                            ? await videoPoster(file, 1280, 0.82)
                            : await imageThumb(file, 1280, 0.82);
                        thumbDataUrl = info.thumb || '';
                        width = info.width || width;
                        height = info.height || height;
                        duration = info.duration || duration;
                    } catch {
                        if (!isVideo) {
                            thumbDataUrl = await readFileAsDataUrl(file);
                        }
                    }
                }

                // 2. EXIF & GPS-Daten vollständig aufbereiten
                let rawExif = item.exif && Object.keys(item.exif).length ? item.exif : {};
                if (!isVideo && !Object.keys(rawExif).length) {
                    try {
                        rawExif = (await readExif(file)) || {};
                    } catch {
                        rawExif = {};
                    }
                }

                const lat = rawExif.lat ?? rawExif.latitude ?? rawExif.gpsLat ?? null;
                const lng = rawExif.lng ?? rawExif.longitude ?? rawExif.lon ?? rawExif.gpsLng ?? null;
                let resolvedPlace = locationName.trim() || item.geoLocation || rawExif.location || rawExif.place || '';
                if (!resolvedPlace && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
                    resolvedPlace = await resolveGeoLocation(Number(lat), Number(lng));
                }

                const cameraName =
                    rawExif.camera ||
                    [rawExif.make || rawExif.Make, rawExif.model || rawExif.Model].filter(Boolean).join(' ') ||
                    '';
                const lensName = rawExif.lens || rawExif.lensModel || rawExif.LensModel || '';
                const focalLength =
                    rawExif.focalLength ||
                    (rawExif.FocalLength ? `${Math.round(Number(rawExif.FocalLength))} mm` : '');
                const aperture =
                    rawExif.aperture ||
                    rawExif.fNumber ||
                    (rawExif.FNumber ? `f/${rawExif.FNumber}` : '');
                const shutter = rawExif.shutter || rawExif.exposureTime || rawExif.ExposureTime || '';
                const iso = rawExif.iso || rawExif.ISO || '';
                const nowIso = new Date().toISOString();
                const dateTaken =
                    rawExif.dateTaken ||
                    rawExif.takenAt ||
                    rawExif.date ||
                    (file.lastModified ? new Date(file.lastModified).toISOString() : nowIso);

                const fileMeta = {
                    ...rawExif,
                    fileName: file.name,
                    mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
                    fileSize: file.size || 0,
                    width: Number(width) || 1280,
                    height: Number(height) || 960,
                    duration: isVideo ? (Number(duration) || 0) : undefined,
                    dateTaken,
                    camera: cameraName,
                    lens: lensName,
                    focalLength,
                    aperture,
                    shutter,
                    iso,
                    lat: Number.isFinite(Number(lat)) ? Number(lat) : undefined,
                    lng: Number.isFinite(Number(lng)) ? Number(lng) : undefined,
                    gpsLat: Number.isFinite(Number(lat)) ? Number(lat) : undefined,
                    gpsLng: Number.isFinite(Number(lng)) ? Number(lng) : undefined,
                };

                // 3. DAM-Bildanalyse (Kategorie, Beschreibungsvorschlag, Barrierefreier Alt-Text, Schlagwörter, Text)
                let damResult = {
                    category: 'Event & Konferenz',
                    tags: [],
                    caption: '',
                    altText: '',
                    isDecorative: false,
                    altContext: 'standard',
                    text: '',
                };
                if (runAi && !isVideo && thumbDataUrl) {
                    try {
                        setStatusText(`DAM-Analyse & WCAG Alt-Text (${i + 1}/${items.length}): ${file.name} …`);
                        const r = await analyzeImage(thumbDataUrl, {
                            filename: file.name,
                            exif: fileMeta,
                            location: resolvedPlace,
                            event: eventTitle.trim(),
                        });
                        if (r && typeof r === 'object') {
                            damResult = {
                                category: r.category || 'Event & Konferenz',
                                tags: Array.isArray(r.tags) ? r.tags : [],
                                caption: r.caption || '',
                                altText: r.altText || '',
                                isDecorative: Boolean(r.isDecorative),
                                altContext: r.altContext || (r.isDecorative ? 'decorative' : 'standard'),
                                text: r.text || '',
                            };
                        }
                    } catch (aiErr) {
                        console.warn('[UploadDialog] KI-Analyse Hinweis:', aiErr?.message);
                    }
                }

                const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
                const combinedTags = Array.from(
                    new Set([
                        ...(damResult.category ? [damResult.category] : []),
                        ...(eventTitle.trim() ? [eventTitle.trim()] : []),
                        ...manualTags,
                    ])
                );

                const finalAltText = damResult.isDecorative
                    ? ''
                    : sanitizeAltText(
                          damResult.altText ||
                              buildContextualAltText(
                                  {
                                      category: damResult.category,
                                      title: cleanTitle,
                                      filename: file.name,
                                      event: eventTitle.trim(),
                                      location: resolvedPlace,
                                      caption: damResult.caption,
                                      text: damResult.text,
                                  },
                                  'standard'
                              )
                      );

                // 4. Metadaten exakt in der Struktur, die useLibrary.js -> buildFromDetail(d) erwartet
                const metadata = {
                    source: SOURCE,
                    kind: isVideo ? 'video' : 'photo',
                    title: cleanTitle,
                    dateIso: dateTaken,
                    ratio: (Number(width) || 1280) / Math.max(Number(height) || 960, 1),
                    place: resolvedPlace,
                    people: defaultUploader ? [defaultUploader] : [],
                    tags: combinedTags,
                    albumIds: [],
                    notes: damResult.caption || '',
                    altText: finalAltText,
                    isDecorative: Boolean(damResult.isDecorative),
                    altContext: damResult.altContext || 'standard',
                    rating: 0,
                    favorite: false,
                    thumb: thumbDataUrl,
                    dataUrl: thumbDataUrl,
                    mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
                    size: file.size || 0,
                    uploadedBy: defaultUploader,
                    uploadedById: me?.id || null,
                    uploadedAt: nowIso,
                    aiTags: damResult.tags,
                    aiCaption: damResult.caption || '',
                    aiAltText: finalAltText,
                    aiText: damResult.text || '',
                    fileMeta,
                    history: [],
                };

                // 5. DIREKT über kb.save(...) in PostgreSQL (/kb) speichern!
                setStatusText(`Speichere auf Server (${i + 1}/${items.length}): ${file.name} …`);
                const savedRecord = await kb.save(file.name, file, {
                    mimeType: metadata.mimeType,
                    metadata,
                });

                // 6. Mit buildFromDetail(savedRecord) exakt wie beim Server-Laden normalisieren
                const builtEntry = buildFromDetail({
                    ...savedRecord,
                    thumb: savedRecord?.thumb || thumbDataUrl,
                    metadata: {
                        ...metadata,
                        ...(savedRecord?.metadata || {}),
                        thumb: savedRecord?.thumb || savedRecord?.metadata?.thumb || thumbDataUrl,
                    },
                });

                created.push(builtEntry);
                setProgress(Math.round(((i + 1) / items.length) * 95));
            }

            onUploaded?.(created);
            setProgress(100);
            toast.success(
                created.length === 1
                    ? '1 Medium inkl. WCAG Alt-Text gespeichert'
                    : `${created.length} Medien inkl. WCAG Alt-Texte gespeichert`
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

    const totalSize = items.reduce((acc, x) => acc + (x.file?.size || 0), 0);

    return (
        <Dialog open={open} onOpenChange={handleClose}>
            <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                        <Upload className="w-5 h-5 text-primary" />
                        Fotos & Videos hochladen (DAM-Import)
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-4 py-2">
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
                        className={`cursor-pointer rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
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
                        <Upload className="w-7 h-7 mx-auto mb-1.5 text-primary" />
                        <p className="text-sm font-semibold text-foreground">
                            Tippen zum Auswählen oder Dateien hierher ziehen
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Automatisches Auslesen von EXIF-Kameradaten, GPS-Ort, DAM-Kategorisierung & barrierefreiem Alt-Text (WCAG 2.2)
                        </p>
                    </div>

                    {items.length > 0 && (
                        <div className="rounded-md border border-border bg-card p-3 space-y-2">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span className="font-semibold text-foreground">
                                    {items.length} {items.length === 1 ? 'Medium' : 'Medien'} bereit zum Import
                                </span>
                                <span>{formatBytes(totalSize)}</span>
                            </div>
                            <ul className="max-h-52 overflow-y-auto divide-y divide-border text-xs">
                                {items.map((item) => {
                                    const ex = item.exif || {};
                                    const cam = ex.camera || [ex.make || ex.Make, ex.model || ex.Model].filter(Boolean).join(' ');
                                    const lens = ex.lens || ex.lensModel || ex.LensModel || '';
                                    const specs = [
                                        ex.focalLength,
                                        ex.aperture || ex.fNumber,
                                        ex.shutter || ex.exposureTime,
                                        ex.iso ? `ISO ${ex.iso}` : '',
                                    ].filter(Boolean).join(' · ');
                                    const rawDate = ex.dateTaken || ex.takenAt || ex.date;
                                    const dateStr = rawDate
                                        ? new Date(rawDate).toLocaleDateString('de-DE', {
                                              day: '2-digit', month: '2-digit', year: 'numeric',
                                          })
                                        : '';

                                    return (
                                        <li key={item.id} className="py-2 flex items-start justify-between gap-3">
                                            <div className="flex items-start gap-2.5 min-w-0">
                                                {item.preview ? (
                                                    <img
                                                        src={item.preview}
                                                        alt={item.file.name}
                                                        className="w-12 h-12 rounded object-cover border border-border shrink-0 bg-muted"
                                                    />
                                                ) : (
                                                    <div className="w-12 h-12 rounded border border-border bg-muted flex items-center justify-center shrink-0">
                                                        {item.isVideo ? (
                                                            <Film className="w-5 h-5 text-primary" />
                                                        ) : (
                                                            <ImageIcon className="w-5 h-5 text-primary" />
                                                        )}
                                                    </div>
                                                )}
                                                <div className="min-w-0 space-y-0.5">
                                                    <div className="font-medium text-foreground truncate">
                                                        {item.file.name}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                        <span>{formatBytes(item.file.size)}</span>
                                                        {item.width && item.height && (
                                                            <span>{item.width}×{item.height} px</span>
                                                        )}
                                                        {dateStr && (
                                                            <span className="inline-flex items-center gap-0.5">
                                                                <Calendar className="w-3 h-3" /> {dateStr}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {(cam || specs) && (
                                                        <div className="text-[11px] text-primary/90 flex flex-wrap items-center gap-1">
                                                            <Camera className="w-3 h-3 shrink-0" />
                                                            <span className="truncate">
                                                                {[cam, lens, specs].filter(Boolean).join(' · ')}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {item.geoLocation && (
                                                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                                            <MapPin className="w-3 h-3 shrink-0" />
                                                            <span className="truncate">GPS: {item.geoLocation}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                            {!busy && (
                                                <button
                                                    type="button"
                                                    onClick={() => removeFile(item.id)}
                                                    className="p-1 text-muted-foreground hover:text-destructive rounded shrink-0"
                                                    aria-label={`${item.file.name} entfernen`}
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <Label className="text-xs">Fotograf:in / Person</Label>
                            <Input
                                value={photographer}
                                onChange={e => setPhotographer(e.target.value)}
                                placeholder={me?.name || 'z. B. Boris Thienert'}
                                disabled={busy}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Event / Anlass</Label>
                            <Input
                                value={eventTitle}
                                onChange={e => setEventTitle(e.target.value)}
                                placeholder="z. B. KI-Barcamp / DIWODO"
                                disabled={busy}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Ort (automatisch aus GPS, falls vorhanden)</Label>
                            <Input
                                value={locationName}
                                onChange={e => setLocationName(e.target.value)}
                                placeholder="z. B. Dortmund"
                                disabled={busy}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Zusätzliche Schlagwörter (Komma-getrennt)</Label>
                            <Input
                                value={tagsInput}
                                onChange={e => setTagsInput(e.target.value)}
                                placeholder="Community, Bühne, Keynote"
                                disabled={busy}
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                            <Sparkles className="w-4 h-4 text-primary shrink-0" />
                            <div>
                                <p className="text-xs font-semibold text-foreground">
                                    DAM-Analyse & barrierefreier KI-Alt-Text (WCAG 2.2 / BITV 2.0)
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    Erzeugt Kategorie, Archiv-Beschreibung, Screenreader-Alt-Text & Schlagwörter
                                </p>
                            </div>
                        </div>
                        <Switch checked={runAi} onCheckedChange={setRunAi} disabled={busy} />
                    </div>

                    {busy && (
                        <div className="space-y-1.5">
                            <Progress value={progress} aria-label="Upload-Fortschritt" />
                            <p className="text-xs text-muted-foreground text-center">{statusText}</p>
                        </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                        <Button type="button" variant="outline" onClick={() => handleClose(false)} disabled={busy}>
                            Abbrechen
                        </Button>
                        <Button type="button" onClick={handleUpload} disabled={!items.length || busy}>
                            <Upload className="w-4 h-4 mr-2" />
                            {busy ? 'Wird analysiert & gespeichert …' : `${items.length || ''} in Mediathek importieren`.trim()}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
