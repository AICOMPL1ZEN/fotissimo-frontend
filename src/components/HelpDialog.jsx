import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@shadcn/ui';
import Logo from '@/components/Logo.jsx';

export const FOTISSIMO_VERSION = '1.4.0';

const TOPICS = [
    [
        'DAM-Upload & automatische Bildanalyse',
        'Über „Hochladen“ importierst du Fotos und Videos per Drag & Drop. Fotissimo erzeugt automatisch eine schnelle 1280px-WebP-Vorschau, liest EXIF-Kameradaten, Objektiv, Belichtung sowie GPS-Orte aus und vergibt passende Kategorien und KI-Schlagwörter.',
    ],
    [
        'Barrierefreie KI-Alt-Texte (WCAG 2.2 / BITV 2.0)',
        'Für jedes Bild wird automatisch ein screenreader-tauglicher Alternativtext ohne redundante Floskeln („Bild von…“) oder Dateinamen erzeugt. In der Detailansicht kannst du den Einsatzkontext (Standard, Redaktionell, Produkt/Detail, Porträt/Team oder Dekorativ alt="") wählen, die Qualität live prüfen und den Alt-Text oder ein fertiges HTML-<img>-Snippet mit einem Klick kopieren.',
    ],
    [
        'Gemeinsame Server-Mediathek (PostgreSQL)',
        'Alle Uploads, Favoriten, Alben, Bewertungen, Beschreibungen und Alt-Texte werden zentral und DSGVO-konform in der Fotissimo-Datenbank auf dem deutschen Server gespeichert.',
    ],
    [
        'Teilen & sichere Gast-Freigaben (QR-Code & Link)',
        'Unter „Geteilt“ oder direkt im Bild kannst du Medien für andere Fotissimo-Nutzer:innen freigeben oder einen öffentlichen Gast-Link (inkl. QR-Code) erzeugen. Externe Gäste benötigen kein Konto; GPS-Koordinaten werden im Gast-Link standardmäßig zum Schutz der Privatsphäre ausgeblendet. Freigaben lassen sich jederzeit mit einem Klick widerrufen.',
    ],
    [
        'Volltext- & Metadatensuche',
        'Die Suche findet Titel, Orte, Datum, Personen, eigene Tags, KI-Schlagwörter, erkannte Texte im Bild sowie Kamera- und Objektivmodelle. Auch kleine Tippfehler werden erkannt.',
    ],
    [
        'Herunterladen & Löschen',
        'In der Detailansicht oder über die Mehrfachauswahl kannst du Medien herunterladen. Beim Löschen werden Einträge nach Bestätigung dauerhaft aus der Server-Mediathek entfernt.',
    ],
    [
        'Tastatursteuerung & Barrierefreiheit',
        'In der Detailansicht wechselst du mit den Pfeiltasten (← / →) zwischen Aufnahmen und schließt Dialoge mit Esc. Alle Bedienelemente sind vollständig per Tastatur und Screenreader zugänglich.',
    ],
];

export default function HelpDialog({ open, onOpenChange }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <Logo className="h-10 self-start mb-1" alt="" />
                    <DialogTitle>So funktioniert Fotissimo</DialogTitle>
                    <DialogDescription>
                        Digital Asset Management (DAM) &amp; barrierefreie Mediathek deiner Organisation.
                    </DialogDescription>
                </DialogHeader>
                <dl className="space-y-3.5 max-h-[62vh] overflow-y-auto pr-1">
                    {TOPICS.map(([t, d]) => (
                        <div key={t} className="border-b border-border/60 pb-2.5 last:border-b-0 last:pb-0">
                            <dt className="text-sm font-bold text-foreground">{t}</dt>
                            <dd className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">{d}</dd>
                        </div>
                    ))}
                </dl>
                <div className="pt-2 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Fotissimo v{FOTISSIMO_VERSION} · WCAG 2.2 / BITV 2.0 Ready</span>
                    <span>AI COMPL1ZEN UG (haftungsbeschränkt)</span>
                </div>
            </DialogContent>
        </Dialog>
    );
}
