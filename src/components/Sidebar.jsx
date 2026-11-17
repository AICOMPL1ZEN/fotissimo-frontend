import React, { useEffect, useState } from 'react';
import {
    Image, Film, Star, FolderHeart, Share2, Users, Settings,
    X, HardDrive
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
}) {
    const [internalCollapsed] = useState(() => {
        try {
            return localStorage.getItem(STORAGE_KEY) === '1';
        } catch {
            return false;
        }
    });

    // Echte Viewport-Weiche (verhindert auf S21+ zuverlässig, dass die Desktop-Sidebar neben dem Burger-Menü rendert)
    const [isDesktop, setIsDesktop] = useState(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return true;
        return window.matchMedia('(min-width: 768px)').matches;
    });

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return undefined;
        const mql = window.matchMedia('(min-width: 768px)');
        const onChange = (e) => {
            setIsDesktop(e.matches);
            if (e.matches) onMenuOpenChange(false);
        };
        setIsDesktop(mql.matches);
        if (mql.addEventListener) {
            mql.addEventListener('change', onChange);
            return () => mql.removeEventListener('change', onChange);
        }
        mql.addListener(onChange);
        return () => mql.removeListener(onChange);
    }, [onMenuOpenChange]);

    const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

    // Escape schließt die mobile Schublade, Hintergrund-Scrollen sperren
    useEffect(() => {
        if (!menuOpen || isDesktop) return undefined;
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
    }, [menuOpen, isDesktop, onMenuOpenChange]);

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
                {NAV_SECTIONS.map((section, idx) => (
                    <div key={section.title} className="space-y-1">
                        {!compact ? (
                            <div className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                {section.title}
                            </div>
                        ) : (
                            idx > 0 && <div className="mx-2 my-1 border-t border-border" aria-hidden="true" />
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

    if (isDesktop) {
        return (
            <aside
                aria-label="Hauptnavigation"
                style={{ width: isCollapsed ? '4rem' : '15rem' }}
                className="flex flex-col shrink-0 border-r border-border bg-card/50 sticky top-16 h-[calc(100vh-4rem)] transition-[width] duration-200 ease-in-out select-none"
            >
                {renderNavContent(isCollapsed)}
            </aside>
        );
    }

    if (!menuOpen) {
        return null;
    }

    return (
        <div
            className="fixed inset-0 z-50 flex"
            style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex' }}
        >
            <div
                className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
                style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)' }}
                onClick={() => onMenuOpenChange(false)}
                aria-hidden="true"
            />
            <aside
                aria-label="Mobile Navigation"
                style={{ width: '18rem', maxWidth: '85vw', zIndex: 10 }}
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
                <div className="flex-1 min-h-0 overflow-y-auto">
                    {renderNavContent(false)}
                </div>
            </aside>
        </div>
    );
}
