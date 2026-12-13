/**
 * Production Entkopplungs-Adapter (Ersatz für @nuwacom/sdk)
 * - Auth & User: Verbunden mit https://fotissimo-api.compl1zen.de
 * - KB (Mediathek): PostgreSQL-Sync via /kb + optionaler S3-Presigned-Upload + IndexedDB-Cache
 * - Store (UI-Settings): Persistiert via localStorage
 */

const STORAGE_PREFIX = "fotissimo_store_v1:";

function resolveApiBaseUrl() {
  if (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL) {
    return String(import.meta.env.VITE_API_URL).replace(/\/+$/, "");
  }
  return "https://fotissimo-api.compl1zen.de";
}

export const API_BASE_URL = resolveApiBaseUrl();

let cachedUser = undefined; // undefined = nicht geladen, null = Gast

export async function apiRequest(path, options = {}) {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(options.headers || {});
  const isJsonBody =
    options.body && typeof options.body === "object" &&
    !(options.body instanceof FormData) && !(options.body instanceof Blob);

  if (isJsonBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
    body: isJsonBody ? JSON.stringify(options.body) : options.body,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const errorMsg =
      (data && typeof data === "object" && (data.error || data.message)) ||
      `API-Fehler (${response.status})`;
    const err = new Error(errorMsg);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

function extractTokenOrCode(rawInput) {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.includes("?") || trimmed.includes("#")) {
    try {
      const url = new URL(trimmed.startsWith("http") ? trimmed : `https://fotissimo.compl1zen.de/${trimmed.replace(/^\/+/, "")}`);
      const hash = new URLSearchParams(url.hash.replace(/^#\/?/, ""));
      const keys = ["login", "confirm", "token", "code", "loginToken", "confirmToken", "login_token", "confirm_token"];
      for (const k of keys) {
        const v = hash.get(k) || url.searchParams.get(k);
        if (v) return v.trim();
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1].trim();
    } catch {
      // Fallback unten
    }
  }

  const tokenMatch = trimmed.match(/[?&#](?:token|code|login|confirm)=([^&\s]+)/i);
  if (tokenMatch && tokenMatch[1]) {
    try {
      return decodeURIComponent(tokenMatch[1]).trim();
    } catch {
      return tokenMatch[1].trim();
    }
  }

  return trimmed;
}

function guardedProxy(namespace, target) {
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) {
        const value = obj[prop];
        return typeof value === "function" ? value.bind(obj) : value;
      }
      if (prop === "then" || typeof prop === "symbol") return undefined;
      return async () => {
        throw new Error(`[SDK-Stub] ${namespace}.${String(prop)}() ist noch nicht mit der Backend-API verbunden.`);
      };
    },
  });
}

function readLocal(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    return raw !== null ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch (err) {
    console.warn("[SDK-Stub] localStorage write fehlgeschlagen:", err);
  }
}

function removeLocal(key) {
  try {
    window.localStorage.removeItem(STORAGE_PREFIX + key);
  } catch {
    // ignore
  }
}

export const ready = Promise.resolve(true);

export async function getSpaceId() {
  return "fotissimo-local-space";
}

function normalizeEmailInput(emailOrPayload) {
  if (!emailOrPayload) return "";
  if (typeof emailOrPayload === "string") return emailOrPayload.trim().toLowerCase();
  if (typeof emailOrPayload === "object" && typeof emailOrPayload.email === "string") {
    return emailOrPayload.email.trim().toLowerCase();
  }
  return "";
}

function normalizeUser(u) {
  if (!u || typeof u !== "object" || (!u.id && !u.email)) return null;
  const name = u.name || u.displayName || u.display_name || (u.email ? String(u.email).split("@")[0] : "Nutzer");
  return { ...u, name, display_name: u.display_name || name, authenticated: true };
}

// ============================================================================
// Mediathek (KB) Adapter: PostgreSQL (/kb) + S3-Optional (/kb/presign) + IndexedDB
// ============================================================================
let saveCounter = 0;
const sessionKbItems = [];
const IDB_NAME = "fotissimo_kb_db_v1";
const IDB_STORE = "kb_items";
let idbLoaded = false;
let initialLocalMigrationDone = false;

// Getrennte Flags: Ein 404 bei /kb/presign (Stufe 2 S3) darf NIEMALS /kb (Stufe 1 PostgreSQL) abschalten!
let remoteKbEnabled = true;
let s3PresignEnabled = true;

function resetKbMemoryCache() {
  sessionKbItems.splice(0, sessionKbItems.length);
  idbLoaded = false;
  remoteKbEnabled = true;
}

async function kbApi(path, options) {
  if (!remoteKbEnabled) throw new Error("kb-remote deaktiviert");
  try {
    return await apiRequest(path, options);
  } catch (err) {
    // Nur abschalten, wenn die Basisroute /kb selbst 404 liefert (nicht bei /kb/:id 404!)
    if (err.status === 404 && (path === "/kb" || path.startsWith("/kb?"))) {
      remoteKbEnabled = false;
    }
    throw err;
  }
}

async function publicKbApi(id, token) {
  const cleanId = String(id || "").replace(/^kb-/, "");
  const cleanToken = String(token || "").trim();

  if (!cleanId || !cleanToken) {
    throw new Error("Freigabe-Link ist unvollständig.");
  }

  const params = new URLSearchParams({ token: cleanToken });
  return await apiRequest(
    `/public/kb/${encodeURIComponent(cleanId)}?${params.toString()}`,
    { method: "GET" }
  );
}

// Normalisiert Server-Rows (aus kb.js) und lokale Einträge auf ein einheitliches Format für useLibrary.js
function normalizeKbRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const meta = raw.metadata && typeof raw.metadata === "object" ? { ...raw.metadata } : {};
  const thumb = raw.thumb || raw.thumb_data_url || meta.thumb || meta.dataUrl || null;
  if (thumb && !meta.thumb) meta.thumb = thumb;

  const s3Url = raw.url || raw.s3Url || meta.s3Url || null;
  if (s3Url && !meta.s3Url) meta.s3Url = s3Url;

  const name = String(raw.name || raw.title || meta.name || meta.title || "Unbenannt");
  const mime = raw.mime_type || raw.mimeType || meta.mimeType || "image/jpeg";
  const size = Number(raw.size ?? raw.size_bytes ?? meta.size ?? 0) || 0;
  const createdAt = raw.created_at || raw.createdAt || meta.createdAt || new Date().toISOString();

  return {
    id: String(raw.id),
    name,
    title: name,
    mime_type: mime,
    mimeType: mime,
    url: s3Url || thumb || null,
    thumb,
    metadata: meta,
    size,
    created_at: createdAt,
    createdAt,
  };
}

