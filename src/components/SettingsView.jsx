import React, { useState, useEffect } from 'react';
import { Input, Label, Switch, Button, cn } from '@shadcn/ui';
import { Check, RotateCcw } from 'lucide-react';
import StorageTargets from '@/components/StorageTargets.jsx';
import ConfirmDialog from '@/components/ConfirmDialog.jsx';
import { ACCENTS } from '@/data/sample.js';

function Block({ title, children }) {
    return (
        <section className="space-y-3">
            <header className="flex items-baseline gap-3">
                <h2 className="text-base font-bold text-foreground">{title}</h2>
                <div className="h-px flex-1 bg-border" />
            </header>
            {children}
        </section>
    );
}

export default function SettingsView({ org, setOrg, dark, setDark, onReset, usedBytes, totalGb }) {
    const [name, setName] = useState(org.name);
    const [confirm, setConfirm] = useState(false);
    useEffect(() => setName(org.name), [org.name]);

    return (
        <div className="max-w-3xl space-y-10">
            <h1 className="text-2xl font-bold text-foreground">Einstellungen</h1>

            <Block title="Organisation">
                <div className="space-y-1.5 max-w-sm">
                    <Label htmlFor="org-name">Name</Label>
                    <Input id="org-name" value={name} onChange={e => setName(e.target.value)}
                        onBlur={() => { const n = name.trim(); if (n && n !== org.name) setOrg(o => ({ ...o, name: n })); }} />
                </div>
                <div className="space-y-1.5">
                    <p className="text-sm font-bold text-foreground">Akzentfarbe</p>
                    <div className="flex gap-3" role="radiogroup" aria-label="Akzentfarbe">
                        {ACCENTS.map(a => (
                            <button key={a.id} type="button" role="radio" aria-checked={org.accent === a.id} aria-label={a.label}
                                onClick={() => setOrg(o => ({ ...o, accent: a.id }))}
                                className={cn('w-9 h-9 rounded-full flex items-center justify-center ring-offset-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    org.accent === a.id && 'ring-2 ring-foreground')}
                                style={{ background: a.hex }}>
                                {org.accent === a.id && <Check className="w-4 h-4 text-background" aria-hidden />}
                            </button>
                        ))}
                    </div>
                </div>
            </Block>

            <Block title="Darstellung">
                <div className="flex items-center gap-3">
                    <Switch id="dark" checked={!!dark} onCheckedChange={v => setDark(!!v)} />
                    <Label htmlFor="dark" className="font-normal">Dunkler Modus</Label>
                </div>
            </Block>

            <Block title="Speicherorte">
                <StorageTargets usedBytes={usedBytes} totalGb={totalGb} />
            </Block>

            <Block title="Datenschutz">
                <ul className="list-disc pl-5 space-y-1 text-sm text-foreground">
                    <li>Uploads sind für alle Mitglieder dieses Workspaces sichtbar.</li>
                    <li>Personen werden nur mit manuell vergebenen Vornamen angezeigt, es gibt keine Gesichtserkennung.</li>
                    <li>Die KI erzeugt nur Schlagwörter, eine Beschreibung und erkannten Text und benennt keine Personen.</li>
                    <li>Favoriten, Alben und spätere Bearbeitungen bleiben in diesem Browser.</li>
                </ul>
            </Block>

            <Block title="Galerie zurücksetzen">
                <p className="text-sm text-muted-foreground max-w-xl">
                    Blendet alle bisherigen Elemente für dich aus, auf allen Geräten. Für andere Mitglieder bleibt alles sichtbar, Dateien werden nicht gelöscht.
                </p>
                <Button variant="outline" className="text-destructive" onClick={() => setConfirm(true)}>
                    <RotateCcw className="w-4 h-4 mr-2" />Für mich zurücksetzen
                </Button>
            </Block>

            <ConfirmDialog open={confirm} onOpenChange={setConfirm} destructive
                title="Galerie für dich zurücksetzen?"
                description="Alle bisher hochgeladenen Elemente werden für dich ausgeblendet. Das lässt sich nicht rückgängig machen."
                confirmLabel="Zurücksetzen" onConfirm={onReset} />
        </div>
    );
}