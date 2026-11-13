/**
 * Production Entkopplungs-Adapter (Ersatz für @nuwacom/sdk)
 * - Auth & User: Verbunden mit https://api.fotissimo.compl1zen.de
 * - KB (Mediathek): S3-Presigned-Upload-ready via fotissimo-api + persistenter IndexedDB-Speicher
 * - Store (UI-Settings): Persistiert via localStorage
 */

const STORAGE_PREFIX = "fotissimo_store_v1:";

function resolveApiBaseUrl() {
  if (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL) {
    return String(import.meta.env.VITE_API_URL).replace(/\/+$/, "");
  }
  if (typeof window !== "undefined" && window.location) {
    const host = window.location.hostname;
    if (host === "fotissimo.compl1zen.de" || host.endsWith(".compl1zen.de")) {
      return "https://api.fotissimo.compl1zen.de";
    }
  }
  return "https://api.fotissimo.compl1zen.de";
}

export const API_BASE_URL = resolveApiBaseUrl();

let cachedUser = undefined;

export async function apiRequest(path, options = {}) {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const headers = new Headers(options.headers || {});

  if (options.body && typeof options.body === "object" && !(options.body instanceof FormData) && !(options.body instanceof Blob)) {
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
    body:
      options.body && typeof options.body === "object" && !(options.body instanceof FormData) && !(options.body instanceof Blob)
        ? JSON.stringify(options.body)
        : options.body,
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

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.includes("?")) {
    try {
      const url = new URL(trimmed.startsWith("http") ? trimmed : `https://fotissimo.compl1zen.de/${trimmed}`);
      const fromQuery =
        url.searchParams.get("token") ||
        url.searchParams.get("code") ||
        url.searchParams.get("login_token") ||
        url.searchParams.get("confirm_token");
      if (fromQuery) return fromQuery.trim();

      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1].trim();
      }
    } catch {
      // Fallback
    }
  }

  const tokenMatch = trimmed.match(/[?&](?:token|code)=([^&\s]+)/i);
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
      if (prop === "then" || typeof prop === "symbol") {
        return undefined;
      }
      return async () => {
        throw new Error(
          `[SDK-Stub] ${namespace}.${String(prop)}() ist noch nicht mit der Backend-API verbunden.`
        );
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
  return { ...u, name, authenticated: true };
}

