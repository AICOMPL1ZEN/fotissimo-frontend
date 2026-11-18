import React, { useMemo, useState, useEffect } from 'react';
import { toast } from 'sonner';
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
    Button, Badge, Switch
} from '@shadcn/ui';
import {
    Copy, Check, Link2, Users, ShieldCheck, UserPlus, X, Globe, Ban, QrCode as QrIcon
} from 'lucide-react';
import { qrMatrix } from '@/lib/qr.js';
import { buildPublicShareUrl } from '@/hooks/useLibrary.js';

export function QrCode({ text, size = 184 }) {
    const matrix = useMemo(() => {
        if (!text || text.length > 600) return null;
        try { return qrMatrix(text); } catch { return null; }
    }, [text]);
    if (!matrix) return <p className="text-xs text-muted-foreground">Der Link ist zu lang für einen QR-Code.</p>;
    const n = matrix.length + 8;
    let d = '';
    matrix.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    return (
        <svg
            viewBox={`0 0 ${n} ${n}`}
            width={size}
            height={size}
            role="img"
            aria-label="QR-Code zum öffentlichen Freigabelink"
            shapeRendering="crispEdges"
            className="rounded-md border border-border shadow-xs bg-white"
        >
            <rect width={n} height={n} fill="#fff" />
            <path d={d} fill="#000" />
        </svg>
    );
}

