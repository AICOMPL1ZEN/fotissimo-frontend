import React, { useMemo } from 'react';
import { ShieldCheck } from 'lucide-react';

export default function PeopleView({ me, photos, onSearch }) {
    const names = useMemo(() => {
        const m = new Map();
        photos.forEach(p => (p.people || []).forEach(n => {
            const first = String(n).trim().split(/\s+/)[0];
            if (first) m.set(first, (m.get(first) || 0) + 1);
        }));
        return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'));
    }, [photos]);
    const mine = photos.filter(p => p.uploadedById === me?.id).length;
    const initial = (me?.name || me?.email || '?').trim()[0]?.toUpperCase();

    return (
        <section className="space-y-8">
            <header>
                <h1 className="text-2xl font-bold text-foreground">Personen</h1>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <ShieldCheck className="w-4 h-4" aria-hidden />Nur manuell vergebene Vornamen – keine Gesichtserkennung.
                </p>
            </header>
            <div className="flex items-center gap-4 border-b border-border pb-6">
                <span className="w-14 h-14 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xl font-bold" aria-hidden>{initial}</span>
                <div>
                    <p className="font-bold text-foreground">{me?.name || 'Du'}</p>
                    {me?.email && <p className="text-sm text-muted-foreground">{me.email}</p>}
                    <p className="text-xs text-muted-foreground mt-0.5">{mine} eigene Uploads</p>
                </div>
            </div>
            <div className="space-y-3">
                <h2 className="text-lg font-bold text-foreground">In Fotos markiert</h2>
                {names.length ? (
                    <ul className="flex flex-wrap gap-2">
                        {names.map(([n, c]) => (
                            <li key={n}>
                                <button type="button" onClick={() => onSearch(n)}
                                    className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                    {n}<span className="text-xs text-muted-foreground tabular-nums">{c}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-sm text-muted-foreground">Noch keine Personen markiert. Vornamen vergibst du beim Upload oder in der Detailansicht.</p>
                )}
            </div>
        </section>
    );
}