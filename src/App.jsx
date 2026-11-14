import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Alert, AlertTitle, AlertDescription, Button, Skeleton } from '@shadcn/ui';
import { toast } from 'sonner';
import {
    ShieldCheck, X, Download, FolderPlus, FolderMinus, Star, Trash2,
    Upload, User, LogOut, Mail, MailCheck, Sun, Moon, HelpCircle
} from 'lucide-react';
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
const SIDEBAR_STORAGE_KEY = 'fotissimo-sidebar-collapsed';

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
    const { org, setOrg, dark, setDark } = useOrg();
    const [helpOpen, setHelpOpen] = useState(false);

    // Auth-State: undefined = Session wird geprüft, null = nicht angemeldet, Objekt = angemeldet
    const [authUser, setAuthUser] = useState(undefined);
    const [authMode, setAuthMode] = useState('login'); // 'login' | 'register' | 'sent'
    const [sentKind, setSentKind] = useState('login'); // 'login' | 'register'
    const [authEmail, setAuthEmail] = useState('');
    const [authName, setAuthName] = useState('');
    const [authBusy, setAuthBusy] = useState(false);

    useEffect(() => {
        authSdk.me(true).then(u => setAuthUser(u || null)).catch(() => setAuthUser(null));
    }, []);

    // E-Mail-Links: Token im Fragment (#confirm=…, #login=…) oder in der Query (?confirm=…)
    useEffect(() => {
        if (linkHandled) return;
        const q = new URLSearchParams(window.location.search);
        const h = new URLSearchParams(window.location.hash.replace(/^#\/?/, ''));
        const get = (...keys) => {
            for (const k of keys) {
                const v = h.get(k) || q.get(k);
                if (v) return v;
            }
            return '';
        };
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
                let ok = false;
                let lastErr;
                for (const kind of attempts) {
                    try {
                        if (kind === 'confirm') await authSdk.confirm({ token });
                        else await authSdk.verifyLogin({ email, tokenOrCode: token });
                        ok = true;
                        break;
                    } catch (e) {
                        lastErr = e;
                    }
                }
                if (!ok) throw lastErr;
                window.history.replaceState({}, document.title, window.location.pathname);
                const me = await authSdk.me(true);
                if (me) {
                    toast.success('Erfolgreich angemeldet!');
                    setAuthUser(me);
                } else if (attempts[0] === 'confirm' || attempts.length > 1) {
                    toast.success('Konto bestätigt', { description: 'Fordere jetzt deinen Anmeldelink an.' });
                    setAuthMode('login');
                    setAuthUser(null);
                } else {
                    throw new Error('Link akzeptiert, aber keine Session erkannt (Cookie).');
                }
            } catch (err) {
                window.history.replaceState({}, document.title, window.location.pathname);
                toast.error('Link ungültig oder abgelaufen', { description: err?.message || 'Bitte fordere einen neuen Link an.' });
            }
        })();
    }, []);

    async function sendLoginLink(email) {
        await authSdk.requestLogin({ email });
        setSentKind('login');
        setAuthMode('sent');
    }

    async function handleAuthSubmit(e) {
        e.preventDefault();
        setAuthBusy(true);
        const email = authEmail.trim();
        try {
            if (!email) throw new Error('Bitte E-Mail-Adresse eingeben.');
            if (authMode === 'login') {
                await sendLoginLink(email);
            } else if (authMode === 'register') {
                await authSdk.register({ email, name: authName.trim() });
                setSentKind('register');
                setAuthMode('sent');
            }
        } catch (err) {
            toast.error('Das hat nicht geklappt', { description: err?.message || 'Bitte Eingaben prüfen.' });
        } finally {
            setAuthBusy(false);
        }
    }

    async function handleResend() {
        setAuthBusy(true);
        try {
            await sendLoginLink(authEmail.trim());
            toast.success('Neuer Anmeldelink gesendet', {
                description: 'Pro Minute wird höchstens ein Link verschickt.',
            });
        } catch (err) {
            toast.error('Senden fehlgeschlagen', { description: err?.message });
        } finally {
            setAuthBusy(false);
        }
    }

    async function handleLogout() {
        try {
            await authSdk.logout();
            setAuthUser(null);
            setAuthMode('login');
            toast.success('Abgemeldet');
        } catch (err) {
            toast.error('Abmelden fehlgeschlagen', { description: err?.message });
        }
    }

    // 1. Session wird noch geprüft -> nichts aus der Bibliothek laden oder zeigen
    if (authUser === undefined) {
        return (
            <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
                <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
                    <Logo className="h-8" alt="Fotissimo" />
                    <span>Anmeldung wird geprüft…</span>
                </div>
            </div>
        );
    }

    // 2. Nicht angemeldet -> ausschließlich Anmelde-/Registrierungsseite zeigen
    if (!authUser) {
        return (
            <div className="min-h-screen bg-background text-foreground flex flex-col justify-between" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
                <header className="border-b border-border px-4 md:px-6 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <Logo className="h-7" alt="Fotissimo" />
                        <span className="font-bold text-base text-foreground">{org?.name || 'Fotissimo'}</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" onClick={() => setDark(d => !d)} aria-label="Darstellung wechseln">
                            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setHelpOpen(true)} aria-label="Hilfe">
                            <HelpCircle className="w-4 h-4" />
                        </Button>
                    </div>
                </header>

                <main className="flex-1 flex items-center justify-center p-4">
                    <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-xl space-y-5">
                        <div className="space-y-1">
                            <h1 className="text-xl font-bold text-foreground">
                                {authMode === 'login' && 'Bei Fotissimo anmelden'}
                                {authMode === 'register' && 'Neues Konto registrieren'}
                                {authMode === 'sent' && 'Prüfe dein Postfach'}
                            </h1>
                            <p className="text-xs text-muted-foreground">
                                {authMode === 'login' && 'Die Mediathek ist geschützt. Bitte melde dich per E-Mail-Link an.'}
                                {authMode === 'register' && 'Erstelle ein Konto, um auf die gemeinsame Mediathek zuzugreifen.'}
                                {authMode === 'sent' && 'Pro Minute wird höchstens ein Link verschickt.'}
                            </p>
                        </div>

                        {authMode === 'sent' ? (
                            <div className="space-y-4">
                                <div className="flex items-start gap-3 rounded-md bg-muted p-4">
                                    <MailCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden />
                                    <div className="text-sm text-foreground space-y-2">
                                        <p>
                                            {sentKind === 'register'
                                                ? <>Wir haben einen Bestätigungslink an <strong>{authEmail.trim()}</strong> geschickt.</>
                                                : <>Wir haben einen Anmeldelink an <strong>{authEmail.trim()}</strong> geschickt.</>}
                                        </p>
                                        <p className="text-muted-foreground">
                                            Öffne den Link auf <strong>diesem Gerät</strong> im selben Browser. Auf einem anderen Gerät wirst du dort angemeldet, nicht hier.
                                        </p>
                                    </div>
                                </div>
                                {sentKind === 'login' && (
                                    <div className="flex items-center justify-end">
                                        <Button type="button" variant="outline" disabled={authBusy} onClick={handleResend}>
                                            {authBusy ? 'Bitte warten…' : 'Link erneut senden'}
                                        </Button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <form onSubmit={handleAuthSubmit} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="block text-xs font-semibold text-foreground">E-Mail-Adresse</label>
                                    <div className="relative">
                                        <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                                        <input
                                            type="email"
                                            required
                                            autoFocus
                                            value={authEmail}
                                            onChange={e => setAuthEmail(e.target.value)}
                                            placeholder="name@firma.de"
                                            className="w-full rounded-md border border-border bg-background pl-9 pr-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                                        />
                                    </div>
                                </div>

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

                                <Button type="submit" className="w-full" disabled={authBusy}>
                                    {authBusy ? 'Bitte warten…' : authMode === 'login' ? 'Anmeldelink senden' : 'Registrieren'}
                                </Button>
                            </form>
                        )}

                        <div className="border-t border-border pt-3 flex items-center justify-between text-xs text-muted-foreground">
                            {authMode === 'login' && (
                                <button type="button" className="underline hover:text-foreground" onClick={() => setAuthMode('register')}>
                                    Noch kein Konto? Registrieren
                                </button>
                            )}
                            {authMode === 'register' && (
                                <button type="button" className="underline hover:text-foreground" onClick={() => setAuthMode('login')}>
                                    Schon ein Konto? Anmelden
                                </button>
                            )}
                            {authMode === 'sent' && (
                                <button type="button" className="underline hover:text-foreground" onClick={() => setAuthMode('login')}>
                                    Andere E-Mail-Adresse verwenden
                                </button>
                            )}
                        </div>
                    </div>
                </main>

                <footer className="border-t border-border py-4 px-4 flex items-center justify-center gap-3 text-xs text-muted-foreground">
                    <Logo className="h-6" alt="" />
                    <span>Fotissimo · AI COMPL1ZEN UG</span>
                </footer>

                <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
            </div>
        );
    }

    // 3. Angemeldet -> erst jetzt Bibliothek mounten
    return (
        <AuthenticatedApp
            authUser={authUser}
            onLogout={handleLogout}
            org={org}
            setOrg={setOrg}
            dark={dark}
            setDark={setDark}
            helpOpen={helpOpen}
            setHelpOpen={setHelpOpen}
        />
    );
}

