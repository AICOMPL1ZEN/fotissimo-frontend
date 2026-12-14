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
import Logo from '@/components/Logo.jsx';

const PRIMARY_ITEMS = [
    { id: 'photos', label: 'Fotos', icon: Image },
    { id: 'videos', label: 'Videos', icon: Video },
    { id: 'favorites', label: 'Favoriten', icon: Star },
    { id: 'albums', label: 'Alben', icon: FolderHeart },
    { id: 'people', label: 'Personen', icon: Users },
    { id: 'shared', label: 'Geteilt', icon: Share2 },
];

const SECONDARY_ITEMS = [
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

    // Visuelles Feedback bei hohem Speicherverbrauch
    const isStorageCritical = pct >= 90;
    const isStorageWarning = pct >= 80 && pct < 90;
    const storageAccentClass = isStorageCritical
        ? 'text-destructive'
        : isStorageWarning
        ? 'text-amber-500'
        : 'text-primary';

    const storageSummaryText = `${formatBytes(safeUsedBytes)} von ${totalGb} GB belegt (${pct} Prozent)`;

    const handleNavClick = () => {
        onMenuOpenChange?.(false);
    };

    const renderNavItem = (item, compact) => {
        const Icon = item.icon;
        const active = page === item.id || (item.id === 'albums' && page?.startsWith('album/'));

        return (
            <a
                key={item.id}
                href={`#${item.id}`}
                onClick={handleNavClick}
                title={compact ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 rounded-md py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-muted'
                } ${compact ? 'justify-center px-2' : 'px-3'}`}
            >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className={compact ? 'sr-only' : 'truncate'}>
                    {item.label}
                </span>
            </a>
        );
    };

    const renderNavContent = (compact = false) => (
        <div className="flex flex-col flex-1 min-h-0 justify-between">
            {/* Primäre Inhaltsnavigation (scrollbar bei niedrigen Bildschirmen) */}
            <nav
                aria-label="Hauptnavigation"
                className="flex-1 overflow-y-auto p-2 space-y-1"
            >
                {PRIMARY_ITEMS.map(item => renderNavItem(item, compact))}
            </nav>

            {/* Untere Sektion: System-Navigation & Speicherstatus */}
            <div className="p-2 border-t border-border space-y-2">
                <nav aria-label="Systemnavigation" className="space-y-1">
                    {SECONDARY_ITEMS.map(item => renderNavItem(item, compact))}
                </nav>

                {!compact ? (
                    <div
                        className="rounded-md bg-muted/60 p-3 space-y-2"
                        role="region"
                        aria-label="Speicherplatz"
                    >
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span className="flex items-center gap-1.5 font-medium text-foreground">
                                <Cloud className={`w-3.5 h-3.5 ${storageAccentClass}`} aria-hidden="true" />
                                Speicher
                            </span>
                            <span className={isStorageCritical ? 'font-semibold text-destructive' : ''}>
                                {pct} Prozent
                            </span>
                        </div>
                        <Progress value={pct} aria-label="Speicherauslastung" />
                        <p className="text-xs text-muted-foreground">
                            {formatBytes(safeUsedBytes)} von {totalGb} GB belegt
                        </p>
                    </div>
                ) : (
                    <div
                        tabIndex={0}
                        role="status"
                        aria-label={`Speicherplatz: ${storageSummaryText}`}
                        title={storageSummaryText}
                        className="flex justify-center py-2 rounded-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-default"
                    >
                        <Cloud className={`w-4 h-4 ${storageAccentClass}`} aria-hidden="true" />
                    </div>
                )}
            </div>
        </div>
    );

    // Mobile Ansicht: Drawer ohne Einklapp-Button
    if (!isDesktop) {
        return (
            <Sheet open={menuOpen} onOpenChange={onMenuOpenChange}>
                <SheetContent side="left" id="mobile-nav" className="w-72 p-0 flex flex-col">
                    <SheetHeader className="px-4 py-3 border-b border-border text-left">
                        <SheetTitle className="text-base font-bold">Navigation</SheetTitle>
                    </SheetHeader>
                    {renderNavContent(false)}
                </SheetContent>
            </Sheet>
        );
    }

    // Desktop Ansicht: Persistente Sidebar mit 1x Einklapp-Steuerung oben
    return (
        <aside
            aria-label="Seitenleiste"
            className={`hidden md:block shrink-0 border-r border-border bg-card/40 transition-[width] duration-200 ${
                collapsed ? 'w-16' : 'w-60'
            }`}
        >
            <div className="sticky top-20 h-[calc(100vh-5rem)] flex flex-col">
                {typeof onCollapsedChange === 'function' && (
                    <div
                        className={`flex items-center p-2 border-b border-border/60 ${
                            collapsed ? 'justify-center' : 'justify-between pl-4'
                        }`}
                    >
                        {!collapsed && (
                            <a
                                href="#photos"
                                className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                aria-label="Fotissimo – zu den Fotos"
                            >
                                <Logo className="h-6" />
                            </a>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => onCollapsedChange(!collapsed)}
                            aria-expanded={!collapsed}
                            aria-label={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
                            title={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
                            className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
                        >
                            {collapsed ? (
                                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
                            ) : (
                                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
                            )}
                        </Button>
                    </div>
                )}

                {renderNavContent(collapsed)}
            </div>
        </aside>
    );
}
