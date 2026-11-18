import React, { useState, useEffect } from 'react';
import {
    Tabs, TabsList, TabsTrigger, TabsContent,
    Input, Label, Textarea, Button, Switch, cn,
} from '@shadcn/ui';
import { X, Sparkles, Copy, Code2, CheckCircle2, AlertTriangle, RefreshCw, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { formatBytes } from '@/lib/exif.js';
import { formatDateTime } from '@/lib/date.js';
import {
    ALT_TEXT_CONTEXTS,
    buildContextualAltText,
    evaluateAltTextQuality,
    sanitizeAltText,
} from '@/lib/analyze.js';

function Field({ id, label, value, onCommit, placeholder, multiline }) {
    const [v, setV] = useState(value);
    useEffect(() => setV(value), [value]);
    const Comp = multiline ? Textarea : Input;
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
            <Comp
                id={id}
                value={v}
                placeholder={placeholder}
                rows={multiline ? 3 : undefined}
                onChange={e => setV(e.target.value)}
                onBlur={() => { if (v !== value) onCommit(v); }}
                onKeyDown={e => { if (!multiline && e.key === 'Enter') e.currentTarget.blur(); }}
            />
        </div>
    );
}

function Chip({ children, onRemove, removeLabel, muted }) {
    return (
        <span className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs',
            muted ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary'
        )}>
            {children}
            {onRemove && (
                <button
                    type="button"
                    onClick={onRemove}
                    aria-label={removeLabel}
                    className="rounded-full hover:text-foreground"
                >
                    <X className="w-3 h-3" />
                </button>
            )}
        </span>
    );
}

const show = v => (Array.isArray(v) ? v.join(', ') || '–' : v === '' || v == null ? '–' : String(v));

