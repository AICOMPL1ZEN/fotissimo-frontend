import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, Button } from '@shadcn/ui';
import { Copy, Check } from 'lucide-react';
import { qrMatrix } from '@/lib/qr.js';

function hostOrigin() {
    const anc = window.location.ancestorOrigins;
    if (anc && anc.length) return anc[anc.length - 1];
    try {
        if (document.referrer) return new URL(document.referrer).origin;
    } catch (e) {
        console.warn('Fotissimo: Herkunft nicht ermittelbar', e?.message);
    }
    return '';
}

export function QrCode({ text, size = 208 }) {
    const matrix = useMemo(() => {
        try { return qrMatrix(text); } catch (e) { return null; }
    }, [text]);
    if (!matrix) return <p className="text-sm text-muted-foreground">Der Link ist zu lang für einen QR-Code.</p>;
    const n = matrix.length + 8;
    let d = '';
    matrix.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    return (
        <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} role="img" aria-label="QR-Code zum Element" shapeRendering="crispEdges" className="rounded-md">
            <rect width={n} height={n} fill="#fff" />
            <path d={d} fill="#000" />
        </svg>
    );
}

export default function QrShare({ item, onOpenChange }) {
    const [copied, setCopied] = useState(false);
    const copy = async text => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (e) {
            toast.error('Kopieren nicht möglich', { description: e?.message });
        }
    };
    const origin = hostOrigin();
    const url = item?.kbHref ? `${origin}${item.kbHref}` : '';
    return (
        <Dialog open={!!item} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle>Teilen</DialogTitle>
                    <DialogDescription>Nur Mitglieder dieses Workspaces können den Link öffnen.</DialogDescription>
                </DialogHeader>
                {url && origin ? (
                    <div className="flex flex-col items-center gap-4">
                        <QrCode text={url} />
                        <Button variant="secondary" onClick={() => copy(url)} className="w-full">
                            {copied ? <Check className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}
                            {copied ? 'Link kopiert' : 'Link kopieren'}
                        </Button>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">
                        Für dieses Element ist noch kein vollständiger Link verfügbar. Öffne es über den Link „Im Wissensspeicher öffnen“ und teile die Adresse von dort.
                    </p>
                )}
            </DialogContent>
        </Dialog>
    );
}