function openKbDb() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB nicht verfügbar"));
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function ensureKbLoaded() {
  if (idbLoaded) return;
  try {
    const db = await openKbDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    const normalized = items.map(normalizeKbRecord).filter(Boolean);
    normalized.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    sessionKbItems.splice(0, sessionKbItems.length, ...normalized);
  } catch (err) {
    console.warn("[SDK-Stub] IndexedDB-Laden fehlgeschlagen:", err);
  }
  idbLoaded = true;
}

async function persistKbItemLocal(item) {
  try {
    const db = await openKbDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("[SDK-Stub] IndexedDB-Speichern fehlgeschlagen:", err);
  }
}

async function deleteKbItemLocal(id) {
  try {
    const db = await openKbDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("[SDK-Stub] IndexedDB-Löschen fehlgeschlagen:", err);
  }
}

async function clearKbItemsLocal() {
  try {
    const db = await openKbDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("[SDK-Stub] IndexedDB-Leeren fehlgeschlagen:", err);
  }
}

export const auth = {
  async register(payload) {
    const email = normalizeEmailInput(payload);
    const name = payload && typeof payload === "object"
      ? String(payload.name || payload.displayName || payload.display_name || "").trim()
      : "";
    return await apiRequest("/auth/register", { method: "POST", body: { email, name, display_name: name } });
  },

  async confirmAccount(rawInput) {
    const raw = typeof rawInput === "object" && rawInput !== null
      ? (rawInput.token || rawInput.code || "")
      : rawInput;
    const token = extractTokenOrCode(raw);
    if (!token) throw new Error("Bitte gib einen gültigen Bestätigungs-Token ein.");
    let res;
    try {
      res = await apiRequest("/auth/confirm", { method: "POST", body: { token } });
    } catch (err) {
      if (err.status !== 404 && err.status !== 405) throw err;
      res = await apiRequest(`/auth/confirm?token=${encodeURIComponent(token)}`, { method: "GET" });
    }
    cachedUser = normalizeUser(res && res.user) || undefined;
    return res;
  },

  async requestLogin(emailOrPayload) {
    const email = normalizeEmailInput(emailOrPayload);
    if (!email) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
    return await apiRequest("/auth/login/request", { method: "POST", body: { email } });
  },

  async sendCode(emailOrPayload) {
    return await this.requestLogin(emailOrPayload);
  },

  async verifyLogin(payload, maybeCode) {
    const email = typeof payload === "string" ? payload.trim().toLowerCase() : normalizeEmailInput(payload);
    const rawCode = typeof payload === "string"
      ? maybeCode
      : (payload && (payload.tokenOrCode || payload.codeOrToken || payload.code || payload.token || ""));
    const cleaned = extractTokenOrCode(rawCode);
    if (!cleaned) throw new Error("Bitte gib einen gültigen Code oder Login-Token ein.");

    const res = await apiRequest("/auth/login/verify", {
      method: "POST",
      body: { email: email || undefined, code: cleaned, token: cleaned },
    });
    cachedUser = normalizeUser(res && res.user) || undefined;
    return res;
  },

  async verifyCode(payload, maybeCode) {
    return await this.verifyLogin(payload, maybeCode);
  },

  async me(forceRefresh = false) {
    if (!forceRefresh && cachedUser !== undefined) return cachedUser;
    try {
      const data = await apiRequest("/auth/me", { method: "GET" });
      const raw = data && typeof data === "object" ? ("user" in data ? data.user : data) : null;
      cachedUser = normalizeUser(raw);
      return cachedUser;
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        cachedUser = null;
        resetKbMemoryCache();
        return null;
      }
      throw err;
    }
  },

  async logout() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } finally {
      cachedUser = null;
      resetKbMemoryCache();
      // Wenn der Server-Sync aktiv war, lokalen Browser-Cache aus Datenschutzgründen mit leeren
      if (initialLocalMigrationDone) {
        await clearKbItemsLocal();
      }
    }
  },
};

