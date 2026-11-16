import React, { useState, useEffect, useMemo } from 'react';
import { Input, Label, Switch, Button } from '@shadcn/ui';
import {
    CheckCircle2,
    Server,
    Database,
    ShieldCheck,
    Trash2,
    HardDrive,
    Lock,
} from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog.jsx';
import { ACCENTS } from '@/data/sample.js';

function formatBytes(bytes = 0) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 MB';
    const mb = n / (1024 * 1024);
    if (mb < 1) return `${Math.max(1, Math.round(n / 1024))} KB`;
    if (mb < 1024) return `${mb.toFixed(1).replace('.', ',')} MB`;
    return `${(mb / 1024).toFixed(2).replace('.', ',')} GB`;
}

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

export default function SettingsView({ org, setOrg, dark, setDark, onReset, usedBytes = 0, totalGb = 15 }) {
    const [name, setName] = useState(org?.name || 'AI COMPL1ZEN UG · Fotissimo');
    const [confirm, setConfirm] = useState(false);

    // 1. Grün als festen Standard-Akzent ermitteln
    const greenAccent = useMemo(() => {
        if (!Array.isArray(ACCENTS) || !ACCENTS.length) {
            return { id: 'green', label: 'Grün', hex: '#16a34a' };
        }
        return (
            ACCENTS.find(a =>
                /^(green|emerald|forest|mint|teal|gruen|grün)$/i.test(String(a.id || '')) ||
                /grün|gruen|green|emerald|wald|salbei|mint/i.test(String(a.label || ''))
            ) ||
            ACCENTS.find(a => /^#(16a34a|15803d|10b981|059669|22c55e|0d9488)/i.test(String(a.hex || ''))) ||
            ACCENTS[0]
        );
    }, []);

    useEffect(() => {
        if (org?.name) setName(org.name);
    }, [org?.name]);

    // 2. Falls in localStorage noch eine andere Akzentfarbe lag -> automatisch auf Grün umstellen
    useEffect(() => {
        if (greenAccent && org?.accent !== greenAccent.id && typeof setOrg === 'function') {
            setOrg(o => ({ ...o, accent: greenAccent.id }));
        }
    }, [greenAccent, org?.accent, setOrg]);

    // 3. Alte /space/...-Pfadleichen aus der Browser-Adresszeile bereinigen
    useEffect(() => {
        if (typeof window !== 'undefined' && window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/' + (window.location.hash || '#settings'));
        }
    }, []);

    const quotaGb = Number(totalGb) > 0 ? Number(totalGb) : 15;
    const totalBytes = quotaGb * 1024 * 1024 * 1024;
    const usagePercent = Math.min(100, ((Number(usedBytes) || 0) / totalBytes) * 100);

    return (
        <div className="max-w-3xl space-y-10 pb-12">
            <div>
                <h1 className="text-2xl font-bold text-foreground">Einstellungen</h1>
                <p className="text-sm text-muted-foreground mt-1">
                    Verwaltung von Organisation, Darstellung, Server-Speicher und Datenschutz.
                </p>
            </div>

            <Block title="Organisation & Erscheinungsbild">
                <div className="grid gap-6 sm:grid-cols-2">
                    <div className="space-y-1.5">
                        <Label htmlFor="org-name">Name der Organisation</Label>
                        <Input
                            id="org-name"
                            value={name}
                            onChange={e => setName(e.target.value)}
                            onBlur={() => {
                                const n = name.trim();
                                if (n && n !== org.name) setOrg(o => ({ ...o, name: n }));
                            }}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label>Akzentfarbe</Label>
                        <div className="flex items-center gap-3 h-10 px-3 rounded-md border border-border bg-muted/40">
                            <span
                                className="w-5 h-5 rounded-full shrink-0 ring-2 ring-offset-2 ring-offset-background ring-foreground/30"
                                style={{ background: greenAccent?.hex || '#16a34a' }}
                                aria-hidden="true"
                            />
                            <span className="text-sm font-medium text-foreground">
                                {greenAccent?.label || 'Grün'} (Standard)
                            </span>
                            <CheckCircle2 className="w-4 h-4 text-primary ml-auto" aria-hidden="true" />
                        </div>
                    </div>
                </div>

                <div className="pt-2 flex items-center gap-3">
                    <Switch id="dark" checked={!!dark} onCheckedChange={v => setDark(!!v)} />
                    <Label htmlFor="dark" className="font-normal cursor-pointer">
                        Dunkler Modus (Dark Mode) aktivieren
                    </Label>
                </div>
            </Block>

            <Block title="Speicherorte & Server-Infrastruktur">
                <div className="grid gap-3">
                    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                                <Database className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                                <div>
                                    <p className="text-sm font-bold text-foreground">
                                        Primärspeicher · PostgreSQL-Mediathek (fotissimo-postgres)
                                    </p>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                        Persistente Speicherung von HD-WebP-Vorschauen, Metadaten, Alben und Schlagwörtern über{' '}
                                        <span className="font-mono">api.fotissimo.compl1zen.de</span>.
                                    </p>
                                </div>
                            </div>
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Aktiv · Verbunden
                            </span>
                        </div>

                        <div className="space-y-1.5 pt-1">
                            <div className="flex justify-between text-xs text-muted-foreground">
                                <span>Aktuell belegtes Medienvolumen</span>
                                <span className="font-medium text-foreground">
                                    {formatBytes(usedBytes)} von {quotaGb} GB Kontingent
                                </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                    className="h-full bg-primary transition-all"
                                    style={{ width: `${Math.max(usagePercent > 0 ? 1.5 : 0, usagePercent)}%` }}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="rounded-lg border border-border bg-card p-4 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                            <Server className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                            <div>
                                <p className="text-sm font-bold text-foreground">
                                    DSGVO-konformes Hosting auf eigenem Linux-Server (Deutschland)
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    Betrieb auf dediziertem Ubuntu LTS VPS im deutschen IONOS-Rechenzentrum (TLS-verschlüsselt, geschlossene Datenbank-Ports).
                                </p>
                            </div>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Produktiv
                        </span>
                    </div>

                    <div className="rounded-lg border border-border bg-muted/30 p-4 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                            <HardDrive className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" />
                            <div>
                                <p className="text-sm font-bold text-foreground">
                                    S3-Objektspeicher für unkomprimierte RAW- & Video-Originale
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    Optionale Ausbaustufe für große Videodateien. Aktuell werden alle Uploads als hochauflösende 1280px-HD-WebP-Medien direkt in PostgreSQL gesichert.
                                </p>
                            </div>
                        </div>
                        <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground shrink-0">
                            Ausbaustufe
                        </span>
                    </div>
                </div>
            </Block>

            <Block title="Datenschutz & Rechtliche Hinweise (DSGVO)">
                <div className="rounded-lg border border-border bg-card p-5 space-y-4 text-sm text-foreground leading-relaxed">
                    <div className="flex items-start gap-3">
                        <ShieldCheck className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                        <div>
                            <p className="font-bold">Verantwortlicher im Sinne der DSGVO (Art. 4 Nr. 7)</p>
                            <p className="text-muted-foreground text-xs mt-0.5">
                                AI COMPL1ZEN UG (haftungsbeschränkt) · Vertreten durch Boris Thienert · Betrieb der Plattform{' '}
                                <span className="font-mono">fotissimo.compl1zen.de</span>.
                            </p>
                        </div>
                    </div>

                    <ul className="list-disc pl-5 space-y-2 text-sm text-foreground">
                        <li>
                            <strong>Datenhoheit & Serverstandort Deutschland:</strong> Sämtliche Kontodaten, Vorschaubilder und Metadaten werden ausschließlich auf unserem eigenen Linux-Server in einem deutschen Rechenzentrum (IONOS SE) verarbeitet und gespeichert.
                        </li>
                        <li>
                            <strong>Sichtbarkeit & Zugriffsschutz:</strong> Deine hochgeladenen Fotos und Metadaten sind geschützt und über deine persönliche Benutzer-ID in der Datenbank zugeordnet. Der Zugriff erfolgt ausschließlich über verschlüsselte HTTPS-Verbindungen.
                        </li>
                        <li>
                            <strong>Keine biometrische Gesichtserkennung:</strong> Personen werden ausschließlich mit manuell vergebenen Vornamen getaggt. Es findet zu keinem Zeitpunkt eine biometrische Vermessung oder automatische Gesichtserkennung statt.
                        </li>
                        <li>
                            <strong>Datensparsame KI-Analyse:</strong> Die optionale Bildanalyse erzeugt lediglich sachliche Schlagwörter, eine Bildbeschreibung sowie erkannten Text (OCR) und identifiziert keine natürlichen Personen.
                        </li>
                        <li>
                            <strong>Technisch notwendige Cookies (Kein Tracking):</strong> Zur Anmeldung verwendet Fotissimo ausschließlich ein kryptografisch signiertes Session-Cookie (<span className="font-mono text-xs">HttpOnly</span>, <span className="font-mono text-xs">Secure</span>). Es werden keine Analyse-, Werbe- oder Drittanbieter-Tracker eingesetzt.
                        </li>
                        <li>
                            <strong>Recht auf Löschung (Art. 17 DSGVO):</strong> Jedes Medium kann einzeln über das Papierkorb-Symbol oder gesammelt über die Funktion unten sofort und unwiderruflich aus der Server-Datenbank gelöscht werden.
                        </li>
                    </ul>

                    <div className="pt-2 border-t border-border flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                            <Lock className="w-3.5 h-3.5" /> TLS-verschlüsselte Übertragung
                        </span>
                        <a
                            href="https://www.chancen-der-ki.de"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline hover:text-foreground"
                        >
                            Impressum & vollständige Datenschutzerklärung (AI COMPL1ZEN UG)
                        </a>
                    </div>
                </div>
            </Block>

            <Block title="Mediathek zurücksetzen (Gefahrenzone)">
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-3">
                    <p className="text-sm text-foreground max-w-xl">
                        <strong>Achtung:</strong> Diese Funktion löscht alle deine bisher hochgeladenen Fotos, Vorschauen und Metadaten <strong>dauerhaft und unwiderruflich</strong> aus der PostgreSQL-Datenbank auf dem Server sowie aus diesem Browser.
                    </p>
                    <Button variant="outline" className="text-destructive border-destructive/40 hover:bg-destructive/10" onClick={() => setConfirm(true)}>
                        <Trash2 className="w-4 h-4 mr-2" />
                        Gesamte Mediathek unwiderruflich leeren
                    </Button>
                </div>
            </Block>

            <ConfirmDialog
                open={confirm}
                onOpenChange={setConfirm}
                destructive
                title="Gesamte Mediathek unwiderruflich löschen?"
                description="Alle deine hochgeladenen Bilder und Metadaten werden endgültig aus der Server-Datenbank (fotissimo-postgres) gelöscht. Dieser Vorgang kann nicht rückgängig gemacht werden."
                confirmLabel="Endgültig löschen"
                onConfirm={onReset}
            />
        </div>
    );
}
