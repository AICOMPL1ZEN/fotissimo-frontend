import React from 'react';
import { FolderOpen, Link2, Users, Copy, ShieldCheck, Globe, Share2 } from 'lucide-react';
import { Button, Badge } from '@shadcn/ui';
import { toast } from 'sonner';
import { buildPublicShareUrl } from '@/hooks/useLibrary.js';

export default function SharedView({ me, photos = [], albums = [], shares = {}, renderGrid, onShare, onRevokeShare }) {
    const myName = String(me?.name || me?.email || '').trim().toLowerCase();
    const myEmail = String(me?.email || '').trim().toLowerCase();

    // 1. Bilder, die aktiv per öffentlichem Link oder gezielt mit Nutzer:innen geteilt wurden
    const activeSharedPhotos = photos.filter(
        p => p.share?.isPublic || (Array.isArray(p.share?.sharedWith) && p.share.sharedWith.length > 0)
    );

    // 2. Bilder, die gezielt mit dem aktuell eingeloggten Nutzer geteilt wurden
    const sharedWithMePhotos = photos.filter(p => {
        if (p.isSharedWithMe) return true;
        const list = Array.isArray(p.share?.sharedWith) ? p.share.sharedWith : [];
        return (myEmail && list.includes(myEmail)) || (myName && list.includes(myName));
    });

    // 3. Beiträge anderer Mitglieder in der gemeinsamen Fotissimo-Mediathek
    const others = photos.filter(p => {
        if (p.uploadedById && me?.id) return p.uploadedById !== me.id;
        const uploader = String(p.uploadedBy || '').trim().toLowerCase();
        return Boolean(uploader && uploader !== myName && uploader !== myEmail);
    });

    const sharedAlbums = albums.filter(a => shares?.[a.id] === 'all');

    const handleCopyLink = async photo => {
        const url = buildPublicShareUrl(photo, photo.share);
        if (!url) {
            toast.error('Für dieses Bild ist noch kein öffentlicher Link aktiv');
            return;
        }
        try {
            await navigator.clipboard.writeText(url);
            toast.success('Öffentlicher Link in die Zwischenablage kopiert');
        } catch {
            toast.error('Link konnte nicht automatisch kopiert werden');
        }
    };

    return (
        <section className="space-y-8">
            <header className="space-y-1.5">
                <h1 className="text-2xl font-bold text-foreground">Geteilt & Freigaben</h1>
                <p className="text-sm text-muted-foreground max-w-3xl">
                    Verwalte hier deine öffentlichen Share-Links für Externe (ohne Login-Zwang), gezielte Freigaben für registrierte Fotissimo-Nutzer:innen sowie geteilte Alben und Team-Beiträge.
                </p>
            </header>

            {/* Sektion 1: Aktive Link- & Nutzer-Freigaben (Kontrollzentrum) */}
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        <Globe className="w-5 h-5 text-primary" aria-hidden />
                        Aktive Link- & Nutzer-Freigaben · {activeSharedPhotos.length}
                    </h2>
                </div>

                {activeSharedPhotos.length > 0 ? (
                    <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {activeSharedPhotos.map(photo => {
                                const isPublic = Boolean(photo.share?.isPublic && photo.share?.token);
                                const recipients = Array.isArray(photo.share?.sharedWith) ? photo.share.sharedWith : [];
                                const publicUrl = isPublic ? buildPublicShareUrl(photo, photo.share) : '';

                                return (
                                    <div
                                        key={photo.id}
                                        className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-xs"
                                    >
                                        <img
                                            src={photo.s3Url || photo.thumb || photo.src}
                                            alt={photo.title}
                                            className="w-16 h-16 rounded-md object-cover bg-muted shrink-0"
                                        />
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <p className="text-sm font-semibold text-foreground truncate">{photo.title}</p>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {isPublic && (
                                                    <Badge variant="secondary" className="text-[11px] gap-1 bg-primary/15 text-primary">
                                                        <Link2 className="w-3 h-3" />
                                                        Öffentlicher Link
                                                    </Badge>
                                                )}
                                                {photo.share?.hideGps !== false && isPublic && (
                                                    <Badge variant="outline" className="text-[11px] gap-1">
                                                        <ShieldCheck className="w-3 h-3 text-primary" />
                                                        GPS geschützt
                                                    </Badge>
                                                )}
                                                {recipients.length > 0 && (
                                                    <Badge variant="outline" className="text-[11px] gap-1">
                                                        <Users className="w-3 h-3" />
                                                        {recipients.length} Nutzer:in{recipients.length === 1 ? '' : 'nen'}
                                                    </Badge>
                                                )}
                                            </div>
                                            {recipients.length > 0 && (
                                                <p className="text-xs text-muted-foreground truncate" title={recipients.join(', ')}>
                                                    Freigegeben für: {recipients.join(', ')}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {publicUrl && (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => handleCopyLink(photo)}
                                                    title="Öffentlichen Share-Link kopieren"
                                                >
                                                    <Copy className="w-3.5 h-3.5 mr-1.5" />
                                                    Link
                                                </Button>
                                            )}
                                            {onShare && (
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => onShare(photo)}
                                                    title="Freigabe bearbeiten"
                                                    aria-label="Freigabe bearbeiten"
                                                >
                                                    <Share2 className="w-4 h-4" />
                                                </Button>
                                            )}
                                            {onRevokeShare && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="text-destructive hover:text-destructive"
                                                    onClick={() => onRevokeShare(photo.id)}
                                                    title="Freigabe beenden"
                                                >
                                                    Beenden
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        Aktuell sind keine einzelnen Bilder per öffentlichem Link oder Einzelfreigabe geteilt. Öffne ein Bild und klicke auf das Teilen-Symbol, um einen Link zu erstellen.
                    </p>
                )}
            </div>

            {/* Sektion 2: Direkt mit mir geteilte Bilder */}
            {sharedWithMePhotos.length > 0 && (
                <div className="space-y-3">
                    <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                        <Users className="w-5 h-5 text-primary" aria-hidden />
                        Direkt mit mir geteilt · {sharedWithMePhotos.length}
                    </h2>
                    {renderGrid(
                        sharedWithMePhotos,
                        <p className="text-sm text-muted-foreground">Noch keine direkten Freigaben für dein Konto.</p>
                    )}
                </div>
            )}

            {/* Sektion 3: Freigegebene Alben */}
            <div className="space-y-3">
                <h2 className="text-lg font-bold text-foreground">Freigegebene Alben · {sharedAlbums.length}</h2>
                {sharedAlbums.length ? (
                    <ul className="flex flex-wrap gap-2">
                        {sharedAlbums.map(a => (
                            <li key={a.id}>
                                <a
                                    href={`#album/${a.id}`}
                                    className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted"
                                >
                                    <FolderOpen className="w-4 h-4 text-muted-foreground" aria-hidden />
                                    {a.name}
                                    <span className="text-xs text-muted-foreground tabular-nums">{a.photoIds.length}</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-sm text-muted-foreground">Noch keine Alben freigegeben.</p>
                )}
            </div>

            {/* Sektion 4: Von anderen Mitgliedern */}
            <div className="space-y-3">
                <h2 className="text-lg font-bold text-foreground">Von anderen Mitgliedern · {others.length}</h2>
                {renderGrid(
                    others,
                    <p className="text-sm text-muted-foreground">Noch keine Beiträge anderer Mitglieder.</p>
                )}
            </div>
        </section>
    );
}
