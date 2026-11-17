import React, { useState, useEffect } from 'react';
import {
    Sheet, SheetContent, SheetHeader, SheetTitle,
    Progress, Button,
} from '@shadcn/ui';
import {
    Image, Video, Star, FolderHeart, Users, Share2, Settings,
    Cloud, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { formatBytes } from '@/lib/exif.js';

const ITEMS = [
    { id: 'photos', label: 'Fotos', icon: Image },
    { id: 'videos', label: 'Videos', icon: Video },
    { id: 'favorites', label: 'Favoriten', icon: Star },
    { id: 'albums', label: 'Alben', icon: FolderHeart },
    { id: 'people', label: 'Personen', icon: Users },
    { id: 'shared', label: 'Geteilt', icon: Share2 },
    { id: 'settings', label: 'Einstellungen', icon: Settings },
];

export default function Sidebar({
    page,
    usedBytes = 0,
    totalGb = 10,
    menuOpen = false,
    onMenuOpenChange,
    collapsed = false,
    onCollapsedChange,
}) {
    const [isDesktop, setIsDesktop] = useState(() =>
        typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false
    );

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const mq = window.matchMedia('(min-width: 768px)');
        const onChange = e => setIsDesktop(e.matches);
        setIsDesktop(mq.matches);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    const safeUsedBytes = Number(usedBytes) || 0;
    const totalBytes = totalGb * 1024 * 1024 * 1024;
    const pct = Math.min(100, Math.round((safeUsedBytes / totalBytes) * 100));

    const go = id => {
        location.hash = `#${id}`;
        onMenuOpenChange?.(false);
    };

    const renderNavContent = (compact = false) => (
        <div className="flex flex-col h-full justify-between">
            <nav aria-label="Hauptnavigation" className="p-2 space-y-1">
                {ITEMS.map(item => {
                    const Icon = item.icon;
                    const active = page === item.id || (item.id === 'albums' && page?.startsWith('album/'));
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => go(item.id)}
                            title={compact ? item.label : undefined}
                            aria-current={active ? 'page' : undefined}
                            className={`w-full flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                                active
                                    ? 'bg-primary text-primary-foreground'
                                    : 'text-foreground hover:bg-muted'
                            } ${compact ? 'justify-center px-2' : ''}`}
                        >
                            <Icon className="w-4 h-4 shrink-0" aria-hidden />
                            {!compact && <span className="truncate">{item.label}</span>}
                        </button>
                    );
                })}
            </nav>

            <div className="p-3 border-t border-border space-y-2">
                {!compact ? (
                    <div className="rounded-md bg-muted/60 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span className="flex items-center gap-1.5 font-medium text-foreground">
                                <Cloud className="w-3.5 h-3.5 text-primary" aria-hidden />
                                Speicher
                            </span>
                            <span>{pct}%</span>
                        </div>
                        <Progress value={pct} aria-label="Speicherauslastung" />
                        <p className="text-[11px] text-muted-foreground">
                            {formatBytes(safeUsedBytes)} von {totalGb} GB belegt
                        </p>
                    </div>
                ) : (
                    <div className="flex justify-center py-1" title={`${formatBytes(safeUsedBytes)} von ${totalGb} GB (${pct}%)`}>
                        <Cloud className="w-4 h-4 text-muted-foreground" aria-hidden />
                    </div>
                )}

                {typeof onCollapsedChange === 'function' && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onCollapsedChange(!collapsed)}
                        className="w-full justify-center text-xs text-muted-foreground hover:text-foreground"
                        aria-label={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
                    >
                        {collapsed ? (
                            <PanelLeftOpen className="w-4 h-4" />
                        ) : (
                            <>
                                <PanelLeftClose className="w-4 h-4 mr-2" />
                                <span>Einklappen</span>
                            </>
                        )}
                    </Button>
                )}
            </div>
        </div>
    );

    if (!isDesktop) {
        return (
            <Sheet open={menuOpen} onOpenChange={onMenuOpenChange}>
                <SheetContent side="left" id="mobile-nav" className="w-72 p-0 flex flex-col">
                    <SheetHeader className="px-4 py-3 border-b border-border text-left">
                        <SheetTitle className="text-base font-bold">Navigation</SheetTitle>
                    </SheetHeader>
                    <div className="flex-1 overflow-y-auto">
                        {renderNavContent(false)}
                    </div>
                </SheetContent>
            </Sheet>
        );
    }

    return (
        <aside
            aria-label="Seitenleiste"
            className={`hidden md:block shrink-0 border-r border-border bg-card/40 transition-all duration-200 ${
                collapsed ? 'w-16' : 'w-60'
            }`}
        >
            <div className="sticky top-20 h-[calc(100vh-5rem)]">
                {renderNavContent(collapsed)}
            </div>
        </aside>
    );
}
