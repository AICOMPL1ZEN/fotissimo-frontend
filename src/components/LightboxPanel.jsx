import React, { useState, useEffect } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent, Input, Label, Textarea, cn } from '@shadcn/ui';
import { X, Sparkles } from 'lucide-react';
import { formatBytes } from '@/lib/exif.js';
import { formatDateTime } from '@/lib/date.js';

function Field({ id, label, value, onCommit, placeholder, multiline }) {
    const [v, setV] = useState(value);
    useEffect(() => setV(value), [value]);
    const Comp = multiline ? Textarea : Input;
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
            <Comp id={id} value={v} placeholder={placeholder} rows={multiline ? 3 : undefined}
                onChange={e => setV(e.target.value)}
                onBlur={() => { if (v !== value) onCommit(v); }}
                onKeyDown={e => { if (!multiline && e.key === 'Enter') e.currentTarget.blur(); }} />
        </div>
    );
}

function Chip({ children, onRemove, removeLabel, muted }) {
    return (
        <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs', muted ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary')}>
            {children}
            {onRemove && (
                <button type="button" onClick={onRemove} aria-label={removeLabel} className="rounded-full hover:text-foreground">
                    <X className="w-3 h-3" />
                </button>
            )}
        </span>
    );
}

const show = v => (Array.isArray(v) ? v.join(', ') || '–' : v === '' || v == null ? '–' : String(v));

export default function LightboxPanel({ item, onUpdate }) {
    const [tagDraft, setTagDraft] = useState('');
    const m = item.meta || {};
    const dismissed = item.dismissedTags || [];
    const aiTags = (item.aiTags || []).filter(t => !dismissed.includes(t));
    const tags = item.tags || [];

    const addTag = () => {
        const t = tagDraft.trim();
        if (t && !tags.includes(t)) onUpdate({ tags: [...tags, t] });
        setTagDraft('');
    };

    const infos = [
        ['Datei', m.fileName], ['Format', m.format], ['Größe', m.fileSize && formatBytes(m.fileSize)],
        ['Abmessungen', m.width && `${m.width} × ${m.height} px`], ['Dauer', m.duration && `${Math.round(m.duration)} s`],
        ['Aufgenommen', m.dateTaken && formatDateTime(m.dateTaken)], ['Kamera', [m.make, m.model].filter(Boolean).join(' ')],
        ['Objektiv', m.lens], ['Belichtung', m.exposure], ['Blende', m.fNumber && `f/${m.fNumber}`], ['ISO', m.iso],
        ['Brennweite', m.focalLength && `${m.focalLength} mm`], ['Autor', m.artist], ['Software', m.software],
        ['GPS', m.gps && `${m.gps.lat.toFixed(5)}, ${m.gps.lon.toFixed(5)}`],
        ['Hochgeladen von', item.uploadedBy], ['Hochgeladen am', item.uploadedAt && formatDateTime(item.uploadedAt)],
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
                <Field id="f-title" label="Titel" value={item.title || ''} onCommit={v => onUpdate({ title: v })} />
                <Field id="f-place" label="Ort" value={item.place || ''} placeholder="z. B. Köln, Rheinufer" onCommit={v => onUpdate({ place: v })} />
                <Field id="f-people" label="Personen (nur Vornamen, durch Komma getrennt)" value={(item.people || []).join(', ')}
                    onCommit={v => onUpdate({ people: v.split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean) })} />
                <div className="space-y-1.5">
                    <Label htmlFor="f-tag" className="text-xs text-muted-foreground">Eigene Tags</Label>
                    <div className="flex flex-wrap gap-1.5">
                        {tags.map(t => <Chip key={t} removeLabel={`Tag ${t} entfernen`} onRemove={() => onUpdate({ tags: tags.filter(x => x !== t) })}>{t}</Chip>)}
                    </div>
                    <Input id="f-tag" value={tagDraft} onChange={e => setTagDraft(e.target.value)} placeholder="Tag eingeben, Enter"
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} />
                </div>
                <div className="space-y-1.5">
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Sparkles className="w-3.5 h-3.5" aria-hidden />KI-Schlagwörter</p>
                    {aiTags.length ? (
                        <div className="flex flex-wrap gap-1.5">
                            {aiTags.map(t => <Chip key={t} muted removeLabel={`Schlagwort ${t} verwerfen`} onRemove={() => onUpdate({ dismissedTags: [...dismissed, t] })}>{t}</Chip>)}
                        </div>
                    ) : <p className="text-xs text-muted-foreground">Keine KI-Schlagwörter vorhanden.</p>}
                </div>
                <Field id="f-caption" label="Beschreibung" multiline value={item.aiCaption || ''} onCommit={v => onUpdate({ aiCaption: v })} />
                {item.aiText && (
                    <div className="space-y-1">
                        <p className="text-xs text-muted-foreground">Erkannter Text im Bild</p>
                        <p className="text-sm text-foreground whitespace-pre-wrap border-l-2 border-border pl-3">{item.aiText}</p>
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
                                <p className="text-foreground"><span className="font-bold">{h.label}:</span> {show(h.from)} → {show(h.to)}</p>
                            </li>
                        ))}
                    </ol>
                ) : <p className="text-sm text-muted-foreground">Seit dem Upload wurde nichts geändert.</p>}
                <p className="text-xs text-muted-foreground mt-4">Bearbeitungen nach dem Upload werden in diesem Browser gespeichert.</p>
            </TabsContent>
        </Tabs>
    );
}