export default function LightboxPanel({ item, onUpdate }) {
    const [tagDraft, setTagDraft] = useState('');
    const [altDraft, setAltDraft] = useState(item.altText || '');
    const m = item.meta || {};
    const dismissed = item.dismissedTags || [];
    const aiTags = (item.aiTags || []).filter(t => !dismissed.includes(t));
    const tags = item.tags || [];
    const isDecorative = Boolean(item.isDecorative);
    const altContext = item.altContext || (isDecorative ? 'decorative' : 'standard');

    useEffect(() => {
        setAltDraft(item.altText || '');
    }, [item.id, item.altText]);

    const addTag = () => {
        const t = tagDraft.trim();
        if (t && !tags.includes(t)) onUpdate({ tags: [...tags, t] });
        setTagDraft('');
    };

    const buildContextMeta = () => ({
        category: tags[0] || aiTags[0] || 'Event & Konferenz',
        title: item.title || m.fileName || '',
        filename: m.fileName || item.title || '',
        event: tags[1] || '',
        location: item.place || '',
        caption: item.aiCaption || item.notes || '',
        altText: altDraft || item.altText || '',
        text: item.aiText || '',
        tags: [...tags, ...aiTags],
        isDecorative,
    });

    const handleContextChange = (nextContextId) => {
        if (nextContextId === 'decorative') {
            setAltDraft('');
            onUpdate({
                isDecorative: true,
                altContext: 'decorative',
                altText: '',
            });
            toast.success('Als dekoratives Bild (alt="") markiert');
            return;
        }

        const generated = buildContextualAltText(
            { ...buildContextMeta(), isDecorative: false, altText: '' },
            nextContextId
        );
        setAltDraft(generated);
        onUpdate({
            isDecorative: false,
            altContext: nextContextId,
            altText: generated,
        });
    };

    const handleRegenerateAlt = () => {
        const targetContext = altContext === 'decorative' ? 'standard' : altContext;
        const generated = buildContextualAltText(
            { ...buildContextMeta(), isDecorative: false, altText: '' },
            targetContext
        );
        setAltDraft(generated);
        onUpdate({
            isDecorative: false,
            altContext: targetContext,
            altText: generated,
        });
        toast.success('Barrierefreier Alt-Text neu abgeleitet');
    };

    const handleToggleDecorative = (checked) => {
        if (checked) {
            setAltDraft('');
            onUpdate({
                isDecorative: true,
                altContext: 'decorative',
                altText: '',
            });
        } else {
            const restored = sanitizeAltText(
                item.aiAltText ||
                buildContextualAltText({ ...buildContextMeta(), isDecorative: false, altText: '' }, 'standard')
            );
            setAltDraft(restored);
            onUpdate({
                isDecorative: false,
                altContext: 'standard',
                altText: restored,
            });
        }
    };

    const handleCopyAlt = async () => {
        const valueToCopy = isDecorative ? '' : (altDraft || '').trim();
        try {
            await navigator.clipboard.writeText(valueToCopy);
            toast.success(
                isDecorative
                    ? 'Leerer Alt-Text (dekorativ) in Zwischenablage kopiert'
                    : 'Barrierefreier Alt-Text kopiert'
            );
        } catch {
            toast.error('Kopieren nicht möglich');
        }
    };

    const handleCopyHtmlSnippet = async () => {
        const safeAlt = isDecorative
            ? ''
            : String(altDraft || '').trim().replace(/"/g, '&quot;');
        const fileRef = m.fileName || `${(item.title || 'bild').toLowerCase().replace(/\s+/g, '-')}.jpg`;
        const roleAttr = isDecorative ? ' role="presentation"' : '';
        const snippet = `<img src="${fileRef}" alt="${safeAlt}"${roleAttr} loading="lazy" />`;
        try {
            await navigator.clipboard.writeText(snippet);
            toast.success('HTML <img>-Snippet mit Alt-Attribut kopiert');
        } catch {
            toast.error('Kopieren nicht möglich');
        }
    };

    const quality = evaluateAltTextQuality(altDraft, isDecorative);
    const activeContextObj = ALT_TEXT_CONTEXTS.find(c => c.id === altContext) || ALT_TEXT_CONTEXTS[0];

    const gpsLat = m.gps?.lat ?? m.lat ?? m.gpsLat;
    const gpsLon = m.gps?.lon ?? m.lng ?? m.gpsLng;
    const gpsString =
        Number.isFinite(Number(gpsLat)) && Number.isFinite(Number(gpsLon))
            ? `${Number(gpsLat).toFixed(5)}, ${Number(gpsLon).toFixed(5)}`
            : null;

    const cameraString = m.camera || [m.make, m.model].filter(Boolean).join(' ');
    const apertureString = m.aperture || (m.fNumber ? `f/${m.fNumber}` : '');
    const focalString =
        m.focalLength && String(m.focalLength).includes('mm')
            ? m.focalLength
            : m.focalLength
                ? `${m.focalLength} mm`
                : '';

    const infos = [
        ['Datei', m.fileName],
        ['Format', m.format || m.mimeType],
        ['Größe', m.fileSize && formatBytes(m.fileSize)],
        ['Abmessungen', m.width && `${m.width} × ${m.height} px`],
        ['Dauer', m.duration && `${Math.round(m.duration)} s`],
        ['Aufgenommen', m.dateTaken && formatDateTime(m.dateTaken)],
        ['Kamera', cameraString],
        ['Objektiv', m.lens],
        ['Belichtung', m.shutter || m.exposure],
        ['Blende', apertureString],
        ['ISO', m.iso],
        ['Brennweite', focalString],
        ['Autor', m.artist],
        ['Software', m.software],
        ['GPS', gpsString],
        ['Hochgeladen von', item.uploadedBy],
        ['Hochgeladen am', item.uploadedAt && formatDateTime(item.uploadedAt)],
        ['Zuletzt bearbeitet', item.lastEditedAt && `${formatDateTime(item.lastEditedAt)} · ${item.lastEditedBy}`],
    ].filter(([, v]) => v);

    const history = [...(item.history || [])].reverse();

    return (
        <Tabs defaultValue="details">
            <TabsList className="w-full">
                <TabsTrigger value="details" className="flex-1">Details</TabsTrigger>
                <TabsTrigger value="infos" className="flex-1">Datei-Infos</TabsTrigger>
                <TabsTrigger value="history" className="flex-1">Verlauf</TabsTrigger>
            </TabsList>

            <TabsContent value="details" className="space-y-4 pt-3">
                <Field
                    id="f-title"
                    label="Titel"
                    value={item.title || ''}
                    onCommit={v => onUpdate({ title: v })}
                />

                {/* Barrierefreiheit (WCAG 2.2 / BITV 2.0) */}
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="f-alttext" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden />
                            Barrierefreier Alt-Text (WCAG / BITV)
                        </Label>
                        <span
                            className={cn(
                                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
                                quality.status === 'ok'
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : quality.status === 'warn'
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                        : 'bg-destructive/15 text-destructive'
                            )}
                        >
                            {quality.status === 'ok' ? (
                                <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden />
                            ) : (
                                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden />
                            )}
                            {quality.badge}
                        </span>
                    </div>

                    {/* Kontext-Auswahl */}
                    <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground block">
                            Einsatzkontext (passt Vorschlag automatisch an):
                        </span>
                        <div className="flex flex-wrap gap-1">
                            {ALT_TEXT_CONTEXTS.map(ctx => {
                                const active = altContext === ctx.id;
                                return (
                                    <button
                                        key={ctx.id}
                                        type="button"
                                        onClick={() => handleContextChange(ctx.id)}
                                        className={cn(
                                            'rounded-md px-2 py-1 text-[11px] font-medium transition-colors border',
                                            active
                                                ? 'bg-primary text-primary-foreground border-primary'
                                                : 'bg-background text-muted-foreground border-border hover:text-foreground'
                                        )}
                                    >
                                        {ctx.id === 'standard'
                                            ? 'Standard'
                                            : ctx.id === 'editorial'
                                                ? 'Redaktionell'
                                                : ctx.id === 'product'
                                                    ? 'Produkt/Detail'
                                                    : ctx.id === 'portrait'
                                                        ? 'Porträt/Team'
                                                        : 'Dekorativ'}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-[11px] text-muted-foreground">{activeContextObj.hint}</p>
                    </div>

                    {/* Dekorativ-Schalter */}
                    <div className="flex items-center justify-between rounded-md border border-border bg-background/70 px-2.5 py-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                            <EyeOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden />
                            <span className="text-xs text-foreground truncate">
                                Rein dekoratives Bild (<code className="text-[11px]">alt=&quot;&quot;</code>)
                            </span>
                        </div>
                        <Switch
                            checked={isDecorative}
                            onCheckedChange={handleToggleDecorative}
                            aria-label="Als dekoratives Bild ohne Vorlesetext markieren"
                        />
                    </div>

                    {/* Editierbares Alt-Text-Feld */}
                    {!isDecorative && (
                        <div className="space-y-1">
                            <Textarea
                                id="f-alttext"
                                rows={3}
                                value={altDraft}
                                placeholder="Präzise Bildbeschreibung für Screenreader (ohne „Bild von…“)…"
                                onChange={e => setAltDraft(e.target.value)}
                                onBlur={() => {
                                    const cleaned = sanitizeAltText(altDraft);
                                    setAltDraft(cleaned);
                                    if (cleaned !== (item.altText || '')) {
                                        onUpdate({ altText: cleaned, isDecorative: false });
                                    }
                                }}
                            />
                            <p className="text-[11px] text-muted-foreground">{quality.hint}</p>
                        </div>
                    )}

                    {/* Aktionen: Neu ableiten + Kopieren */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {!isDecorative && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs px-2.5"
                                onClick={handleRegenerateAlt}
                            >
                                <RefreshCw className="w-3 h-3 mr-1.5" />
                                Vorschlag erzeugen
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-7 text-xs px-2.5"
                            onClick={handleCopyAlt}
                        >
                            <Copy className="w-3 h-3 mr-1.5" />
                            Alt-Text kopieren
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs px-2.5"
                            onClick={handleCopyHtmlSnippet}
                        >
                            <Code2 className="w-3 h-3 mr-1.5" />
                            HTML &lt;img&gt;
                        </Button>
                    </div>
                </div>

                <Field
                    id="f-place"
                    label="Ort"
                    value={item.place || ''}
                    placeholder="z. B. Dortmund, Phoenix-See"
                    onCommit={v => onUpdate({ place: v })}
                />
                <Field
                    id="f-people"
                    label="Personen (nur Vornamen, durch Komma getrennt)"
                    value={(item.people || []).join(', ')}
                    onCommit={v => onUpdate({
                        people: v.split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean),
                    })}
                />
                <div className="space-y-1.5">
                    <Label htmlFor="f-tag" className="text-xs text-muted-foreground">Eigene Tags</Label>
                    <div className="flex flex-wrap gap-1.5">
                        {tags.map(t => (
                            <Chip
                                key={t}
                                removeLabel={`Tag ${t} entfernen`}
                                onRemove={() => onUpdate({ tags: tags.filter(x => x !== t) })}
                            >
                                {t}
                            </Chip>
                        ))}
                    </div>
                    <Input
                        id="f-tag"
                        value={tagDraft}
                        onChange={e => setTagDraft(e.target.value)}
                        placeholder="Tag eingeben, Enter"
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }}
                    />
                </div>
                <div className="space-y-1.5">
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden />
                        KI-Schlagwörter
                    </p>
                    {aiTags.length ? (
                        <div className="flex flex-wrap gap-1.5">
                            {aiTags.map(t => (
                                <Chip
                                    key={t}
                                    muted
                                    removeLabel={`Schlagwort ${t} verwerfen`}
                                    onRemove={() => onUpdate({ dismissedTags: [...dismissed, t] })}
                                >
                                    {t}
                                </Chip>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-muted-foreground">Keine KI-Schlagwörter vorhanden.</p>
                    )}
                </div>
                <Field
                    id="f-caption"
                    label="Archiv-Beschreibung (Bildunterschrift)"
                    multiline
                    value={item.aiCaption || ''}
                    onCommit={v => onUpdate({ aiCaption: v })}
                />
                {item.aiText && (
                    <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Erkannter Text im Bild</p>
                        <p className="text-sm text-foreground whitespace-pre-wrap border-l-2 border-border pl-3">
                            {item.aiText}
                        </p>
                    </div>
                )}
            </TabsContent>

            <TabsContent value="infos" className="pt-3">
                <dl className="divide-y divide-border text-sm">
                    {infos.map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-4 py-1.5">
                            <dt className="text-muted-foreground shrink-0">{k}</dt>
                            <dd className="text-foreground text-right break-all">{v}</dd>
                        </div>
                    ))}
                </dl>
            </TabsContent>

            <TabsContent value="history" className="pt-3">
                {history.length ? (
                    <ol className="space-y-3">
                        {history.map((h, idx) => (
                            <li key={idx} className="text-sm border-l-2 border-border pl-3">
                                <p className="text-xs text-muted-foreground">{formatDateTime(h.at)} · {h.by}</p>
                                <p className="text-foreground">
                                    <span className="font-bold">{h.label}:</span> {show(h.from)} → {show(h.to)}
                                </p>
                            </li>
                        ))}
                    </ol>
                ) : (
                    <p className="text-sm text-muted-foreground">Seit dem Upload wurde nichts geändert.</p>
                )}
                <p className="text-xs text-muted-foreground mt-4">
                    Bearbeitungen werden automatisch mit der Fotissimo-Serverdatenbank synchronisiert.
                </p>
            </TabsContent>
        </Tabs>
    );
}