export const auth = {
  async register(payload) {
    const email = normalizeEmailInput(payload);
    const name = payload && typeof payload === "object"
      ? String(payload.name || payload.displayName || "").trim()
      : "";
    return await apiRequest("/auth/register", { method: "POST", body: { email, name } });
  },

  async confirmAccount(rawInput) {
    const raw = typeof rawInput === "object" && rawInput !== null
      ? (rawInput.token || rawInput.code || "")
      : rawInput;
    const token = extractTokenOrCode(raw);
    if (!token) throw new Error("Bitte gib einen gültigen Bestätigungs-Token ein.");
    let res;
    try {
      res = await apiRequest(`/auth/confirm?token=${encodeURIComponent(token)}`, { method: "GET" });
    } catch (err) {
      if (err.status !== 404 && err.status !== 405) throw err;
      res = await apiRequest("/auth/confirm", { method: "POST", body: { token } });
    }
    cachedUser = normalizeUser(res && res.user) || undefined; // undefined = beim nächsten me() neu laden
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
    }
  },
};


  async confirmAccount(rawInput) {
    const rawToken =
      typeof rawInput === "object" && rawInput !== null
        ? rawInput.token || rawInput.code || ""
        : rawInput;
    const token = extractTokenOrCode(rawToken);
    const res = await apiRequest(`/auth/confirm?token=${encodeURIComponent(token)}`, {
      method: "GET",
    });
    if (res && res.user) {
      cachedUser = res.user;
    }
    return res;
  },

  async requestLogin(emailOrPayload) {
    const email = normalizeEmailInput(emailOrPayload);
    if (!email) {
      throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
    }
    return await apiRequest("/auth/login/request", {
      method: "POST",
      body: { email },
    });
  },

  async sendCode(emailOrPayload) {
    return await this.requestLogin(emailOrPayload);
  },

  async verifyLogin(payload, maybeCode) {
    const email =
      typeof payload === "string"
        ? payload.trim().toLowerCase()
        : normalizeEmailInput(payload);
    const rawCode =
      typeof payload === "string"
        ? maybeCode
        : (payload && (payload.codeOrToken || payload.code || payload.token || ""));

    const cleaned = extractTokenOrCode(rawCode);
    if (!cleaned) {
      throw new Error("Bitte gib einen gültigen Code oder Login-Token ein.");
    }

    const isSixDigitCode = /^\d{6}$/.test(cleaned);
    const body = isSixDigitCode
      ? { email, code: cleaned, token: cleaned }
      : { email, token: cleaned, code: cleaned };

    const res = await apiRequest("/auth/login/verify", {
      method: "POST",
      body,
    });
    cachedUser = (res && res.user) || null;
    return res;
  },

  async verifyCode(payload, maybeCode) {
    return await this.verifyLogin(payload, maybeCode);
  },

  async me(forceRefresh = false) {
    if (!forceRefresh && cachedUser !== undefined) {
      return cachedUser;
    }
    try {
      const data = await apiRequest("/auth/me", { method: "GET" });
      cachedUser = (data && (data.user || data)) || null;
      return cachedUser;
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        cachedUser = null;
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

// ============================================================================
// Mediathek (KB) Adapter: S3-Presigned-Upload-ready + IndexedDB-Persistenz
// ============================================================================
let saveCounter = 0;
const sessionKbItems = [];
const IDB_NAME = "fotissimo_kb_db_v1";
const IDB_STORE = "kb_items";
let idbLoaded = false;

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
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    items.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    sessionKbItems.splice(0, sessionKbItems.length, ...items);
    idbLoaded = true;
  } catch (err) {
    console.warn("[SDK-Stub] IndexedDB-Laden fehlgeschlagen:", err);
    idbLoaded = true;
  }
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
let remoteKbEnabled = true;
async function kbApi(path, options) {
  if (!remoteKbEnabled) throw new Error("kb-remote deaktiviert");
  try {
    return await apiRequest(path, options);
  } catch (err) {
    if (err.status === 404 || err.status === 401 || err.status === 403) remoteKbEnabled = false;
    throw err;
  }
}

export const kb = guardedProxy("kb", {
  search: async (_query = "", options = {}) => {
    await ensureKbLoaded();
    try {
      const params = new URLSearchParams();
      if (options.limit) params.set("limit", String(options.limit));
      if (options.cursor) params.set("cursor", String(options.cursor));
      const remote = await apiRequest(`/kb?${params.toString()}`, { method: "GET" });
      if (remote && Array.isArray(remote.data)) {
        for (const item of remote.data) {
          const idx = sessionKbItems.findIndex((x) => x.id === item.id);
          if (idx !== -1) sessionKbItems[idx] = item;
          else sessionKbItems.push(item);
        }
        return remote;
      }
    } catch {
      // Solange /kb in fotissimo-api oder S3 noch nicht aktiv ist: nahtloser Fallback auf IndexedDB
    }
    return {
      data: [...sessionKbItems],
      hasMore: false,
      nextCursor: null,
    };
  },

  get: async (id) => {
    await ensureKbLoaded();
    const localFound = sessionKbItems.find((entry) => entry.id === id);
    if (localFound) return localFound;

    try {
      const remoteItem = await apiRequest(`/kb/${encodeURIComponent(id)}`, { method: "GET" });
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
    const isObjectArg =
      typeof nameOrItem === "object" &&
      nameOrItem !== null &&
      content === undefined;

    const mime = isObjectArg
      ? nameOrItem.mime_type || nameOrItem.mimeType || "application/octet-stream"
      : options.mimeType || (content && content.type) || "application/octet-stream";

    const name = isObjectArg ? String(nameOrItem.name || `file-${saveCounter}`) : String(nameOrItem || `file-${saveCounter}`);
    const metadata = isObjectArg ? (nameOrItem.metadata || {}) : (options.metadata || {});
    const size = isObjectArg ? (nameOrItem.size || 0) : ((content && content.size) || 0);

    let s3Url = null;
    let remoteId = null;

    // S3 Presigned-Upload Pfad (aktiviert sich automatisch, sobald /kb in fotissimo-api mit S3 konfiguriert ist)
    try {
      if (content instanceof Blob || content instanceof File) {
        const presign = await apiRequest("/kb/presign", {
          method: "POST",
          body: { name, mimeType: mime, size },
        });
        if (presign && presign.uploadUrl) {
          await fetch(presign.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": mime },
            body: content,
          });
          s3Url = presign.publicUrl || presign.s3Url || null;
          remoteId = presign.id || null;
        }
      }
      const apiSaved = await apiRequest("/kb", {
        method: "POST",
        body: {
          id: remoteId || options.id,
          name,
          mime_type: mime,
          size,
          url: s3Url,
          metadata: s3Url ? { ...metadata, s3Url } : metadata,
        },
      });
      if (apiSaved && apiSaved.id) {
        remoteId = apiSaved.id;
        s3Url = apiSaved.url || s3Url;
      }
    } catch {
      // Solange S3 / /kb in fotissimo-api noch nicht eingerichtet ist: lokal in IndexedDB speichern
    }

    const savedRecord = {
      id: remoteId || options.id || `local-${Date.now().toString(36)}-${saveCounter}`,
      name,
      mime_type: mime,
      mimeType: mime,
      url: s3Url,
      metadata: s3Url ? { ...metadata, s3Url } : metadata,
      size,
      created_at: now,
      createdAt: now,
    };

    const existingIndex = sessionKbItems.findIndex(
      (entry) =>
        entry.id === savedRecord.id ||
        (entry.name === savedRecord.name && savedRecord.name.startsWith("fotissimo-hide-"))
    );
    if (existingIndex !== -1) {
      sessionKbItems[existingIndex] = savedRecord;
    } else {
      sessionKbItems.unshift(savedRecord);
    }

    await persistKbItemLocal(savedRecord);
    return savedRecord;
  },

  delete: async (id) => {
    await ensureKbLoaded();
    const index = sessionKbItems.findIndex((entry) => entry.id === id);
    if (index !== -1) sessionKbItems.splice(index, 1);
    await deleteKbItemLocal(id);
    try {
      await apiRequest(`/kb/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch {
      // ignore if backend route not yet active
    }
    return { ok: true, id };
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
