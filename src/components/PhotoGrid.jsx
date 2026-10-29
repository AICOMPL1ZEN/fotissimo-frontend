import React, { useEffect, useMemo, useRef } from 'react';
import { Checkbox, cn } from '@shadcn/ui';
import { Play, Star, Loader2 } from 'lucide-react';
import { dayLabel, localDayKey } from '@/lib/date.js';

function fmtDuration(s) {
    if (!s) return '';
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.round(s % 60)).padStart(2, '0')}`;
}

export function PhotoTile({ item, selected, selecting, onOpen, onToggleSelect, onToggleFav }) {
    return (
        <div className={cn('group relative aspect-square overflow-hidden rounded-md bg-muted', selected && 'ring-2 ring-primary')}>
            <button type="button" onClick={() => (selecting ? onToggleSelect(item.id) : onOpen(item.id))}
                className="absolute inset-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${item.title} ${selecting ? 'auswählen' : 'öffnen'}`}>
                <img src={item.thumb} alt={item.aiCaption || item.title} loading="lazy" decoding="async"
                    className={cn('w-full h-full object-cover transition-transform duration-200', selected && 'scale-90 rounded-md')} />
            </button>
            {item.kind === 'video' && (
                <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-foreground/75 px-1.5 py-0.5 text-[11px] text-background tabular-nums">
                    <Play className="w-3 h-3 fill-current" aria-hidden />{fmtDuration(item.meta?.duration)}
                </span>
            )}
            <div className={cn('absolute left-1.5 top-1.5 rounded bg-background/90 p-0.5 transition-opacity',
                selecting || selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100')}>
                <Checkbox checked={selected} onCheckedChange={() => onToggleSelect(item.id)} aria-label={`${item.title} auswählen`} />
            </div>
            <button type="button" onClick={() => onToggleFav(item.id)} aria-pressed={item.favorite}
                aria-label={item.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
                className={cn('absolute right-1.5 top-1.5 rounded-full bg-background/85 p-1 transition-opacity',
                    item.favorite ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}>
                <Star className={cn('w-4 h-4', item.favorite ? 'fill-current text-primary' : 'text-foreground')} />
            </button>
        </div>
    );
}

export default function PhotoGrid({ items, grouped = true, selected, onOpen, onToggleSelect, onToggleFav, onEndReached, loadingMore, empty }) {
    const sentinel = useRef(null);
    const groups = useMemo(() => {
        if (!grouped) return [{ key: 'all', label: null, items }];
        const map = new Map();
        for (const it of items) {
            const k = localDayKey(it.dateIso);
            if (!map.has(k)) map.set(k, { key: k, label: dayLabel(it.dateIso), items: [] });
            map.get(k).items.push(it);
        }
        return [...map.values()];
    }, [items, grouped]);

    useEffect(() => {
        if (!onEndReached || !sentinel.current) return;
        const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) onEndReached(); }, { rootMargin: '600px' });
        io.observe(sentinel.current);
        return () => io.disconnect();
    }, [onEndReached, items.length]);

    const selecting = selected.size > 0;
    if (!items.length && !loadingMore) return empty || null;

    return (
        <div className="space-y-6">
            {groups.map(g => (
                <section key={g.key} className="space-y-2" aria-label={g.label || 'Ergebnisse'}>
                    {g.label && <h2 className="text-sm font-bold text-foreground">{g.label}</h2>}
                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-1.5">
                        {g.items.map(it => (
                            <PhotoTile key={it.id} item={it} selected={selected.has(it.id)} selecting={selecting}
                                onOpen={onOpen} onToggleSelect={onToggleSelect} onToggleFav={onToggleFav} />
                        ))}
                    </div>
                </section>
            ))}
            <div ref={sentinel} aria-hidden className="h-px" />
            {loadingMore && (
                <p className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />Weitere Einträge werden geladen …
                </p>
            )}
        </div>
    );
}