export const user = guardedProxy("user", {
  me: async (force) => await auth.me(force),
  get: async () => await auth.me(),
  current: async () => await auth.me(),
  login: async (emailOrPayload) => await auth.requestLogin(emailOrPayload),
  requestLogin: async (emailOrPayload) => await auth.requestLogin(emailOrPayload),
  sendCode: async (emailOrPayload) => await auth.requestLogin(emailOrPayload),
  logout: async () => await auth.logout(),
  register: async (payload) => await auth.register(payload),
  verify: async (payload, maybeCode) => await auth.verifyLogin(payload, maybeCode),
  verifyLogin: async (payload, maybeCode) => await auth.verifyLogin(payload, maybeCode),
  verifyCode: async (payload, maybeCode) => await auth.verifyLogin(payload, maybeCode),
  confirm: async (token) => await auth.confirmAccount(token),
  confirmAccount: async (token) => await auth.confirmAccount(token),
});

export const store = guardedProxy("store", {
  get: (key, fallback = null) => readLocal(key, fallback),
  set: (key, value) => {
    writeLocal(key, value);
    return value;
  },
  delete: (key) => {
    removeLocal(key);
    return true;
  },
  remove: (key) => {
    removeLocal(key);
    return true;
  },
  list: () => {
    const result = {};
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          const shortKey = k.slice(STORAGE_PREFIX.length);
          result[shortKey] = readLocal(shortKey, null);
        }
      }
    } catch {
      // ignore
    }
    return result;
  },
});

async function deleteKbEntry(rawId) {
  await ensureKbLoaded();
  const cleanId = String(rawId || "").replace(/^kb-/, "");
  if (!cleanId) return { ok: false };

  for (let i = sessionKbItems.length - 1; i >= 0; i--) {
    if (sessionKbItems[i].id === cleanId || sessionKbItems[i].id === rawId) {
      sessionKbItems.splice(i, 1);
    }
  }

  await deleteKbItemLocal(cleanId);
  if (rawId !== cleanId) {
    await deleteKbItemLocal(rawId);
  }

  try {
    await kbApi(`/kb/${encodeURIComponent(cleanId)}`, { method: "DELETE" });
  } catch (err) {
    if (err.status !== 404) {
      console.warn("[SDK-Stub] Server-Delete fehlgeschlagen:", err);
    }
  }
  return { ok: true, id: cleanId };
}

