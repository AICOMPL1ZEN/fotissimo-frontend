import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Alert, AlertTitle, AlertDescription, Button, Skeleton } from '@shadcn/ui';
import { toast } from 'sonner';
import { ShieldCheck, X, Download, FolderPlus, FolderMinus, Star, EyeOff, Upload, User, LogIn, LogOut, Mail, KeyRound } from 'lucide-react';
import TopBar from '@/components/TopBar.jsx';
import Sidebar from '@/components/Sidebar.jsx';
import PhotoGrid from '@/components/PhotoGrid.jsx';
import Lightbox from '@/components/Lightbox.jsx';
import UploadDialog from '@/components/UploadDialog.jsx';
import AlbumsView, { AlbumDetail, AlbumPickerDialog } from '@/components/AlbumsView.jsx';
import SharedView from '@/components/SharedView.jsx';
import PeopleView from '@/components/PeopleView.jsx';
import SettingsView from '@/components/SettingsView.jsx';
import HelpDialog from '@/components/HelpDialog.jsx';
import ConfirmDialog from '@/components/ConfirmDialog.jsx';
import QrShare from '@/components/QrShare.jsx';
import Logo from '@/components/Logo.jsx';
import useLibrary from '@/hooks/useLibrary.js';
import useOrg from '@/hooks/useOrg.js';
import { usePersisted, onStoreError } from '@/lib/persist.js';
import { buildIndex, searchEntries } from '@/lib/search.js';
import { analyzeImage } from '@/lib/analyze.js';
import { downloadMany } from '@/lib/download.js';
import { CLOUD_TOTAL_GB, FIELD_LABELS } from '@/data/sample.js';
import { user as authSdk } from '@/lib/sdk-stub.js';

const mergeById = (s, c) => (Array.isArray(s) ? [...s, ...c.filter(a => !s.some(x => x.id === a.id))] : c);
const mergeObj = (s, c) => (s && typeof s === 'object' ? { ...s, ...c } : c);
const TITLES = { photos: 'Fotos', videos: 'Videos', favorites: 'Favoriten' };

