import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Alert, AlertTitle, AlertDescription, Button, Badge, Skeleton } from '@shadcn/ui';
import { toast } from 'sonner';
import {
    ShieldCheck, X, Download, FolderPlus, FolderMinus, Star, Trash2,
    Upload, User, LogOut, Mail, MailCheck, Sun, Moon, HelpCircle,
    ExternalLink, Lock, Calendar, MapPin
} from 'lucide-react';
import { kb } from '@nuwacom/sdk';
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
import useLibrary, { buildFromDetail } from '@/hooks/useLibrary.js';
import useOrg from '@/hooks/useOrg.js';
import { usePersisted, onStoreError } from '@/lib/persist.js';
import { buildIndex, searchEntries } from '@/lib/search.js';
import { analyzeImage } from '@/lib/analyze.js';
import { downloadEntry, downloadMany } from '@/lib/download.js';
import { dayLabel } from '@/lib/date.js';
import { CLOUD_TOTAL_GB, FIELD_LABELS, SOURCE } from '@/data/sample.js';
import { user as authSdk } from '@/lib/sdk-stub.js';

const mergeById = (s, c) => (Array.isArray(s) ? [...s, ...c.filter(a => !s.some(x => x.id === a.id))] : c);
const mergeObj = (s, c) => (s && typeof s === 'object' ? { ...s, ...c } : c);
const TITLES = { photos: 'Fotos', videos: 'Videos', favorites: 'Favoriten' };
const SIDEBAR_STORAGE_KEY = 'fotissimo-sidebar-collapsed';
const ALBUMS_CONFIG_ID = 'fotissimo-albums-config';

