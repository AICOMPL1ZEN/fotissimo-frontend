import React from 'react';
import { FolderOpen } from 'lucide-react';

export default function SharedView({ me, photos, albums, shares, renderGrid }) {
    const myName = me?.name || me?.email;
    const others = photos.filter(p => (p.uploadedById ? p.uploadedById !== me?.id : !!p.uploadedBy && p.uploadedBy !== myName));
    const sharedAlbums = albums.filter(a => shares[a.id] === 'all');

    return (
        <section className="space-y-8">
            <header>
                <h1 className="text-2xl font-bold text-foreground">Geteilt</h1>
                <p className="text-sm text-muted-foreground max-w-2xl">
                    Alles, was in der Fotissimo-Mediathek deiner Organisation bereitgestellt wird, sehen alle berechtigten Mitglieder. Hier findest du die Beiträge der anderen und deine freigegebenen Alben.
                </p>
            </header>
            <div className="space-y-3">
                <h2 className="text-lg font-bold text-foreground">Freigegebene Alben · {sharedAlbums.length}</h2>
                {sharedAlbums.length ? (
                    <ul className="flex flex-wrap gap-2">
                        {sharedAlbums.map(a => (
                            <li key={a.id}>
                                <a href={`#album/${a.id}`} className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted">
                                    <FolderOpen className="w-4 h-4 text-muted-foreground" aria-hidden />{a.name}
                                    <span className="text-xs text-muted-foreground tabular-nums">{a.photoIds.length}</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                ) : <p className="text-sm text-muted-foreground">Noch keine Alben freigegeben.</p>}
            </div>
            <div className="space-y-3">
                <h2 className="text-lg font-bold text-foreground">Von anderen Mitgliedern · {others.length}</h2>
                {renderGrid(others, <p className="text-sm text-muted-foreground">Noch keine Beiträge anderer Mitglieder.</p>)}
            </div>
        </section>
    );
}