function AuthenticatedApp({ authUser, onLogout, org, setOrg, dark, setDark, helpOpen, setHelpOpen }) {
    const page = useHashRoute('photos');
    const lib = useLibrary();
    const [albums, setAlbums] = usePersisted('albums', [], mergeById);
    const [shares, setShares] = usePersisted('shares', {}, mergeObj);
    const [privacyAck, setPrivacyAck, privacyLoaded] = usePersisted('privacyAck', false, (s, c) => s === true || c);
    const [storeError, setStoreError] = useState(null);
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState(() => new Set());
    const [viewer, setViewer] = useState(null);
    const [uploadOpen, setUploadOpen] = useState(false);
    const [pickerFor, setPickerFor] = useState(null);
    const [shareItem, setShareItem] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
        try {
            return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
        } catch {
            return false;
        }
    });

    useEffect(() => {
        try {
            localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed ? '1' : '0');
        } catch {
            /* localStorage nicht verfügbar */
        }
    }, [sidebarCollapsed]);

    useEffect(() => onStoreError(setStoreError), []);
    useEffect(() => { setSelected(new Set()); setMenuOpen(false); }, [page]);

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
        <PhotoGrid
            items={list}
            selected={selected}
            onToggleSelect={toggleSelect}
            onToggleFav={lib.toggleFavorite}
            onOpen={id => setViewer({ ids: list.map(p => p.id), index: list.findIndex(p => p.id === id) })}
            empty={empty}
            {...extra}
        />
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

    // Unwiderrufliches Löschen mit expliziter Sicherheitsabfrage ("Bist du sicher?")
    const askDelete = ids => {
        const items = ids.map(id => byId.get(id)).filter(Boolean);
        if (!items.length) return;
        const singleTitle = items.length === 1 ? (items[0].title || items[0].filename || 'dieses Element') : null;
        setConfirm({
            title: items.length === 1
                ? `„${singleTitle}“ unwiderruflich löschen?`
                : `${items.length} Elemente unwiderruflich löschen?`,
            description: 'Bist du sicher? Die Auswahl wird dauerhaft aus der Mediathek und aus allen Alben entfernt. Diese Aktion kann nicht rückgängig gemacht werden.',
            label: 'Ja, endgültig löschen',
            action: async () => {
                const kbIds = items.map(x => x.kbId || x.id).filter(Boolean);
                const idSet = new Set(ids);
                if (typeof lib.remove === 'function') {
                    await lib.remove(kbIds, ids);
                } else {
                    await lib.hide(kbIds);
                }
                setAlbums(prev => prev.map(a => ({ ...a, photoIds: a.photoIds.filter(pid => !idSet.has(pid)) })));
                setSelected(new Set());
                setViewer(null);
                toast.success(items.length === 1 ? 'Endgültig gelöscht' : `${items.length} Elemente endgültig gelöscht`);
            },
        });
    };

    async function downloadSelection() {
        const list = [...selected].map(id => byId.get(id)).filter(Boolean);
        const n = await downloadMany(list);
        if (n < list.length) {
            toast.info(`${n} von ${list.length} heruntergeladen`, {
                description: 'Direkt möglich sind bis zu 5 Uploads aus dieser Sitzung. Ältere Originale lädst du über die Einzelansicht herunter.',
            });
        }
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
            {!searching && page !== 'favorites' && (
                <Button onClick={() => setUploadOpen(true)}>
                    <Upload className="w-4 h-4 mr-2" />Hochladen
                </Button>
            )}
        </div>
    );

    const displayName = authUser?.name || authUser?.email?.split('@')[0] || 'Nutzer';

    return (
        <div className="min-h-screen bg-background text-foreground flex flex-col" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
            <TopBar
                orgName={org.name}
                query={query}
                onQuery={setQuery}
                onUpload={() => setUploadOpen(true)}
                dark={dark}
                onToggleDark={() => setDark(d => !d)}
                onHelp={() => setHelpOpen(true)}
                menuOpen={menuOpen}
                onMenu={() => setMenuOpen(o => !o)}
                sidebarCollapsed={sidebarCollapsed}
                onToggleSidebar={() => setSidebarCollapsed(c => !c)}
            />
            <div className="flex-1 md:flex">
                <Sidebar
                    page={page}
                    usedBytes={lib.usedBytes}
                    totalGb={CLOUD_TOTAL_GB}
                    menuOpen={menuOpen}
                    onMenuOpenChange={setMenuOpen}
                    collapsed={sidebarCollapsed}
                    onCollapsedChange={setSidebarCollapsed}
                />
                <main className="flex-1 min-w-0 px-4 md:px-6 py-6 space-y-5">
                    {/* Account- & Session-Statusleiste */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3.5 py-2 text-xs">
                        <div className="flex items-center gap-2 text-muted-foreground">
                            <User className="w-4 h-4 text-primary shrink-0" />
                            <span>
                                Angemeldet als <strong className="text-foreground">{displayName}</strong> ({authUser?.email})
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button size="sm" variant="outline" onClick={onLogout}>
                                <LogOut className="w-3.5 h-3.5 mr-1.5" />Abmelden
                            </Button>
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
                            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => askDelete([...selected])}>
                                <Trash2 className="w-4 h-4 mr-1.5" />Endgültig löschen
                            </Button>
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
                        <AlbumDetail
                            album={album}
                            count={album ? album.photoIds.filter(id => byId.has(id)).length : 0}
                            shared={shares[albumId] === 'all'}
                            onShare={v => setShares(prev => ({ ...prev, [albumId]: v ? 'all' : 'none' }))}
                            onDelete={() => setConfirm({
                                title: `Album „${album?.name}“ löschen?`,
                                description: 'Bist du sicher? Das Album wird gelöscht, die Fotos selbst bleiben in der Mediathek erhalten.',
                                label: 'Album löschen',
                                action: () => { setAlbums(prev => prev.filter(a => a.id !== albumId)); location.hash = '#albums'; },
                            })}
                        >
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
                        <SettingsView
                            org={org}
                            setOrg={setOrg}
                            dark={dark}
                            setDark={setDark}
                            onReset={lib.resetAll}
                            usedBytes={lib.usedBytes}
                            totalGb={CLOUD_TOTAL_GB}
                        />
                    )}
                </main>
            </div>
            <footer className="border-t border-border py-4 px-4 flex items-center justify-center gap-3 text-xs text-muted-foreground">
                <Logo className="h-6" alt="" />
                <span>Fotissimo · AI COMPL1ZEN UG</span>
            </footer>

            {viewer && viewerItems.length > 0 && (
                <Lightbox
                    items={viewerItems}
                    index={viewer.index}
                    onIndex={i => setViewer(v => ({ ...v, index: i }))}
                    onClose={() => setViewer(null)}
                    onUpdate={updatePhoto}
                    onToggleFav={lib.toggleFavorite}
                    onDelete={item => askDelete([item.id])}
                    onHide={item => askDelete([item.id])}
                    onAnalyze={analyzePhoto}
                    analyzing={analyzing}
                    onAddToAlbum={item => setPickerFor([item.id])}
                    onShare={setShareItem}
                />
            )}
            <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} me={lib.me} spaceId={lib.spaceId} onUploaded={lib.addPhotos} />
            <AlbumPickerDialog
                open={!!pickerFor}
                onOpenChange={o => { if (!o) setPickerFor(null); }}
                albums={albums}
                count={pickerFor?.length || 0}
                onPick={id => addToAlbum(id, pickerFor)}
                onCreate={name => {
                    const a = createAlbum(name);
                    setAlbums(prev => prev.map(x => (x.id === a.id ? { ...x, photoIds: [...pickerFor] } : x)));
                    toast.success(`Album „${name}“ angelegt`);
                    setPickerFor(null);
                    setSelected(new Set());
                }}
            />
            <QrShare item={shareItem} onOpenChange={o => { if (!o) setShareItem(null); }} />
            <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
            <ConfirmDialog
                open={!!confirm}
                onOpenChange={o => { if (!o) setConfirm(null); }}
                destructive
                title={confirm?.title}
                description={confirm?.description}
                confirmLabel={confirm?.label}
                onConfirm={confirm?.action}
            />
        </div>
    );
}