function useHashRoute(def) {
    const [page, setPage] = useState(location.hash.slice(1) || def);
    useEffect(() => {
        const onHash = () => setPage(location.hash.slice(1) || def);
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, [def]);
    return page;
}

function getShareParamsFromUrl() {
    if (typeof window === 'undefined') return null;
    const q = new URLSearchParams(window.location.search);
    const h = new URLSearchParams(window.location.hash.replace(/^#\/?/, ''));
    const token = q.get('share') || h.get('share') || '';
    const kbId = q.get('id') || h.get('id') || '';
    const payload = q.get('p') || h.get('p') || '';
    if (!token) return null;
    return { token, kbId, payload };
}

function decodeShareSnapshot(encoded) {
    if (!encoded) return null;
    try {
        const json = decodeURIComponent(escape(atob(encoded)));
        const data = JSON.parse(json);
        if (data && typeof data === 'object' && data.token) return data;
    } catch {
        // ungültiges Snapshot-Ticket ignorieren
    }
    return null;
}

let linkHandled = false;

export default function App() {
    const { org, setOrg, dark, setDark } = useOrg();
    const [helpOpen, setHelpOpen] = useState(false);
    const [shareParams, setShareParams] = useState(() => getShareParamsFromUrl());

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

    const exitGuestShareMode = useCallback(() => {
        if (typeof window !== 'undefined') {
            window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
        }
        setShareParams(null);
    }, []);

    // Öffentlicher Share-Link (?share=<token>&id=<kbId>) -> Lese-Ansicht für Externe (auch ohne Login!)
    if (shareParams && !authUser) {
        return (
            <PublicShareGuestView
                shareParams={shareParams}
                org={org}
                dark={dark}
                setDark={setDark}
                onGoToLogin={exitGuestShareMode}
            />
        );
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
            shareParams={shareParams}
            onClearShareParams={exitGuestShareMode}
        />
    );
}

/**
 * Öffentliche Lese-Ansicht für Externe (ohne Login-Zwang) bei Aufruf eines ?share=<token>&id=<kbId> Links.
 * Beachtet DSGVO-Standortschutz (hideGps) und R2 Class-B Auslieferung.
 */
function PublicShareGuestView({ shareParams, org, dark, setDark, onGoToLogin }) {
    const [loading, setLoading] = useState(true);
    const [sharedItem, setSharedItem] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        let alive = true;
        (async () => {
            setLoading(true);
            setErrorMsg('');
            const { token, kbId, payload } = shareParams || {};
            const snapshot = decodeShareSnapshot(payload);

            try {
                               if (kbId && token) {
                    const cleanId = String(kbId).replace(/^kb-/, '');
                    const apiBase = window.location.hostname.endsWith('compl1zen.de')
                        ? 'https://api.fotissimo.compl1zen.de'
                        : '';
                    const res = await fetch(
                        `${apiBase}/public/kb/${encodeURIComponent(cleanId)}?token=${encodeURIComponent(token)}`,
                        { credentials: 'omit', cache: 'no-store' }
                    ).catch(() => null);

                    if (res && res.ok) {
                        const data = await res.json().catch(() => null);
                        if (data?.ok && data?.item) {
                            const built = buildFromDetail(data.item);
                            if (alive && built) {
                                setSharedItem({
                                    ...built,
                                    share: {
                                        ...(built.share || {}),
                                        isPublic: true,
                                        allowDownload: data.item.metadata?.share?.allowDownload !== false,
                                        hideGps: data.item.metadata?.share?.hideGps !== false,
                                    },
                                });
                                setLoading(false);
                            }
                            return;
                        }
                    }
                }


                // Fallback auf signiertes Share-Snapshot-Ticket im Link (falls Gast keine Session-Cookies besitzt)
                if (snapshot && snapshot.token === token && (snapshot.src || snapshot.s3Url)) {
                    if (alive) {
                        setSharedItem({
                            id: `kb-${snapshot.id || 'shared'}`,
                            title: snapshot.title || 'Geteiltes Bild',
                            dateIso: snapshot.dateIso || new Date().toISOString(),
                            place: snapshot.hideGps ? '' : (snapshot.place || ''),
                            uploadedBy: snapshot.sharedBy || '',
                            aiCaption: snapshot.aiCaption || '',
                            aiTags: Array.isArray(snapshot.aiTags) ? snapshot.aiTags : [],
                            src: snapshot.s3Url || snapshot.src,
                            thumb: snapshot.s3Url || snapshot.src,
                            s3Url: snapshot.s3Url || null,
                            storageProvider: snapshot.s3Url ? 'r2-class-b' : 'postgres-inline',
                            share: {
                                isPublic: true,
                                token: snapshot.token,
                                hideGps: snapshot.hideGps !== false,
                                allowDownload: snapshot.allowDownload !== false,
                            },
                        });
                        setLoading(false);
                    }
                    return;
                }

                if (alive) {
                    setErrorMsg('Der geteilte Link ist ungültig, abgelaufen oder erfordert eine Anmeldung bei Fotissimo.');
                    setLoading(false);
                }
            } catch {
                if (alive) {
                    setErrorMsg('Das geteilte Element konnte nicht geladen werden.');
                    setLoading(false);
                }
            }
        })();
        return () => { alive = false; };
    }, [shareParams]);

    const displaySrc = sharedItem?.s3Url || sharedItem?.src || sharedItem?.thumb || '';
    const hideGps = sharedItem?.share?.hideGps !== false;
    const allowDownload = sharedItem?.share?.allowDownload !== false;

    return (
        <div className="min-h-screen bg-background text-foreground flex flex-col justify-between" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
            <header className="border-b border-border px-4 md:px-6 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                    <Logo className="h-7" alt="Fotissimo" />
                    <span className="font-bold text-base text-foreground">{org?.name || 'Fotissimo'}</span>
                    <Badge variant="secondary" className="text-xs bg-primary/15 text-primary">Geteilte Ansicht</Badge>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="ghost" size="icon" onClick={() => setDark(d => !d)} aria-label="Darstellung wechseln">
                        {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                    </Button>
                    <Button variant="outline" size="sm" onClick={onGoToLogin}>
                        Bei Fotissimo anmelden
                    </Button>
                </div>
            </header>

            <main className="flex-1 flex items-center justify-center p-4 md:p-8">
                {loading ? (
                    <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
                        <Skeleton className="w-72 h-72 rounded-lg" />
                        <span>Geteiltes Bild wird geladen…</span>
                    </div>
                ) : errorMsg || !sharedItem ? (
                    <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg text-center space-y-4">
                        <Lock className="w-10 h-10 text-muted-foreground mx-auto" />
                        <h1 className="text-lg font-bold text-foreground">Freigabe nicht verfügbar</h1>
                        <p className="text-sm text-muted-foreground">{errorMsg}</p>
                        <Button className="w-full" onClick={onGoToLogin}>
                            Zur Fotissimo-Anmeldung
                        </Button>
                    </div>
                ) : (
                    <div className="w-full max-w-5xl rounded-xl border border-border bg-card shadow-xl overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_320px]">
                        <div className="bg-zinc-950 flex items-center justify-center p-4 min-h-[360px] md:min-h-[540px]">
                            <img
                                src={displaySrc}
                                alt={sharedItem.aiCaption || sharedItem.title}
                                className="max-h-[72vh] max-w-full object-contain rounded-sm shadow-lg"
                            />
                        </div>
                        <div className="p-5 flex flex-col justify-between space-y-5 border-t md:border-t-0 md:border-l border-border">
                            <div className="space-y-4">
                                <div className="space-y-1">
                                    <h1 className="text-lg font-bold text-foreground break-words">{sharedItem.title}</h1>
                                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                        <Calendar className="w-3.5 h-3.5" />
                                        {dayLabel(sharedItem.dateIso)}
                                        {sharedItem.uploadedBy ? ` · Geteilt von ${sharedItem.uploadedBy}` : ''}
                                    </p>
                                    {!hideGps && sharedItem.place && (
                                        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                            <MapPin className="w-3.5 h-3.5" />
                                            {sharedItem.place}
                                        </p>
                                    )}
                                </div>

                                {sharedItem.aiCaption && (
                                    <div className="rounded-md bg-muted/60 p-3 space-y-1">
                                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Bildbeschreibung</p>
                                        <p className="text-xs text-foreground leading-relaxed">{sharedItem.aiCaption}</p>
                                    </div>
                                )}

                                {Array.isArray(sharedItem.aiTags) && sharedItem.aiTags.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                        {sharedItem.aiTags.map(tag => (
                                            <Badge key={tag} variant="secondary" className="text-[11px]">{tag}</Badge>
                                        ))}
                                    </div>
                                )}

                                <div className="rounded-md border border-border p-3 text-xs text-muted-foreground space-y-1">
                                    <p className="font-semibold text-foreground flex items-center gap-1.5">
                                        <ShieldCheck className="w-4 h-4 text-primary" />
                                        DSGVO-geschützte Freigabe
                                    </p>
                                    <p>
                                        {hideGps
                                            ? 'GPS-Koordinaten und genaue Ortsdaten wurden zum Schutz der Privatsphäre ausgeblendet.'
                                            : 'Standortangabe vom Eigentümer explizit freigegeben.'}
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-2 pt-3 border-t border-border">
                                {allowDownload && displaySrc && (
                                    <Button className="w-full" onClick={() => downloadEntry({ ...sharedItem, src: displaySrc })}>
                                        <Download className="w-4 h-4 mr-2" />
                                        Bild herunterladen
                                    </Button>
                                )}
                                {displaySrc && (
                                    <Button variant="outline" className="w-full" onClick={() => window.open(displaySrc, '_blank', 'noopener,noreferrer')}>
                                        <ExternalLink className="w-4 h-4 mr-2" />
                                        Vollbild öffnen
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </main>

            <footer className="border-t border-border py-4 px-4 flex items-center justify-center gap-3 text-xs text-muted-foreground">
                <Logo className="h-6" alt="" />
                <span>Fotissimo · AI COMPL1ZEN UG</span>
            </footer>
        </div>
    );
}

function AuthenticatedApp({ authUser, onLogout, org, setOrg, dark, setDark, helpOpen, setHelpOpen, shareParams, onClearShareParams }) {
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
    const albumsHydratedRef = useRef(false);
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

    // Geräteübergreifender Alben- & Alben-Freigabe-Sync über fotissimo-postgres (To-Do 2)
    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const remote = await kb.get(ALBUMS_CONFIG_ID).catch(() => null);
                if (!alive) return;
                const md = remote?.metadata || {};
                if (Array.isArray(md.albums) && md.albums.length > 0) {
                    setAlbums(prev => mergeById(prev, md.albums));
                }
                if (md.shares && typeof md.shares === 'object') {
                    setShares(prev => ({ ...prev, ...md.shares }));
                }
            } catch {
                // noch keine Server-Alben-Konfiguration vorhanden
            } finally {
                if (alive) albumsHydratedRef.current = true;
            }
        })();
        return () => { alive = false; };
    }, [setAlbums, setShares]);

    const syncAlbumsToServer = useCallback(async (nextAlbums, nextShares) => {
        try {
            await kb.save({
                id: ALBUMS_CONFIG_ID,
                name: ALBUMS_CONFIG_ID,
                title: 'Fotissimo Alben-Konfiguration',
                mimeType: 'application/json',
                size: 0,
                thumb: '',
                metadata: {
                    source: SOURCE,
                    kind: 'albums_config',
                    albums: nextAlbums,
                    shares: nextShares,
                    updatedAt: new Date().toISOString(),
                },
            });
        } catch (e) {
            console.warn('[App] Alben-Sync fehlgeschlagen:', e?.message);
        }
    }, []);

    // Falls ein eingeloggter Nutzer einen ?share=<token> Link öffnet -> direkt in der Lightbox zeigen
    useEffect(() => {
        if (!shareParams?.token || lib.loading) return;
        let alive = true;
        (async () => {
            const found = await lib.resolveSharedPhoto(shareParams.token, shareParams.kbId);
            if (!alive) return;
            if (found) {
                setViewer({ ids: [found.id], index: 0 });
                toast.info(`Geteiltes Bild „${found.title}“ geöffnet`);
            }
            if (onClearShareParams) onClearShareParams();
        })();
        return () => { alive = false; };
    }, [shareParams, lib.loading, lib.resolveSharedPhoto, onClearShareParams]);

    const byId = useMemo(() => new Map(lib.photos.map(p => [p.id, p])), [lib.photos]);
    const index = useMemo(() => buildIndex(lib.photos), [lib.photos]);
    const albumId = page.startsWith('album/') ? page.slice(6) : null;
    const album = albums.find(a => a.id === albumId);
    const searching = !!query.trim();

    // Aktives shareItem immer mit den frischesten Daten aus byId synchron halten
    const activeShareItem = useMemo(() => {
        if (!shareItem) return null;
        return byId.get(shareItem.id) || shareItem;
    }, [shareItem, byId]);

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
    if (analyzing || !item) return;

    if (item.kind === 'video') {
        toast.info('Keine Videoanalyse verfügbar', {
            description:
                'Die Bildanalyse wird nicht als Analyse des gesamten Videos ausgeführt.',
        });
        return;
    }

    const image = item.s3Url || item.src || item.thumb;

    if (!image) {
        toast.warning('Kein analysierbares Bild verfügbar', {
            description: 'Die vorhandenen Angaben bleiben unverändert.',
        });
        return;
    }

    setAnalyzing(true);

    try {
        const result = await analyzeImage(image, {
            ...item,
            filename: item.filename || '',
            caption: item.aiCaption || '',
            tags: Array.isArray(item.aiTags) ? item.aiTags : [],
            text: item.aiText || '',
            exif: item.meta || {},

            // Keine automatische Ortsübernahme in Alt-Texte.
            location: '',
            hideGps: item.share?.hideGps !== false,
        });

        // Kein Ersatz vorhandener Daten durch einen Fallback.
        // Insbesondere kein neuer Erfolgszeitstempel.
        if (
            result.analysisSource !== 'vision' ||
            result.analysisStatus !== 'suggested'
        ) {
            toast.warning('Keine neue Bildanalyse verfügbar', {
                description:
                    'Titel, Kategorie, Beschreibung und Alt-Text wurden nicht verändert.',
            });
            return;
        }

        const hasText = value =>
            typeof value === 'string' && value.trim().length > 0;

        const patch = {
            analysisSource: 'vision',
            analysisStatus: 'suggested',
            analysisError: '',
            needsReview: true,
            reviewHint: result.reviewHint,
            aiAnalyzedAt: new Date().toISOString(),

            // Vorschläge separat speichern, nicht stillschweigend übernehmen.
            suggestedTitle: result.suggestedTitle || '',
            suggestedCategory: result.suggestedCategory || 'Sonstiges',
            suggestedCaption: result.suggestedCaption || '',
            suggestedAltText: result.suggestedAltText || '',
            suggestedTags: result.suggestedTags || [],
            suggestedText: result.suggestedText || '',
        };

        // Nur bisher leere Beschreibungsfelder ergänzen.
        // Auch diese Ergänzungen bleiben ausdrücklich ungeprüft.
        if (!hasText(item.aiCaption) && hasText(result.caption)) {
            patch.aiCaption = result.caption;
        }

        if (
            !hasText(item.altText) &&
            !result.isDecorative &&
            hasText(result.altText)
        ) {
            patch.altText = result.altText;
            patch.altTextSource = 'vision';
        }

        if (!hasText(item.aiText) && hasText(result.text)) {
            patch.aiText = result.text;
        }

        if (
            (!Array.isArray(item.aiTags) || item.aiTags.length === 0) &&
            result.tags.length > 0
        ) {
            patch.aiTags = result.tags;
        }

        // Titel, Kategorie und Dekorativ-Auswahl bleiben unverändert.
        updatePhoto(item.id, patch);

        toast.info('KI-Vorschläge erstellt – inhaltlich ungeprüft', {
            description:
                'Bestehende Angaben bleiben erhalten. Leere Beschreibungsfelder wurden gegebenenfalls ergänzt.',
        });
    } catch {
        toast.error('Bildanalyse konnte nicht abgeschlossen werden', {
            description:
                'Bitte Verbindung und Analyseanbindung prüfen. Es wird keine Ersatzbeschreibung erzeugt.',
        });
    } finally {
        setAnalyzing(false);
    }
}

            // Wenn der bisherige Titel nur eine Kameranummer wie "1000012194" ist, durch erkannten Produkttitel ersetzen
            if (r.suggestedTitle && /^(\d{5,}|(img|dsc|pxl|screenshot)[\s_-]*\d+)$/i.test(String(item.title || '').trim())) {
                patch.title = r.suggestedTitle;
            }
            updatePhoto(item.id, patch);
            toast.success(`KI-Analyse aktualisiert (${r.category})`);
        } catch (e) {
            toast.error('KI-Analyse fehlgeschlagen', { description: e?.message });
        } finally {
            setAnalyzing(false);
        }
    }

    const createAlbum = name => {
        const a = { id: `al-${Date.now().toString(36)}`, name, photoIds: [], createdAt: new Date().toISOString() };
        setAlbums(prev => {
            const next = [...prev, a];
            syncAlbumsToServer(next, shares);
            return next;
        });
        return a;
    };

    const addToAlbum = (id, ids) => {
        setAlbums(prev => {
            const next = prev.map(a => (a.id === id ? { ...a, photoIds: [...new Set([...a.photoIds, ...ids])] } : a));
            syncAlbumsToServer(next, shares);
            return next;
        });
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
                setAlbums(prev => {
                    const next = prev.map(a => ({ ...a, photoIds: a.photoIds.filter(pid => !idSet.has(pid)) }));
                    syncAlbumsToServer(next, shares);
                    return next;
                });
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
                                    setAlbums(prev => {
                                        const next = prev.map(a => (a.id === album.id ? { ...a, photoIds: a.photoIds.filter(id => !selected.has(id)) } : a));
                                        syncAlbumsToServer(next, shares);
                                        return next;
                                    });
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
                            onShare={v => {
                                setShares(prev => {
                                    const next = { ...prev, [albumId]: v ? 'all' : 'none' };
                                    syncAlbumsToServer(albums, next);
                                    return next;
                                });
                            }}
                            onDelete={() => setConfirm({
                                title: `Album „${album?.name}“ löschen?`,
                                description: 'Bist du sicher? Das Album wird gelöscht, die Fotos selbst bleiben in der Mediathek erhalten.',
                                label: 'Album löschen',
                                action: () => {
                                    setAlbums(prev => {
                                        const next = prev.filter(a => a.id !== albumId);
                                        syncAlbumsToServer(next, shares);
                                        return next;
                                    });
                                    location.hash = '#albums';
                                },
                            })}
                        >
                            {album && renderGrid(album.photoIds.map(id => byId.get(id)).filter(Boolean),
                                <p className="py-12 text-center text-sm text-muted-foreground">Dieses Album ist noch leer.</p>)}
                        </AlbumDetail>
                    ) : page === 'albums' ? (
                        <AlbumsView albums={albums} byId={byId} shares={shares} onCreate={createAlbum} />
                    ) : page === 'shared' ? (
                        <SharedView
                            me={lib.me || authUser}
                            photos={lib.photos}
                            albums={albums}
                            shares={shares}
                            renderGrid={renderGrid}
                            onShare={setShareItem}
                            onRevokeShare={async id => {
                                await lib.revokeShareConfig(id);
                                toast.success('Freigabe beendet');
                            }}
                        />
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
                            storageStats={lib.storageStats}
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
                    setAlbums(prev => {
                        const next = prev.map(x => (x.id === a.id ? { ...x, photoIds: [...pickerFor] } : x));
                        syncAlbumsToServer(next, shares);
                        return next;
                    });
                    toast.success(`Album „${name}“ angelegt`);
                    setPickerFor(null);
                    setSelected(new Set());
                }}
            />
            <QrShare
                item={activeShareItem}
                onOpenChange={o => { if (!o) setShareItem(null); }}
                onUpdateShare={lib.updateShareConfig}
                onRevokeShare={lib.revokeShareConfig}
            />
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