export default function QrShare({ item, onOpenChange, onUpdateShare, onRevokeShare }) {
    const [copied, setCopied] = useState(false);
    const [recipientInput, setRecipientInput] = useState('');
    const [showQr, setShowQr] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        setCopied(false);
        setRecipientInput('');
        setShowQr(false);
    }, [item?.id]);

    if (!item) return null;

    const shareCfg = item.share || {};
    const isPublic = Boolean(shareCfg.isPublic && shareCfg.token);
    const hideGps = shareCfg.hideGps !== false;
    const allowDownload = shareCfg.allowDownload !== false;
    const sharedWith = Array.isArray(shareCfg.sharedWith) ? shareCfg.sharedWith : [];
    const publicUrl = isPublic ? buildPublicShareUrl(item, shareCfg) : '';

    const copyLink = async text => {
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            toast.success('Freigabelink in die Zwischenablage kopiert');
            setTimeout(() => setCopied(false), 2000);
        } catch (e) {
            toast.error('Kopieren nicht möglich', { description: e?.message });
        }
    };

    const handleTogglePublic = async checked => {
        if (!onUpdateShare) return;
        setBusy(true);
        try {
            const res = await onUpdateShare(item.id, { isPublic: checked });
            if (checked && res?.shareUrl) {
                await copyLink(res.shareUrl);
            } else if (!checked) {
                toast.info('Öffentlicher Link deaktiviert');
            }
        } finally {
            setBusy(false);
        }
    };

    const handleToggleOption = async (key, value) => {
        if (!onUpdateShare) return;
        await onUpdateShare(item.id, { [key]: value });
    };

    const handleAddRecipient = async e => {
        e.preventDefault();
        const raw = recipientInput.trim().toLowerCase();
        if (!raw || !onUpdateShare) return;
        if (sharedWith.includes(raw)) {
            toast.info('Bereits in der Freigabeliste enthalten');
            setRecipientInput('');
            return;
        }
        const nextList = [...sharedWith, raw];
        await onUpdateShare(item.id, { sharedWith: nextList });
        setRecipientInput('');
        toast.success(`Freigegeben für ${raw}`);
    };

    const handleRemoveRecipient = async target => {
        if (!onUpdateShare) return;
        const nextList = sharedWith.filter(u => u !== target);
        await onUpdateShare(item.id, { sharedWith: nextList });
        toast.info(`Freigabe für ${target} entfernt`);
    };

    const handleRevokeAll = async () => {
        if (!onRevokeShare) return;
        await onRevokeShare(item.id);
        toast.success('Alle Freigaben für dieses Bild wurden widerrufen');
    };

    return (
        <Dialog open={!!item} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md space-y-4">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <span>Bild teilen & Freigabe</span>
                    </DialogTitle>
                    <DialogDescription>
                        Teile „{item.title}“ mit anderen registrierten Fotissimo-Nutzer:innen oder erstelle einen geschützten externen Link (ohne Login-Zwang).
                    </DialogDescription>
                </DialogHeader>

                {/* 1. Öffentlicher / Externer Link */}
                <div className="rounded-lg border border-border bg-card p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                            <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                                <Globe className="w-4 h-4 text-primary" />
                                Öffentlicher Freigabelink
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Externe Personen mit diesem Link können das Bild in der Lese-Ansicht ansehen.
                            </p>
                        </div>
                        <Switch
                            checked={isPublic}
                            disabled={busy}
                            onCheckedChange={handleTogglePublic}
                            aria-label="Öffentlichen Link aktivieren"
                        />
                    </div>

                    {isPublic && publicUrl && (
                        <div className="space-y-3 pt-2 border-t border-border">
                            <div className="flex items-center gap-1.5">
                                <input
                                    type="text"
                                    readOnly
                                    value={publicUrl}
                                    onClick={e => e.target.select()}
                                    className="flex-1 min-w-0 rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs text-foreground font-mono"
                                />
                                <Button size="sm" onClick={() => copyLink(publicUrl)}>
                                    {copied ? <Check className="w-3.5 h-3.5 mr-1.5" /> : <Copy className="w-3.5 h-3.5 mr-1.5" />}
                                    {copied ? 'Kopiert' : 'Kopieren'}
                                </Button>
                                <Button
                                    size="icon"
                                    variant="outline"
                                    onClick={() => setShowQr(q => !q)}
                                    title="QR-Code ein-/ausblenden"
                                    aria-label="QR-Code anzeigen"
                                >
                                    <QrIcon className="w-4 h-4" />
                                </Button>
                            </div>

                            {showQr && (
                                <div className="flex flex-col items-center gap-2 py-2 bg-muted/40 rounded-md">
                                    <QrCode text={publicUrl} />
                                    <span className="text-[11px] text-muted-foreground">Scannen zum direkten Öffnen auf dem Smartphone</span>
                                </div>
                            )}

                            {/* DSGVO- & Berechtigungs-Optionen */}
                            <div className="space-y-2 pt-1">
                                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                                    <span className="flex items-center gap-1.5 text-foreground font-medium">
                                        <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                                        GPS-Koordinaten & Ort ausblenden (DSGVO)
                                    </span>
                                    <Switch
                                        checked={hideGps}
                                        onCheckedChange={v => handleToggleOption('hideGps', v)}
                                        aria-label="GPS-Koordinaten ausblenden"
                                    />
                                </label>
                                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                                    <span className="text-foreground font-medium">
                                        Download für Gäste erlauben
                                    </span>
                                    <Switch
                                        checked={allowDownload}
                                        onCheckedChange={v => handleToggleOption('allowDownload', v)}
                                        aria-label="Download erlauben"
                                    />
                                </label>
                            </div>
                        </div>
                    )}
                </div>

                {/* 2. Teilen mit registrierten Fotissimo-Nutzer:innen */}
                <div className="rounded-lg border border-border bg-card p-3.5 space-y-3">
                    <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-primary" />
                            Mit Fotissimo-Nutzer:innen teilen
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Gib die E-Mail-Adresse oder den Namen einer registrierten Person ein. Das Bild erscheint dort unter „Geteilt“.
                        </p>
                    </div>

                    <form onSubmit={handleAddRecipient} className="flex items-center gap-1.5">
                        <input
                            type="text"
                            value={recipientInput}
                            onChange={e => setRecipientInput(e.target.value)}
                            placeholder="E-Mail oder Name (z. B. anna@firma.de)"
                            className="flex-1 min-w-0 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                        <Button type="submit" size="sm" variant="secondary" disabled={!recipientInput.trim()}>
                            <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                            Teilen
                        </Button>
                    </form>

                    {sharedWith.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {sharedWith.map(userStr => (
                                <Badge key={userStr} variant="secondary" className="text-xs gap-1 pr-1">
                                    <span>{userStr}</span>
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveRecipient(userStr)}
                                        className="rounded-full p-0.5 hover:bg-muted"
                                        aria-label={`${userStr} entfernen`}
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </Badge>
                            ))}
                        </div>
                    ) : (
                        <p className="text-[11px] text-muted-foreground">
                            Noch keine gezielten Einzelfreigaben vergeben.
                        </p>
                    )}
                </div>

                {/* Footer-Aktionen */}
                {(isPublic || sharedWith.length > 0) && (
                    <div className="flex items-center justify-between pt-1">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive text-xs"
                            onClick={handleRevokeAll}
                        >
                            <Ban className="w-3.5 h-3.5 mr-1.5" />
                            Alle Freigaben beenden
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                            Fertig
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