export const kb = guardedProxy("kb", {

getPublic: async (id, token) => {
  const res = await publicKbApi(id, token);
  const item = res?.item || res;

  if (!res?.ok || !item?.id) {
    throw new Error(res?.error || "Freigabe nicht verfügbar");
  }

  return normalizeKbRecord(item);
},
  
  search: async (_query = "", options = {}) => {
    await ensureKbLoaded();
    try {
      const params = new URLSearchParams();
      if (options.limit) params.set("limit", String(options.limit));
      if (options.cursor) params.set("cursor", String(options.cursor));
      const qs = params.toString();
      const remote = await kbApi(qs ? `/kb?${qs}` : "/kb", { method: "GET" });

      // Akzeptiert sowohl { items: [...] } (aus kb.js) als auch { data: [...] }
      const rawList = Array.isArray(remote?.items)
        ? remote.items
        : Array.isArray(remote?.data)
          ? remote.data
          : Array.isArray(remote)
            ? remote
            : null;

      if (rawList) {
        const remoteNormalized = rawList.map(normalizeKbRecord).filter(Boolean);
        const remoteIds = new Set(remoteNormalized.map((x) => x.id));

        // Einmalige Auto-Migration: Fotos, die zuvor nur lokal in IndexedDB lagen, nach PostgreSQL hochschieben
        if (!initialLocalMigrationDone) {
          initialLocalMigrationDone = true;
          const unsyncedLocals = sessionKbItems.filter((localItem) => !remoteIds.has(localItem.id));
          for (const localItem of unsyncedLocals) {
            try {
              const migrated = await kbApi("/kb", {
                method: "POST",
                body: {
                  id: localItem.id,
                  title: localItem.name || localItem.title || "Foto",
                  name: localItem.name || localItem.title || "Foto",
                  mimeType: localItem.mimeType || localItem.mime_type || "image/jpeg",
                  size: localItem.size || 0,
                  thumb: localItem.thumb || localItem.metadata?.thumb || null,
                  metadata: { ...(localItem.metadata || {}), name: localItem.name },
                  createdAt: localItem.created_at || localItem.createdAt,
                },
              });
              const savedNorm = normalizeKbRecord(migrated?.item || migrated);
              if (savedNorm) {
                remoteNormalized.unshift(savedNorm);
                remoteIds.add(savedNorm.id);
              }
            } catch (migErr) {
              console.warn("[SDK-Stub] Auto-Migration eines lokalen Fotos fehlgeschlagen:", migErr);
            }
          }
        }

        // Server-Stand ist ab jetzt Single Source of Truth (damit Löschungen auf Gerät A auch auf Gerät B greifen)
        remoteNormalized.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
        sessionKbItems.splice(0, sessionKbItems.length, ...remoteNormalized);

        await clearKbItemsLocal();
        for (const item of remoteNormalized) {
          await persistKbItemLocal(item);
        }

        return { data: [...sessionKbItems], items: [...sessionKbItems], hasMore: false, nextCursor: null };
      }
    } catch {
      // Fallback auf IndexedDB, falls offline
    }
    return { data: [...sessionKbItems], items: [...sessionKbItems], hasMore: false, nextCursor: null };
  },

  get: async (id) => {
    await ensureKbLoaded();
    const cleanId = String(id || "").replace(/^kb-/, "");
    const localFound = sessionKbItems.find((entry) => entry.id === cleanId || entry.id === id);
    if (localFound) return localFound;
    try {
      const res = await kbApi(`/kb/${encodeURIComponent(cleanId)}`, { method: "GET" });
      const remoteItem = normalizeKbRecord(res?.item || res);
      if (remoteItem && remoteItem.id) {
        sessionKbItems.push(remoteItem);
        await persistKbItemLocal(remoteItem);
        return remoteItem;
      }
    } catch {
      // ignore
    }
    throw new Error(`Eintrag "${id}" nicht im Speicher gefunden.`);
  },

  save: async (nameOrItem, content, options = {}) => {
    await ensureKbLoaded();
    saveCounter += 1;
    const now = new Date().toISOString();
    const isObjectArg = typeof nameOrItem === "object" && nameOrItem !== null && content === undefined;

    const mime = isObjectArg
      ? nameOrItem.mime_type || nameOrItem.mimeType || "application/octet-stream"
      : options.mimeType || (content && content.type) || "application/octet-stream";
    const name = isObjectArg ? String(nameOrItem.name || nameOrItem.title || `file-${saveCounter}`) : String(nameOrItem || `file-${saveCounter}`);
    const metadata = isObjectArg ? (nameOrItem.metadata || {}) : (options.metadata || {});
    const size = isObjectArg ? (nameOrItem.size || 0) : ((content && content.size) || 0);
    const candidateId = (isObjectArg && nameOrItem.id) || options.id || `kb_${Date.now().toString(36)}_${saveCounter}`;

    let s3Url = null;
    let remoteId = candidateId;

    // 1. Optionaler S3-Presigned-Upload (Stufe 2): Darf bei 404 niemals Stufe 1 (POST /kb) abbrechen!
    if (content instanceof Blob && s3PresignEnabled) {
      try {
        const presign = await apiRequest("/kb/presign", {
          method: "POST",
          body: { name, mimeType: mime, size },
        });
        if (presign && presign.uploadUrl) {
          await fetch(presign.uploadUrl, { method: "PUT", headers: { "Content-Type": mime }, body: content });
          s3Url = presign.publicUrl || presign.s3Url || null;
          if (presign.id) remoteId = presign.id;
        }
      } catch (presignErr) {
        if (presignErr.status === 404) {
          s3PresignEnabled = false; // S3 noch nicht aktiv -> direkt weiter zu PostgreSQL POST /kb
        }
      }
    }

    const enrichedMeta = {
      ...metadata,
      name,
      ...(s3Url ? { s3Url } : {}),
    };
    const thumbDataUrl = enrichedMeta.thumb || enrichedMeta.dataUrl || null;

    let savedRecord = normalizeKbRecord({
      id: remoteId,
      name,
      title: name,
      mime_type: mime,
      mimeType: mime,
      url: s3Url || thumbDataUrl,
      thumb: thumbDataUrl,
      metadata: enrichedMeta,
      size,
      created_at: now,
      createdAt: now,
    });

    // 2. Persistentes Speichern in PostgreSQL via POST /kb (Stufe 1)
    try {
      const apiSaved = await kbApi("/kb", {
        method: "POST",
        body: {
          id: remoteId,
          title: name,
          name,
          mimeType: mime,
          mime_type: mime,
          size,
          thumb: thumbDataUrl,
          storageKey: s3Url,
          metadata: enrichedMeta,
          createdAt: now,
        },
      });
      const serverItem = apiSaved?.item || apiSaved;
      if (serverItem && serverItem.id) {
        savedRecord = normalizeKbRecord(serverItem);
      }
    } catch (postErr) {
      console.warn("[SDK-Stub] POST /kb fehlgeschlagen, nutze lokalen IndexedDB-Fallback:", postErr);
    }

    const existingIndex = sessionKbItems.findIndex((entry) => entry.id === savedRecord.id);
    if (existingIndex !== -1) sessionKbItems[existingIndex] = savedRecord;
    else sessionKbItems.unshift(savedRecord);

    await persistKbItemLocal(savedRecord);
    return savedRecord;
  },

  delete: async (id) => await deleteKbEntry(id),
  remove: async (id) => await deleteKbEntry(id),
  del: async (id) => await deleteKbEntry(id),

  clear: async () => {
    sessionKbItems.splice(0, sessionKbItems.length);
    await clearKbItemsLocal();
    try {
      await kbApi("/kb", { method: "DELETE" });
    } catch {
      // ignore
    }
    return { ok: true };
  },
});

export const ai = guardedProxy("ai", {});
export const email = guardedProxy("email", {});

export default {
  API_BASE_URL,
  apiRequest,
  ready,
  getSpaceId,
  auth,
  user,
  store,
  kb,
  ai,
  email,
};
