import React, { useEffect, useState } from 'react';
import {
    Image, Film, Star, FolderHeart, Share2, Users, Settings,
    PanelLeftClose, PanelLeftOpen, X, HardDrive
} from 'lucide-react';

const STORAGE_KEY = 'fotissimo-sidebar-collapsed';

const NAV_SECTIONS = [
    {
        title: 'Bibliothek',
        items: [
            { id: 'photos', label: 'Fotos', icon: Image },
            { id: 'videos', label: 'Videos', icon: Film },
            { id: 'favorites', label: 'Favoriten', icon: Star },
        ],
    },
    {
        title: 'Sammlungen',
        items: [
            { id: 'albums', label: 'Alben', icon: FolderHeart },
            { id: 'shared', label: 'Geteilt', icon: Share2 },
            { id: 'people', label: 'Personen', icon: Users },
        ],
    },
    {
        title: 'System',
        items: [
            { id: 'settings', label: 'Einstellungen', icon: Settings },
        ],
    },
];

function formatStorage(bytes = 0) {
    if (!bytes || bytes <= 0) return '0 MB';
    const mb = bytes / (1024 * 1024);
    if (mb < 1024) return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
}

export default function Sidebar({
    page = 'photos',
    usedBytes = 0,
    totalGb = 15,
    menuOpen = false,
    onMenuOpenChange = () => {},
    collapsed: controlledCollapsed,
    onCollapsedChange,
}) {
    const [internalCollapsed, setInternalCollapsed] = useState(() => {
        try {
            return localStorage.getItem(STORAGE_KEY) === '1';
        } catch {
            return false;
        }
    });

    const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

    const setCollapsed = (nextVal) => {
        const resolved = typeof nextVal === 'function' ? nextVal(isCollapsed) : nextVal;
        if (onCollapsedChange) {
            onCollapsedChange(resolved);
        } else {
            setInternalCollapsed(resolved);
        }
        try {
            localStorage.setItem(STORAGE_KEY, resolved ? '1' : '0');
        } catch {
            /* localStorage nicht verfügbar */
        }
    };

    // Escape schließt die mobile Schublade, Hintergrund-Scrollen sperren
    useEffect(() => {
        if (!menuOpen) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') onMenuOpenChange(false);
        };
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [menuOpen, onMenuOpenChange]);

    const activeId = page?.startsWith('album/') ? 'albums' : page;
    const totalBytes = totalGb * 1024 * 1024 * 1024;
    const pct = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0;

    const navigate = (id) => {
        window.location.hash = `#${id}`;
        onMenuOpenChange(false);
    };

    const renderNavContent = (compact = false) => (
        <div className="flex flex-col h-full justify-between">
            <div className="p-2.5 space-y-5 overflow-y-auto">
                {/* Kopfzeile in der Sidebar: Desktop Ein-/Ausklappen */}
                <div className={`hidden md:flex items-center ${compact ? 'justify-center' : 'justify-between px-2'} pt-1`}>
                    {!compact && (
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Navigation
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={() => setCollapsed(c => !c)}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        aria-label={compact ? 'Sidebar ausklappen' : 'Sidebar einklappen'}
                        title={compact ? 'Sidebar ausklappen' : 'Sidebar einklappen'}
                    >
                        {compact ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
                    </button>
                </div>

                {NAV_SECTIONS.map((section) => (
                    <div key={section.title} className="space-y-1">
                        {!compact ? (
                            <div className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                {section.title}
                            </div>
                        ) : (
                            <div className="mx-2 my-1 border-t border-border" aria-hidden="true" />
                        )}
                        <ul className="space-y-0.5">
                            {section.items.map((item) => {
                                const Icon = item.icon;
                                const active = activeId === item.id;
                                return (
                                    <li key={item.id}>
                                        <button
                                            type="button"
                                            onClick={() => navigate(item.id)}
                                            aria-current={active ? 'page' : undefined}
                                            title={compact ? item.label : undefined}
                                            className={[
                                                'w-full flex items-center gap-3 rounded-lg text-sm transition-colors',
                                                compact ? 'justify-center px-0 py-2.5' : 'px-3 py-2',
                                                active
                                                    ? 'bg-primary/15 text-primary font-semibold'
                                                    : 'text-foreground/80 hover:bg-muted hover:text-foreground',
                                            ].join(' ')}
                                        >
                                            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            {!compact && <span className="truncate">{item.label}</span>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </div>

            {/* Speicherplatz-Anzeige unten */}
            <div className="p-3 border-t border-border">
                {compact ? (
                    <div
                        className="flex items-center justify-center py-1 text-muted-foreground"
                        title={`Speicher: ${formatStorage(usedBytes)} von ${totalGb} GB belegt (${pct} %)`}
                    >
                        <HardDrive className="w-4 h-4" />
                    </div>
                ) : (
                    <div className="rounded-md bg-muted/60 p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-muted-foreground">
                            <span className="font-semibold text-foreground flex items-center gap-1.5">
                                <HardDrive className="w-3.5 h-3.5 text-primary" />
                                Speicher
                            </span>
                            <span>{pct}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-background rounded-full overflow-hidden">
                            <div
                                className="h-full bg-primary transition-all"
                                style={{ width: `${pct}%` }}
                            />
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                            {formatStorage(usedBytes)} von {totalGb} GB belegt
                        </div>
                    </div>
                )}
            </div>
        </div>
    );

    return (
        <>
            {/* Desktop-Sidebar (ab md): ein- und ausklappbar */}
            <aside
                aria-label="Hauptnavigation"
                className={[
                    'hidden md:flex md:flex-col md:shrink-0 border-r border-border bg-card/50',
                    'sticky top-16 h-[calc(100vh-4rem)] transition-[width] duration-200 ease-in-out select-none',
                    isCollapsed ? 'w-16' : 'w-60',
                ].join(' ')}
            >
                {renderNavContent(isCollapsed)}
            </aside>

            {/* Mobile Off-Canvas-Sidebar (unter md): ein- und ausklappbar per Overlay */}
            {menuOpen && (
                <div className="fixed inset-0 z-50 md:hidden flex">
                    <div
                        className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
                        onClick={() => onMenuOpenChange(false)}
                        aria-hidden="true"
                    />
                    <aside
                        aria-label="Mobile Navigation"
                        className="relative z-10 w-72 max-w-[85vw] bg-card border-r border-border h-full flex flex-col shadow-2xl"
                    >
                        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                            <span className="font-bold text-sm text-foreground">Navigation</span>
                            <button
                                type="button"
                                onClick={() => onMenuOpenChange(false)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                                aria-label="Menü schließen"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="flex-1 min-h-0">
                            {renderNavContent(false)}
                        </div>
                    </aside>
                </div>
            )}
        </>
    );
}
