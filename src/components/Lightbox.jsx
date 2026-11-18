import React, { useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, Button, Badge, cn } from '@shadcn/ui';
import {
    ChevronLeft, ChevronRight, Star, Download, ExternalLink,
    Share2, Link2, Users, FolderPlus, Sparkles, Trash2, Loader2, ShieldCheck
} from 'lucide-react';
import { toast } from 'sonner';
import LightboxPanel from '@/components/LightboxPanel.jsx';
import { downloadEntry } from '@/lib/download.js';
import { dayLabel } from '@/lib/date.js';
import { buildPublicShareUrl } from '@/hooks/useLibrary.js';

function openInNewTab(url) {
    if (!url) return;
    if (url.startsWith('data:')) {
        try {
            const [header, base64] = url.split(',');
            const mime = (header.match(/data:([^;]+)/) || [])[1] || 'image/webp';
            const bin = atob(base64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
            window.open(blobUrl, '_blank', 'noopener,noreferrer');
            setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
            return;
        } catch {
            // Fallback
        }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
}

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
    readOnly = false,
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

    const displaySrc = item.s3Url || item.src || item.thumb || null;
    const shareCfg = item.share || {};
    const isPublicShared = Boolean(shareCfg.isPublic && shareCfg.token);
    const sharedUsersCount = Array.isArray(shareCfg.sharedWith) ? shareCfg.sharedWith.length : 0;
    const isAnyShared = isPublicShared || sharedUsersCount > 0;
    const allowDownload = !readOnly || shareCfg.allowDownload !== false;
    const hideGpsInGuest = readOnly && shareCfg.hideGps !== false;
    const visiblePlace = hideGpsInGuest ? '' : item.place;

    const handleQuickCopyLink = async () => {
        const url = buildPublicShareUrl(item, shareCfg);
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            toast.success('Öffentlicher Share-Link in die Zwischenablage kopiert');
        } catch {
            toast.error('Link konnte nicht automatisch kopiert werden');
        }
    };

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
            <DialogContent className="!max-w-6xl sm:!max-w-6xl w-[95vw] p-0 gap-0 overflow-hidden">
                <div className="grid grid-rows-[48%_52%] md:grid-rows-1 md:grid-cols-[minmax(0,1fr)_360px] h-[88vh] w-full">
                    <div className="relative bg-zinc-950/95 flex items-center justify-center min-h-0 min-w-0 p-4 overflow-hidden">
                        {item.kind === 'video' && displaySrc
                            ? <video key={item.id} src={displaySrc} poster={item.thumb} controls className="max-h-full max-w-full object-contain rounded-sm" />
                            : <img src={displaySrc} alt={item.aiCaption || item.title} className="max-h-full max-w-full object-contain select-none rounded-sm shadow-lg" />}
                        {i > 0 && (
                            <Button
                                variant="secondary"
                                size="icon"
                                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full shadow-md"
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
                                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full shadow-md"
                                onClick={() => onIndex(i + 1)}
                                aria-label="Nächstes Element"
                            >
                                <ChevronRight className="w-5 h-5" />
                            </Button>
                        )}
                    </div>
                    <div className="flex flex-col min-h-0 bg-background border-t md:border-t-0 md:border-l border-border">
                        <div className="px-5 pt-5 pb-3 pr-12 space-y-1.5">
                            <DialogTitle className="text-base font-bold leading-snug break-words">{item.title}</DialogTitle>
                            <DialogDescription className="text-xs">
                                {dayLabel(item.dateIso)}{visiblePlace ? ` · ${visiblePlace}` : ''}{item.uploadedBy ? ` · von ${item.uploadedBy}` : ''}
                            </DialogDescription>
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {isPublicShared && (
                                    <Badge
                                        variant="secondary"
                                        className="text-[11px] gap-1 cursor-pointer bg-primary/15 text-primary hover:bg-primary/25"
                                        onClick={handleQuickCopyLink}
                                        title="Klicken, um öffentlichen Link zu kopieren"
                                    >
                                        <Link2 className="w-3 h-3" />
                                        Öffentlicher Link aktiv
                                    </Badge>
                                )}
                                {sharedUsersCount > 0 && (
                                    <Badge variant="outline" className="text-[11px] gap-1">
                                        <Users className="w-3 h-3" />
                                        Geteilt ({sharedUsersCount})
                                    </Badge>
                                )}
                                {item.storageProvider === 'r2-class-b' && (
                                    <Badge variant="outline" className="text-[11px] gap-1 border-primary/40 text-primary">
                                        <ShieldCheck className="w-3 h-3" />
                                        R2 Class B
                                    </Badge>
                                )}
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-0.5 px-3 pb-2 border-b border-border">
                            {!readOnly && onToggleFav && action(
                                item.favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen',
                                Star,
                                () => onToggleFav(item.id),
                                { pressed: item.favorite, className: item.favorite ? 'fill-current text-primary' : '' }
                            )}
                            {allowDownload && action('Herunterladen', Download, () => downloadEntry({ ...item, src: displaySrc }), {
                                disabled: !displaySrc,
                                title: 'Bild herunterladen',
                            })}
                            {displaySrc && action(
                                'In neuem Tab öffnen',
                                ExternalLink,
                                () => openInNewTab(displaySrc),
                                { title: 'Vollbild in neuem Tab öffnen' }
                            )}
                            {!readOnly && onShare && action(
                                'Teilen & Freigabe-Einstellungen (Link, Fotissimo-Nutzer:innen, QR)',
                                Share2,
                                () => onShare(item),
                                {
                                    pressed: isAnyShared,
                                    className: isAnyShared ? 'text-primary' : '',
                                    title: 'Bild per Link oder mit Fotissimo-Nutzer:innen teilen',
                                }
                            )}
                            {!readOnly && onAddToAlbum && action('Zu Album hinzufügen', FolderPlus, () => onAddToAlbum(item))}
                            {!readOnly && displaySrc && onAnalyze && action(
                                'KI-Analyse wiederholen',
                                analyzing ? Loader2 : Sparkles,
                                () => onAnalyze(item),
                                { disabled: analyzing, className: analyzing ? 'animate-spin' : '' }
                            )}
                            {!readOnly && handleRemove && action(
                                'Endgültig löschen',
                                Trash2,
                                () => handleRemove(item),
                                { className: 'text-destructive' }
                            )}
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto p-5">
                            <LightboxPanel
                                item={hideGpsInGuest ? { ...item, place: '', meta: { ...(item.meta || {}), latitude: null, longitude: null, gps: null } } : item}
                                onUpdate={readOnly ? undefined : (patch => onUpdate && onUpdate(item.id, patch))}
                            />
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