function useHashRoute(def) {
    const [page, setPage] = useState(location.hash.slice(1) || def);
    useEffect(() => {
        const onHash = () => setPage(location.hash.slice(1) || def);
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, [def]);
    return page;
}

let linkHandled = false;

export default function App() {
    const page = useHashRoute('photos');
    const lib = useLibrary();
    const { org, setOrg, dark, setDark } = useOrg();
    const [albums, setAlbums] = usePersisted('albums', [], mergeById);
    const [shares, setShares] = usePersisted('shares', {}, mergeObj);
    const [privacyAck, setPrivacyAck, privacyLoaded] = usePersisted('privacyAck', false, (s, c) => s === true || c);
    const [storeError, setStoreError] = useState(null);
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState(() => new Set());
    const [viewer, setViewer] = useState(null);
    const [uploadOpen, setUploadOpen] = useState(false);
    const [helpOpen, setHelpOpen] = useState(false);
    const [pickerFor, setPickerFor] = useState(null);
    const [shareItem, setShareItem] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);

    const [authOpen, setAuthOpen] = useState(false);
    const [authMode, setAuthMode] = useState('login'); // 'login' | 'verify' | 'register' | 'confirm'
    const [authEmail, setAuthEmail] = useState('');
    const [authName, setAuthName] = useState('');
    const [authCode, setAuthCode] = useState('');
    const [authBusy, setAuthBusy] = useState(false);

    const [authUser, setAuthUser] = useState(undefined); // undefined = lädt, null = Gast
    useEffect(() => {
        authSdk.me(true).then(u => setAuthUser(u || null)).catch(() => setAuthUser(null));
    }, []);
    const isAuthenticated = !!authUser;

    useEffect(() => onStoreError(setStoreError), []);
    useEffect(() => { setSelected(new Set()); setMenuOpen(false); }, [page]);

    // E-Mail-Links: Token im Fragment (#confirm=…, #login=…) oder in der Query (?confirm=…)
    useEffect(() => {
        if (linkHandled) return;
        const q = new URLSearchParams(window.location.search);
        const h = new URLSearchParams(window.location.hash.replace(/^#\/?/, ''));
        const get = (...keys) => { for (const k of keys) { const v = h.get(k) || q.get(k); if (v) return v; } return ''; };
        const confirmToken = get('confirm', 'confirmToken');
        const loginToken = get('login', 'loginToken');
        const genericToken = get('token');
        const token = confirmToken || loginToken || genericToken;
        if (!token) return;
        linkHandled = true;
        const email = get('email');
        const attempts = confirmToken ? ['confirm'] : loginToken ? ['login'] : ['confirm', 'login'];

        (async () => {
            try {
                let ok = false, lastErr;
                for (const kind of attempts) {
                    try {
                        if (kind === 'confirm') await authSdk.confirm({ token });
                        else await authSdk.verifyLogin({ email, tokenOrCode: token });
                        ok = true; break;
                    } catch (e) { lastErr = e; }
                }
                if (!ok) throw lastErr;
                window.history.replaceState({}, document.title, window.location.pathname);
                const me = await authSdk.me(true);
                if (me) {
                    toast.success('Erfolgreich angemeldet!');
                    setTimeout(() => window.location.reload(), 600);
                } else if (attempts[0] === 'confirm' || attempts.length > 1) {
                    toast.success('Konto bestätigt', { description: 'Bitte jetzt anmelden: Code anfordern.' });
                    setAuthMode('login'); setAuthOpen(true);
                } else {
                    throw new Error('Link akzeptiert, aber keine Session erkannt (Cookie).');
                }
            } catch (err) {
                toast.error('Link ungültig oder abgelaufen', { description: err?.message });
            }
        })();
    }, []);

    async function handleAuthSubmit(e) {
        e.preventDefault();
        setAuthBusy(true);
        const email = authEmail.trim();
        try {
            if (authMode === 'login') {
                await authSdk.requestLogin({ email });
                toast.success('Anmeldecode gesendet', { description: `Bitte prüfe das Postfach von ${email}.` });
                setAuthMode('verify');
            } else if (authMode === 'register') {
                await authSdk.register({ email, name: authName.trim() });
                toast.success('Registrierung gestartet', { description: 'Bitte klicke den Link in der E-Mail oder gib den Token ein.' });
                setAuthMode('confirm');
            } else if (authMode === 'verify') {
                if (!email) throw new Error('Bitte E-Mail-Adresse eingeben.');
                await authSdk.verifyLogin({ email, tokenOrCode: authCode.trim() });
                const me = await authSdk.me(true);
                console.log('[auth] me nach verify:', me);
                if (!me) throw new Error('Code akzeptiert, aber keine Session erkannt (Cookie wird nicht gesetzt oder nicht gesendet).');
                toast.success('Erfolgreich angemeldet!');
                setAuthOpen(false);
                window.location.reload();
            } else {
                await authSdk.confirm({ token: authCode.trim() });
                const me = await authSdk.me(true);
                if (me) {
                    toast.success('Konto aktiviert & angemeldet!');
                    setAuthOpen(false);
                    window.location.reload();
                } else {
                    toast.success('Konto bestätigt', { description: 'Bitte jetzt einen Anmeldecode anfordern.' });
                    setAuthCode('');
                    setAuthMode('login');
                }
            }
        } catch (err) {
            toast.error('Anmeldung fehlgeschlagen', { description: err?.message || 'Bitte Eingaben prüfen.' });
        } finally {
            setAuthBusy(false);
        }
    }


    const byId = useMemo(() => new Map(lib.photos.map(p => [p.id, p])), [lib.photos]);
    const index = useMemo(() => buildIndex(lib.photos), [lib.photos]);
    const albumId = page.startsWith('album/') ? page.slice(6) : null;
    const album = albums.find(a => a.id === albumId);
    const searching = !!query.trim();

    const visible = useMemo(() => {
        if (searching) return searchEntries(lib.photos, index, query);
        if (page === 'videos') return lib.photos.filter(p => p.kind === 'video');
        if (page === 'favorites') return lib.photos.filter(p => p.favorite);
        return lib.photos.filter(p => p.kind === 'photo');
    }, [searching, lib.photos, index, query, page]);

    const toggleSelect = useCallback(id => setSelected(prev => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    }), []);

    const renderGrid = (list, empty, extra = {}) => (
        <PhotoGrid items={list} selected={selected} onToggleSelect={toggleSelect} onToggleFav={lib.toggleFavorite}
            onOpen={id => setViewer({ ids: list.map(p => p.id), index: list.findIndex(p => p.id === id) })}
            empty={empty} {...extra} />
    );

    function updatePhoto(id, patch) {
        const cur = byId.get(id);
        if (!cur) return;
        const at = new Date().toISOString();
        const by = authUser?.name || authUser?.email || lib.me?.email || 'Unbekannt';
        const changes = Object.keys(patch)
            .filter(f => FIELD_LABELS[f] && JSON.stringify(cur[f] ?? '') !== JSON.stringify(patch[f] ?? ''))
            .map(f => ({ field: f, label: FIELD_LABELS[f], from: cur[f] ?? '', to: patch[f] ?? '', at, by }));
        const next = { ...patch };
        if (changes.length) Object.assign(next, { history: [...(cur.history || []), ...changes], lastEditedBy: by, lastEditedAt: at });
        lib.updateEntry(id, next);
    }

    async function analyzePhoto(item) {
        setAnalyzing(true);
        try {
            const r = await analyzeImage(item.thumb);
            updatePhoto(item.id, { aiTags: r.tags, aiCaption: r.caption, aiText: r.text, aiAnalyzedAt: new Date().toISOString() });
            toast.success('KI-Analyse aktualisiert');
        } catch (e) {
            toast.error('KI-Analyse fehlgeschlagen', { description: e?.message });
        } finally {
            setAnalyzing(false);
        }
    }

    const createAlbum = name => {
        const a = { id: `al-${Date.now().toString(36)}`, name, photoIds: [], createdAt: new Date().toISOString() };
        setAlbums(prev => [...prev, a]);
        return a;
    };
    const addToAlbum = (id, ids) => {
        setAlbums(prev => prev.map(a => (a.id === id ? { ...a, photoIds: [...new Set([...a.photoIds, ...ids])] } : a)));
        toast.success(`Zum Album „${albums.find(a => a.id === id)?.name || 'Neues Album'}“ hinzugefügt`);
        setPickerFor(null);
        setSelected(new Set());
    };

    const askHide = ids => setConfirm({
        title: `${ids.length === 1 ? 'Element' : `${ids.length} Elemente`} für dich ausblenden?`,
        description: 'Ausgeblendete Elemente verschwinden für dich auf allen Geräten. Für andere Mitglieder bleiben sie sichtbar, die Datei wird nicht gelöscht.',
        label: 'Ausblenden',
        action: () => {
            lib.hide(ids.map(id => byId.get(id)?.kbId).filter(Boolean));
            setSelected(new Set());
            setViewer(null);
            toast.success('Ausgeblendet');
        },
    });

    async function downloadSelection() {
        const list = [...selected].map(id => byId.get(id)).filter(Boolean);
        const n = await downloadMany(list);
        if (n < list.length) toast.info(`${n} von ${list.length} heruntergeladen`, { description: 'Direkt möglich sind bis zu 5 Uploads aus dieser Sitzung. Ältere Originale lädst du über die Einzelansicht herunter.' });
    }

    const viewerItems = viewer ? viewer.ids.map(id => byId.get(id)).filter(Boolean) : [];
    const loadingGrid = (
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-1.5" aria-label="Wird geladen">
            {Array.from({ length: 18 }, (_, i) => <Skeleton key={i} className="aspect-square rounded-md" />)}
        </div>
    );
    const emptyState = (
        <div className="py-20 text-center max-w-md mx-auto space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
                {searching ? `Keine Treffer für „${query}“.` : page === 'favorites' ? 'Noch keine Favoriten. Markiere Fotos mit dem Stern.'
                    : page === 'videos' ? 'Noch keine Videos.' : 'Noch keine Fotos. Dein erster Upload ist danach für alle berechtigten Teammitglieder sichtbar.'}
            </p>
            {!searching && page !== 'favorites' && <Button onClick={() => setUploadOpen(true)}><Upload className="w-4 h-4 mr-2" />Hochladen</Button>}
        </div>
    );

    return (
        <div className="min-h-screen bg-background text-foreground" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
            <TopBar orgName={org.name} query={query} onQuery={setQuery} onUpload={() => setUploadOpen(true)}
                dark={dark} onToggleDark={() => setDark(d => !d)} onHelp={() => setHelpOpen(true)}
                menuOpen={menuOpen} onMenu={() => setMenuOpen(true)} />
            <div className="md:flex">
                <Sidebar page={page} usedBytes={lib.usedBytes} totalGb={CLOUD_TOTAL_GB} menuOpen={menuOpen} onMenuOpenChange={setMenuOpen} />
                <main className="flex-1 min-w-0 px-4 md:px-6 py-6 space-y-5">
                    {/* Account- & Session-Statusleiste */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3.5 py-2 text-xs">
                        <div className="flex items-center gap-2 text-muted-foreground">
                            <User className="w-4 h-4 text-primary shrink-0" />
                            {isAuthenticated ? (
                                <span>
                                    Angemeldet als <strong className="text-foreground">{authUser.me?.name}</strong> ({lib.me?.email})
                                </span>
                            ) : (
                                <span>
                                    <strong className="text-foreground">Gastmodus</strong> · Melde dich an, um mit deinem Fotissimo-Konto zu arbeiten.
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            {isAuthenticated ? (
                                <Button size="sm" variant="outline" onClick={handleLogout}>
                                    <LogOut className="w-3.5 h-3.5 mr-1.5" />Abmelden
                                </Button>
                            ) : (
                                <>
                                    <Button size="sm" variant="outline" onClick={() => { setAuthMode('register'); setAuthCode(''); setAuthOpen(true); }}>
                                        Registrieren
                                    </Button>
                                    <Button size="sm" onClick={() => { setAuthMode('login'); setAuthCode(''); setAuthOpen(true); }}>
                                        <LogIn className="w-3.5 h-3.5 mr-1.5" />Anmelden
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>

                    {privacyLoaded && !privacyAck && (
                        <div className="flex items-start gap-3 rounded-md bg-muted p-4 border-l-[3px] border-primary">
                            <ShieldCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
                            <p className="flex-1 text-sm text-foreground">
                                <span className="font-bold">Datenschutz: </span>Uploads sind für alle berechtigten Teammitglieder sichtbar. Angezeigt werden nur Vornamen, es gibt keine Gesichtserkennung, und die KI benennt keine Personen.
                            </p>
                            <Button size="sm" variant="secondary" onClick={() => setPrivacyAck(true)}>Verstanden</Button>
                        </div>
                    )}
                    {storeError && (
                        <Alert variant="destructive">
                            <AlertTitle>Lokales Speichern fehlgeschlagen</AlertTitle>
                            <AlertDescription className="flex items-start justify-between gap-3">
                                <span>{storeError}</span>
                                <button type="button" onClick={() => setStoreError(null)} aria-label="Hinweis schließen"><X className="w-4 h-4" /></button>
                            </AlertDescription>
                        </Alert>
                    )}
                    {selected.size > 0 && (
                        <div className="sticky top-[7.25rem] md:top-20 z-20 flex flex-wrap items-center gap-1 rounded-md border border-border bg-card px-2 py-1.5">
                            <Button variant="ghost" size="icon" onClick={() => setSelected(new Set())} aria-label="Auswahl aufheben"><X className="w-4 h-4" /></Button>
                            <span className="text-sm font-bold mr-auto">{selected.size} ausgewählt</span>
                            <Button variant="ghost" size="sm" onClick={downloadSelection}><Download className="w-4 h-4 mr-1.5" />Herunterladen</Button>
                            <Button variant="ghost" size="sm" onClick={() => setPickerFor([...selected])}><FolderPlus className="w-4 h-4 mr-1.5" />Zu Album</Button>
                            {album && (
                                <Button variant="ghost" size="sm" onClick={() => {
                                    setAlbums(prev => prev.map(a => (a.id === album.id ? { ...a, photoIds: a.photoIds.filter(id => !selected.has(id)) } : a)));
                                    setSelected(new Set());
                                }}><FolderMinus className="w-4 h-4 mr-1.5" />Aus Album entfernen</Button>
                            )}
                            <Button variant="ghost" size="sm" onClick={() => { [...selected].forEach(id => { if (!byId.get(id)?.favorite) lib.toggleFavorite(id); }); setSelected(new Set()); }}>
                                <Star className="w-4 h-4 mr-1.5" />Favorit
                            </Button>
                            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => askHide([...selected])}><EyeOff className="w-4 h-4 mr-1.5" />Ausblenden</Button>
                        </div>
                    )}

                    {lib.error ? (
                        <Alert variant="destructive">
                            <AlertTitle>Die Galerie konnte gerade nicht geladen werden</AlertTitle>
                            <AlertDescription className="space-y-3">
                                <p>Bitte prüfe deine Verbindung zum Fotissimo-Server und versuche es erneut.</p>
                                <Button size="sm" variant="outline" onClick={() => location.reload()}>Erneut versuchen</Button>
                                <p className="text-xs opacity-70">Technischer Hinweis: {lib.error.code || lib.error.message || String(lib.error)}</p>
                            </AlertDescription>
                        </Alert>
                    ) : searching || TITLES[page] || !['albums', 'shared', 'people', 'settings'].includes(page) && !albumId ? (
                        <section className="space-y-4">
                            <h1 className="text-2xl font-bold text-foreground">
                                {searching ? `Suchergebnisse · ${visible.length}` : TITLES[page] || 'Fotos'}
                            </h1>
                            {lib.loading ? loadingGrid : renderGrid(visible, emptyState, {
                                grouped: !searching, onEndReached: lib.ensureMore, loadingMore: !lib.backgroundDone,
                            })}
                        </section>
                    ) : albumId ? (
                        <AlbumDetail album={album} count={album ? album.photoIds.filter(id => byId.has(id)).length : 0}
                            shared={shares[albumId] === 'all'} onShare={v => setShares(prev => ({ ...prev, [albumId]: v ? 'all' : 'none' }))}
                            onDelete={() => setConfirm({
                                title: `Album „${album?.name}“ löschen?`, description: 'Die Fotos selbst bleiben erhalten.', label: 'Löschen',
                                action: () => { setAlbums(prev => prev.filter(a => a.id !== albumId)); location.hash = '#albums'; },
                            })}>
                            {album && renderGrid(album.photoIds.map(id => byId.get(id)).filter(Boolean),
                                <p className="py-12 text-center text-sm text-muted-foreground">Dieses Album ist noch leer.</p>)}
                        </AlbumDetail>
                    ) : page === 'albums' ? (
                        <AlbumsView albums={albums} byId={byId} shares={shares} onCreate={createAlbum} />
                    ) : page === 'shared' ? (
                        <SharedView me={lib.me} photos={lib.photos} albums={albums} shares={shares} renderGrid={renderGrid} />
                    ) : page === 'people' ? (
                        <PeopleView me={lib.me} photos={lib.photos} onSearch={n => { setQuery(n); location.hash = '#photos'; }} />
                    ) : (
                        <SettingsView org={org} setOrg={setOrg} dark={dark} setDark={setDark} onReset={lib.resetAll}
                            usedBytes={lib.usedBytes} totalGb={CLOUD_TOTAL_GB} />
                    )}
                </main>
            </div>
            <footer className="border-t border-border py-4 px-4 flex items-center justify-center gap-3 text-xs text-muted-foreground">
                <Logo className="h-6" alt="" />
                <span>Fotissimo · AI COMPL1ZEN UG</span>
            </footer>

            {/* Passwortlos-Login & Registrierungs-Modal */}
            {authOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setAuthOpen(false)}>
                    <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-xl space-y-4" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between">
                            <h2 className="text-lg font-bold text-foreground">
                                {authMode === 'login' && 'Bei Fotissimo anmelden'}
                                {authMode === 'verify' && 'Anmeldecode eingeben'}
                                {authMode === 'register' && 'Neues Konto registrieren'}
                                {authMode === 'confirm' && 'Registrierung bestätigen'}
                            </h2>
                            <button type="button" onClick={() => setAuthOpen(false)} className="text-muted-foreground hover:text-foreground" aria-label="Schließen">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleAuthSubmit} className="space-y-4">
                        {(authMode === 'login' || authMode === 'register' || authMode === 'verify') && (
    <div className="space-y-1.5">
        <label className="block text-xs font-semibold text-foreground">E-Mail-Adresse</label>
        <div className="relative">
            <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
            <input
                type="email"
                required
                value={authEmail}
                onChange={e => setAuthEmail(e.target.value)}
                placeholder="name@firma.de"
                className="w-full rounded-md border border-border bg-background pl-9 pr-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
        </div>
    </div>
)}

    e.preventDefault();
    setAuthBusy(true);
    const email = authEmail.trim();
    try {
        if (authMode === 'login') {
            await authSdk.requestLogin({ email });
            toast.success('Anmeldecode gesendet', { description: `Bitte prüfe das Postfach von ${email}.` });
            setAuthMode('verify');
        } else if (authMode === 'register') {
            await authSdk.register({ email, name: authName.trim() });
            toast.success('Registrierung gestartet', { description: 'Bitte klicke den Link in der E-Mail oder gib den Token ein.' });
            setAuthMode('confirm');
        } else {
            if (authMode === 'verify') {
                if (!email) throw new Error('Bitte E-Mail-Adresse eingeben.');
                await authSdk.verifyLogin({ email, tokenOrCode: authCode.trim() });
            } else {
                await authSdk.confirm({ token: authCode.trim() });
            }
            const me = await authSdk.me(true);
            console.log('[auth] me nach Login:', me);
            if (!me) throw new Error('Code akzeptiert, aber keine Session erkannt (Cookie wird nicht gesetzt oder nicht gesendet).');
            toast.success('Erfolgreich angemeldet!');
            setAuthOpen(false);
            window.location.reload();
        }
    } catch (err) {
        toast.error('Anmeldung fehlgeschlagen', { description: err?.message || 'Bitte Eingaben prüfen.' });
    } finally {
        setAuthBusy(false);
    }
}


                            {authMode === 'register' && (
                                <div className="space-y-1.5">
                                    <label className="block text-xs font-semibold text-foreground">Vorname / Anzeigename</label>
                                    <input
                                        type="text"
                                        required
                                        value={authName}
                                        onChange={e => setAuthName(e.target.value)}
                                        placeholder="z. B. Boris"
                                        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                                    />
                                </div>
                            )}

                            {(authMode === 'verify' || authMode === 'confirm') && (
                                <div className="space-y-1.5">
                                    <label className="block text-xs font-semibold text-foreground">
                                        {authMode === 'verify' ? 'Code oder Token aus deiner E-Mail' : 'Bestätigungs-Token aus deiner E-Mail'}
                                    </label>
                                    <div className="relative">
                                        <KeyRound className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                                        <input
                                            type="text"
                                            required
                                            value={authCode}
                                            onChange={e => setAuthCode(e.target.value)}
                                            placeholder="Code hier einfügen"
                                            className="w-full rounded-md border border-border bg-background pl-9 pr-3 py-2 text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center justify-end gap-2 pt-2">
                                <Button type="button" variant="ghost" onClick={() => setAuthOpen(false)}>Abbrechen</Button>
                                <Button type="submit" disabled={authBusy}>
                                    {authBusy ? 'Bitte warten…' : authMode === 'login' ? 'Code anfordern' : authMode === 'register' ? 'Registrieren' : 'Bestätigen'}
                                </Button>
                            </div>
                        </form>

                        <div className="border-t border-border pt-3 flex items-center justify-between text-xs text-muted-foreground">
                            {authMode === 'login' ? (
                                <>
                                    <button type="button" className="underline hover:text-foreground" onClick={() => setAuthMode('register')}>
                                        Noch kein Konto? Registrieren
                                    </button>
                                    <button type="button" className="underline hover:text-foreground" onClick={() => setAuthMode('verify')}>
                                        Code bereits erhalten?
                                    </button>
                                </>
                            ) : (
                                <button type="button" className="underline hover:text-foreground" onClick={() => setAuthMode('login')}>
                                    Zurück zur Anmeldung
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {viewer && viewerItems.length > 0 && (
                <Lightbox items={viewerItems} index={viewer.index} onIndex={i => setViewer(v => ({ ...v, index: i }))} onClose={() => setViewer(null)}
                    onUpdate={updatePhoto} onToggleFav={lib.toggleFavorite} onHide={item => askHide([item.id])}
                    onAnalyze={analyzePhoto} analyzing={analyzing} onAddToAlbum={item => setPickerFor([item.id])} onShare={setShareItem} />
            )}
            <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} me={lib.me} spaceId={lib.spaceId} onUploaded={lib.addPhotos} />
            <AlbumPickerDialog open={!!pickerFor} onOpenChange={o => { if (!o) setPickerFor(null); }} albums={albums} count={pickerFor?.length || 0}
                onPick={id => addToAlbum(id, pickerFor)}
                onCreate={name => { const a = createAlbum(name); setAlbums(prev => prev.map(x => (x.id === a.id ? { ...x, photoIds: [...pickerFor] } : x))); toast.success(`Album „${name}“ angelegt`); setPickerFor(null); setSelected(new Set()); }} />
            <QrShare item={shareItem} onOpenChange={o => { if (!o) setShareItem(null); }} />
            <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
            <ConfirmDialog open={!!confirm} onOpenChange={o => { if (!o) setConfirm(null); }} destructive
                title={confirm?.title} description={confirm?.description} confirmLabel={confirm?.label} onConfirm={confirm?.action} />
        </div>
    );
}
