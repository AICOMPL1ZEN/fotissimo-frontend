import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@shadcn/ui';
import Logo from '@/components/Logo.jsx';

const TOPICS = [
    ['Hochladen', 'Über „Hochladen“ wählst du Fotos oder Videos (bis 25 MB, Videos bis 120 Sekunden). Vorschau, Datei-Infos und KI-Schlagwörter werden direkt erzeugt.'],
    ['Gemeinsame Mediathek', 'Uploads werden in der Fotissimo-Mediathek deiner Organisation bereitgestellt – inklusive Vorschau, bereinigter Kamera-Infos und KI-Schlagwörtern.'],
    ['Suchen', 'Die Suche findet Titel, Orte, Datum, Vornamen, Tags, KI-Schlagwörter, Text im Bild und Kameradaten. Kleine Tippfehler sind erlaubt.'],
    ['Favoriten und Alben', 'Favoriten, Alben und spätere Bearbeitungen werden in diesem Browser gespeichert.'],
    ['Ausblenden', 'Ausgeblendete Elemente verschwinden für dich in diesem Browser. Dateien werden dabei nicht gelöscht.'],
    ['Herunterladen', 'In der Detailansicht oder über die Mehrfachauswahl (bis zu 5 Elemente) kannst du Dateien direkt herunterladen.'],
    ['Tastatur', 'In der Detailansicht blätterst du mit den Pfeiltasten, Esc schließt.'],
];

export default function HelpDialog({ open, onOpenChange }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <Logo className="h-10 self-start mb-1" alt="" />
                    <DialogTitle>So funktioniert Fotissimo</DialogTitle>
                    <DialogDescription>Die gemeinsame Foto- und Videogalerie deiner Organisation.</DialogDescription>
                </DialogHeader>
                <dl className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                    {TOPICS.map(([t, d]) => (
                        <div key={t}>
                            <dt className="text-sm font-bold text-foreground">{t}</dt>
                            <dd className="text-sm text-muted-foreground">{d}</dd>
                        </div>
                    ))}
                </dl>
            </DialogContent>
        </Dialog>
    );
}
