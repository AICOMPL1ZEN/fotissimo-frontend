import React from 'react';
import { Progress } from '@shadcn/ui';
import { CheckCircle2, Clock } from 'lucide-react';
import { formatBytes } from '@/lib/exif.js';

export const STORAGE_PROVIDERS = [
    { id: 'nuwacom', name: 'Fotissimo-Mediathek (Vorschau)', detail: 'Aktuell sitzungsbasiert im Browser · S3-Anbindung folgt', released: true },
    { id: 'own-server', name: 'Eigener Server in Deutschland', detail: 'DSGVO-konformes Hosting auf eigenem Linux-Server (AI COMPL1ZEN)', released: false },
    { id: 'onedrive', name: 'OneDrive', detail: 'Nur vorbereitet, keine Anbindung', released: false },
];

export default function StorageTargets({ usedBytes, totalGb }) {
    const pct = Math.min(100, (usedBytes / (totalGb * 1024 ** 3)) * 100);
    return (
        <ul className="divide-y divide-border rounded-md border border-border">
            {STORAGE_PROVIDERS.map(p => (
                <li key={p.id} className="flex items-start gap-3 p-4">
                    {p.released
                        ? <CheckCircle2 className="w-5 h-5 mt-0.5 text-primary shrink-0" aria-hidden />
                        : <Clock className="w-5 h-5 mt-0.5 text-muted-foreground shrink-0" aria-hidden />}
                    <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-sm font-bold text-foreground">
                            {p.name}
                            <span className="ml-2 text-xs font-normal text-muted-foreground">{p.released ? 'Aktiv' : 'In Vorbereitung'}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">{p.detail}</p>
                        {p.released && (
                            <div className="pt-1 space-y-1 max-w-sm">
                                <Progress value={pct} className="h-1.5" aria-label="Speicherbelegung" />
                                <p className="text-xs text-muted-foreground">{formatBytes(usedBytes)} von {totalGb} GB (konfiguriertes Kontingent)</p>
                            </div>
                        )}
                    </div>
                </li>
            ))}
        </ul>
    );
}
