import React, { useState, useEffect } from 'react';
import { Button, Input } from '@shadcn/ui';
import { Search, Upload, Moon, Sun, HelpCircle, X, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Logo from '@/components/Logo.jsx';

function SearchField({ query, onQuery, className }) {
    return (
        <div className={className}>
            <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden />
                <Input
                    value={query}
                    onChange={e => onQuery(e.target.value)}
                    placeholder="Suchen: Motiv, Ort, Text im Bild, Kamera …"
                    className="pl-9 pr-9 bg-muted border-transparent"
                    aria-label="Galerie durchsuchen"
                />
                {query && (
                    <button
                        type="button"
                        onClick={() => onQuery('')}
                        aria-label="Suche leeren"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                    >
                        <X className="w-4 h-4" />
                    </button>
                )}
            </div>
        </div>
    );
}

export default function TopBar({
    orgName,
    query,
    onQuery,
    onUpload,
    dark,
    onToggleDark,
    onHelp,
    menuOpen,
    onMenu,
    sidebarCollapsed = false,
    onToggleSidebar,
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

    return (
        <header className="sticky top-0 z-30 border-b border-border bg-background">
            <div className="h-16 md:h-20 px-3 md:px-6 flex items-center gap-2 md:gap-4">
                {/* Mobil: Nur Burger-Button */}
                {!isDesktop && (
                    <Button
                        variant="ghost"
                        size="icon"
                        className="shrink-0 md:hidden"
                        onClick={onMenu}
                        aria-label={menuOpen ? 'Menü schließen' : 'Menü öffnen'}
                        aria-expanded={!!menuOpen}
                        aria-controls="mobile-nav"
                    >
                        {menuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                    </Button>
                )}

                {/* Desktop: Nur Sidebar-Einklapp-Button */}
                {isDesktop && typeof onToggleSidebar === 'function' && (
                    <Button
                        variant="ghost"
                        size="icon"
                        className="hidden md:inline-flex shrink-0"
                        onClick={onToggleSidebar}
                        aria-label={sidebarCollapsed ? 'Navigation ausklappen' : 'Navigation einklappen'}
                        aria-expanded={!sidebarCollapsed}
                        title={sidebarCollapsed ? 'Navigation ausklappen' : 'Navigation einklappen'}
                    >
                        {sidebarCollapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
                    </Button>
                )}

                {(!isDesktop || sidebarCollapsed) && (
                <a
                    href="#photos"
                    className="flex items-center gap-3 shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Fotissimo – zu den Fotos"
                >
                    <Logo className="h-10 md:h-14" />
                    {orgName && (
                        <>
                            <span className="hidden lg:block h-8 w-px bg-border" aria-hidden />
                            <span className="hidden lg:block text-xs text-muted-foreground leading-tight max-w-[10rem] truncate">
                                {orgName}
                            </span>
                        </>
                    )}
                </a>
                )}

                <SearchField query={query} onQuery={onQuery} className="hidden md:block flex-1 max-w-2xl mx-auto" />
                <div className="flex-1 md:hidden" />

                <Button onClick={onUpload} aria-label="Hochladen" className="shrink-0">
                    <Upload className="w-4 h-4 sm:mr-2" />
                    <span className="hidden sm:inline">Hochladen</span>
                </Button>
                <Button variant="ghost" size="icon" onClick={onToggleDark} aria-label={dark ? 'Heller Modus' : 'Dunkler Modus'}>
                    {dark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                </Button>
                <Button variant="ghost" size="icon" onClick={onHelp} aria-label="Hilfe">
                    <HelpCircle className="w-5 h-5" />
                </Button>
            </div>
            {!isDesktop && <SearchField query={query} onQuery={onQuery} className="md:hidden px-3 pb-3" />}
        </header>
    );
}
