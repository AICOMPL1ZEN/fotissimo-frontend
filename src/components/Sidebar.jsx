import React from 'react';
import { Progress, Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, cn } from '@shadcn/ui';
import Logo from '@/components/Logo.jsx';
import { Image, Film, Star, FolderOpen, Share2, Users, Settings, Cloud, AlertTriangle } from 'lucide-react';
import { formatBytes } from '@/lib/exif.js';

const NAV = [
    { id: 'photos', label: 'Fotos', icon: Image, group: 'Bibliothek' },
    { id: 'videos', label: 'Videos', icon: Film, group: 'Bibliothek' },
    { id: 'favorites', label: 'Favoriten', icon: Star, group: 'Bibliothek' },
    { id: 'albums', label: 'Alben', icon: FolderOpen, group: 'Bibliothek' },
    { id: 'shared', label: 'Geteilt', icon: Share2, group: 'Team' },
    { id: 'people', label: 'Personen', icon: Users, group: 'Team' },
    { id: 'settings', label: 'Einstellungen', icon: Settings, group: 'System' },
];
const GROUPS = ['Bibliothek', 'Team', 'System'];

function NavList({ page, onNavigate, label }) {
    const isActive = id => page === id || (id === 'albums' && page.startsWith('album/'));
    return (
                <nav className="space-y-4" aria-label={label}>
                    {GROUPS.map(g => (
                    <div key={g} className="space-y-0.5">
                    <p className="px-4 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{g}</p>
                    {NAV.filter(n => n.group === g).map(({ id, label, icon: Icon }) => (
                        <a key={id} href={`#${id}`} aria-current={isActive(id) ? 'page' : undefined} onClick={onNavigate}
                            className={cn(
                                'flex items-center gap-3 rounded-full px-4 py-2.5 md:py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                isActive(id) ? 'bg-primary/10 text-primary font-bold' : 'text-foreground/80 hover:bg-muted',
                            )}>
                            <Icon className="w-4 h-4" aria-hidden />
                            {label}
                        </a>
                    ))}
                    </div>
                    ))}
                </nav>
    );
}

function StorageCard({ usedBytes, totalGb }) {
    const total = totalGb * 1024 ** 3;
    const pct = Math.min(100, (usedBytes / total) * 100);
    const low = 100 - pct < 10;
    return (
                <div className="mt-auto mx-1 rounded-md border border-border bg-background p-3 space-y-2">
                    <p className="flex items-center gap-2 text-sm text-foreground"><Cloud className="w-4 h-4" aria-hidden />Speicher</p>
                    <Progress value={pct} className="h-1.5" aria-label="Speicherbelegung" />
                    <p className="text-xs text-muted-foreground">{formatBytes(usedBytes)} von {totalGb} GB belegt</p>
                    {low && (
                        <p className="flex items-center gap-1.5 text-xs text-destructive">
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden />Weniger als 10 % frei
                        </p>
                    )}
                </div>
    );
}

export default function Sidebar({ page, usedBytes, totalGb, menuOpen, onMenuOpenChange }) {
    return (
        <>
            <Sheet open={!!menuOpen} onOpenChange={onMenuOpenChange}>
                <SheetContent id="mobile-nav" side="left" className="w-72 max-w-[85vw] p-0 flex flex-col">
                    <SheetHeader className="px-5 pt-5 pb-3 border-b border-border text-left">
                        <SheetTitle className="sr-only">Menü</SheetTitle>
                        <SheetDescription className="sr-only">Navigation durch die Galerie</SheetDescription>
                        <a href="#photos" onClick={() => onMenuOpenChange(false)} aria-label="Fotissimo – zu den Fotos" className="inline-flex">
                            <Logo className="h-10" />
                        </a>
                    </SheetHeader>
                    <div className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-6">
                        <NavList page={page} label="Hauptnavigation mobil" onNavigate={() => onMenuOpenChange(false)} />
                        <StorageCard usedBytes={usedBytes} totalGb={totalGb} />
                    </div>
                </SheetContent>
            </Sheet>
            <aside className="hidden md:flex w-60 shrink-0 flex-col gap-6 px-3 py-5 sticky top-20 h-[calc(100vh-5rem)] bg-muted/40 border-r border-border">
                <NavList page={page} label="Hauptnavigation" />
                <StorageCard usedBytes={usedBytes} totalGb={totalGb} />
            </aside>
        </>
    );
}