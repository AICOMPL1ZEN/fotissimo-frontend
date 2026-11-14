import React, { useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, Button, cn } from '@shadcn/ui';
import {
    ChevronLeft, ChevronRight, Star, Download, ExternalLink,
    QrCode, FolderPlus, Sparkles, Trash2, Loader2
} from 'lucide-react';
import LightboxPanel from '@/components/LightboxPanel.jsx';
import { downloadEntry } from '@/lib/download.js';
import { dayLabel } from '@/lib/date.js';

export default function Lightbox({
    items,
    index,
    onIndex,
    onClose,
    onUpdate,
    onToggleFav,
    onDelete,
    onHide,
    onAnalyze,
    analyzing,
    onAddToAlbum,
    onShare,
}) {
    const i = Math.min(Math.max(index, 0), items.length - 1);
    const item = items[i];
    const handleRemove = onDelete || onHide;

    useEffect(() => {
        const onKey = e => {
            if (e.target?.closest?.('input,textarea')) return;
            if (e.key === 'ArrowLeft' && i > 0) onIndex(i - 1);
            if (e.key === 'ArrowRight' && i < items.length - 1) onIndex(i + 1);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [i, items.length, onIndex]);

    if (!item) return null;

    const action = (label, Icon, onClick, opts = {}) => (
        <Button
            variant="ghost"
            size="icon"
            onClick={onClick}
            disabled={opts.disabled}
            aria-label={label}
            title={opts.title || label}
            aria-pressed={opts.pressed}
        >
            <Icon className={cn('w-4 h-4', opts.className)} />
        </Button>
    );

    return (
        <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
            <DialogContent className="max-w-6xl w-[96vw] p-0 gap-0 overflow-hidden">
                <div className="grid grid-rows-[45%_55%] md:grid-rows-1 md:grid-cols-[minmax(0,1fr)_360px] h-[88vh]">
                    <div className="relative bg-muted flex items-center justify-center min-h-0">
                        {item.kind === 'video' && item.src
                            ? <video key={item.id} src={item.src} poster={item.thumb} controls className="max-h-full max-w-full" />
                            : <img src={item.src || item.thumb} alt={item.aiCaption || item.title} className="max-h-full max-w-full object-contain" />}
                        {!item.src && (
                            <p className="absolute bottom-3 inset-x-3 text-center text-xs text-muted-foreground">
                                Vorschau · Das Original liegt im Wissensspeicher.
                            </p>
                        )}
                        {i > 0 && (
                            <Button
                                variant="secondary"
                                size="icon"
                                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full"
                                onClick={() => onIndex(i - 1)}
                                aria-label="Vorheriges Element"
                            >
                                <ChevronLeft className="w-5 h-5" />
                            </Button>
                        )}
                        {i < items.length - 1 && (
                            <Button
                                variant="secondary"
                                size="icon"
                                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full"
                                onClick={() => onIndex(i + 1)}
                                aria-label="Nächstes Element"
                            >
                                <ChevronRight className="w-5 h-5" />
                            </Button>
                        )}
                    </div>
                    <div className="flex flex-col min-h-0 border-t md:border-t-0 md:border-l border-border">
                        <div className="px-5 pt-5 pb-3 pr-12 space-y-1">
                            <DialogTitle className="text-base font-bold leading-snug break-words">{item.title}</DialogTitle>
                            <DialogDescription className="text-xs">
                                {dayLabel(item.dateIso)}{item.place ? ` · ${item.place}` : ''}{item.uploadedBy ? ` · von ${item.uploadedBy}` : ''}
                            </DialogDescription>
                        </div>
                        <div className="flex flex-wrap gap-0.5 px-3 pb-2 border-b border-border">
                            {action(
                                item.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen',
                                Star,
                                () => onToggleFav(item.id),
                                { pressed: item.favorite, className: item.favorite ? 'fill-current text-primary' : '' }
                            )}
                            {action('Herunterladen', Download, () => downloadEntry(item), {
                                disabled: !item.src,
                                title: item.src ? 'Original herunterladen' : 'Direkter Download nur in der Upload-Sitzung – Original im Wissensspeicher öffnen',
                            })}
                            {item.kbHref && (
                                <a
                                    href={item.kbHref}
                                    aria-label="Im Wissensspeicher öffnen"
                                    title="Im Wissensspeicher öffnen"
                                    className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <ExternalLink className="w-4 h-4" />
                                </a>
                            )}
                            {action('Per QR-Code teilen', QrCode, () => onShare(item))}
                            {action('Zu Album hinzufügen', FolderPlus, () => onAddToAlbum(item))}
                            {item.src && action(
                                'KI-Analyse wiederholen',
                                analyzing ? Loader2 : Sparkles,
                                () => onAnalyze(item),
                                { disabled: analyzing, className: analyzing ? 'animate-spin' : '' }
                            )}
                            {handleRemove && action(
                                'Endgültig löschen',
                                Trash2,
                                () => handleRemove(item),
                                { className: 'text-destructive' }
                            )}
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto p-5">
                            <LightboxPanel item={item} onUpdate={patch => onUpdate(item.id, patch)} />
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
