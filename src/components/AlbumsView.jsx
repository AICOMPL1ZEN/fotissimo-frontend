import React, { useState } from 'react';
import { Button, Input, Switch, Label, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@shadcn/ui';
import { Plus, Trash2, ArrowLeft, Images } from 'lucide-react';

function NewAlbum({ onCreate }) {
    const [name, setName] = useState('');
    const submit = e => {
        e.preventDefault();
        const n = name.trim();
        if (!n) return;
        onCreate(n);
        setName('');
    };
    return (
        <form onSubmit={submit} className="flex gap-2">
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="Neues Album, z. B. Sommerfest" aria-label="Name des neuen Albums" />
            <Button type="submit" variant="secondary" disabled={!name.trim()}><Plus className="w-4 h-4 mr-1.5" />Anlegen</Button>
        </form>
    );
}

export default function AlbumsView({ albums, byId, shares, onCreate }) {
    return (
        <section className="space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-foreground">Alben</h1>
                    <p className="text-sm text-muted-foreground">Alben und Freigabe-Schalter werden in diesem Browser gespeichert.</p>
                </div>
                <div className="w-full sm:w-96"><NewAlbum onCreate={onCreate} /></div>
            </header>
            {albums.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted-foreground max-w-md mx-auto">
                    Noch keine Alben. Lege oben ein Album an und füge Fotos über die Auswahl oder die Detailansicht hinzu.
                </p>
            ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {albums.map(a => {
                        const items = a.photoIds.map(id => byId.get(id)).filter(Boolean);
                        return (
                            <a key={a.id} href={`#album/${a.id}`} className="group space-y-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                <div className="aspect-square rounded-md bg-muted overflow-hidden flex items-center justify-center">
                                    {items[0]
                                        ? <img src={items[0].thumb} alt="" className="w-full h-full object-cover transition-opacity group-hover:opacity-90" />
                                        : <Images className="w-8 h-8 text-muted-foreground" aria-hidden />}
                                </div>
                                <div>
                                    <p className="font-bold text-sm text-foreground truncate">{a.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {items.length} {items.length === 1 ? 'Element' : 'Elemente'}{shares[a.id] === 'all' ? ' · für alle freigegeben' : ''}
                                    </p>
                                </div>
                            </a>
                        );
                    })}
                </div>
            )}
        </section>
    );
}

export function AlbumDetail({ album, count, shared, onShare, onDelete, children }) {
    if (!album) {
        return (
            <div className="py-16 text-center space-y-2">
                <p className="text-sm text-muted-foreground">Dieses Album gibt es in diesem Browser nicht.</p>
                <a href="#albums" className="text-sm text-primary underline">Zu allen Alben</a>
            </div>
        );
    }
    return (
        <section className="space-y-4">
            <a href="#albums" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeft className="w-4 h-4" aria-hidden />Alle Alben
            </a>
            <header className="flex flex-wrap items-center gap-4">
                <div className="flex-1 min-w-0">
                    <h1 className="text-2xl font-bold text-foreground truncate">{album.name}</h1>
                    <p className="text-sm text-muted-foreground">{count} {count === 1 ? 'Element' : 'Elemente'}</p>
                </div>
                <div className="flex items-center gap-2">
                    <Switch id="album-share" checked={shared} onCheckedChange={onShare} />
                    <Label htmlFor="album-share" className="font-normal text-sm">Für alle freigeben</Label>
                </div>
                <Button variant="ghost" onClick={onDelete} className="text-destructive">
                    <Trash2 className="w-4 h-4 mr-1.5" />Album löschen
                </Button>
            </header>
            {children}
        </section>
    );
}

export function AlbumPickerDialog({ open, onOpenChange, albums, count, onPick, onCreate }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Zu Album hinzufügen</DialogTitle>
                    <DialogDescription>{count} {count === 1 ? 'Element' : 'Elemente'} ausgewählt</DialogDescription>
                </DialogHeader>
                <div className="max-h-64 overflow-y-auto -mx-2">
                    {albums.map(a => (
                        <button key={a.id} type="button" onClick={() => onPick(a.id)}
                            className="w-full flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm text-left hover:bg-muted">
                            <span className="truncate text-foreground">{a.name}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">{a.photoIds.length}</span>
                        </button>
                    ))}
                    {!albums.length && <p className="px-3 py-2 text-sm text-muted-foreground">Noch keine Alben vorhanden.</p>}
                </div>
                <NewAlbum onCreate={onCreate} />
            </DialogContent>
        </Dialog>
    );
}