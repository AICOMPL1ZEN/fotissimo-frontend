// Hybride Plattform-SDK-Bruecke fuer Fotissimo (Produktion + Fallback).
// - user.* spricht live mit fotissimo-api (https://api.fotissimo.compl1zen.de) inkl. HttpOnly-Session-Cookie.
// - store.get / store.set nutzen localStorage fuer lokale UI-Einstellungen.
// - kb.save / kb.get / kb.search halten Eintraege vorerst im RAM-Fallback, bis die Mediathek-Endpunkte aktiv sind.

const STORAGE_PREFIX = "fotissimo:";
const PENDING_EMAIL_KEY = "fotissimo:pending_login_email";
const warned = new Set();

const DEFAULT_API_BASE =
  (typeof import.meta !== "undefined" &&
    import.meta.env &&
    import.meta.env.VITE_API_BASE_URL) ||
  "https://api.fotissimo.compl1zen.de";

export const API_BASE_URL = String(DEFAULT_API_BASE).replace(/\/+$/, "");

const GUEST_USER = {
  id: null,
  name: "Gastmodus (nicht angemeldet)",
  email: "",
  role: "guest",
  authenticated: false,
};

function warnOnce(message) {
  if (!warned.has(message)) {
    warned.add(message);
    console.warn(message);
  }
}

function notConnected(name) {
  return () => {
    warnOnce(`[Fotissimo] Plattform-API "${name}" ist nicht angebunden (Stub).`);
    return Promise.reject(new Error(`Plattform-API "${name}" ist nicht angebunden.`));
  };
}

function guardedProxy(prefix, overrides = {}) {
  return new Proxy(overrides, {
    get: (target, prop) => {
      if (typeof prop !== "string" || prop === "then" || prop === "toJSON") {
        return undefined;
      }
      if (prop in target) {
        return target[prop];
      }
      return notConnected(`${prefix}.${prop}`);
    },
  });
}

// Hilfsfunktion: Extrahiert reinen Token oder 6-stelligen Code auch aus kompletten URLs
function extractTokenOrCode(rawInput) {
  const str = String(rawInput || "").trim();
  if (!str) return "";
  // Falls eine komplette URL oder ein Hash (#login=... / #confirm=... / #token=...) eingefügt wurde:
  const hashMatch = str.match(/#(?:login|confirm|token)=([^&\s]+)/i);
  if (hashMatch && hashMatch[1]) return decodeURIComponent(hashMatch[1].trim());
  const queryMatch = str.match(/[?&](?:token|code|login|confirm)=([^&\s#]+)/i);
  if (queryMatch && queryMatch[1]) return decodeURIComponent(queryMatch[1].trim());
  return str.replace(/^.*#(?:confirm|login|token)=/i, "").trim();
}

async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  const init = {
    method,
    headers,
    credentials: "include",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, init);
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const err = new Error(
      (payload && (payload.error || payload.message)) ||
        `API-Fehler ${response.status} bei ${path}`
    );
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

let hashAuthPromise = null;

async function processAuthHashIfPresent() {
  if (typeof window === "undefined" || !window.location || !window.location.hash) {
    return null;
  }

  const rawHash = window.location.hash.replace(/^#/, "");
  if (!rawHash) return null;

  const params = new URLSearchParams(rawHash);
  const confirmToken = params.get("confirm");
  const loginToken = params.get("login") || params.get("token");

  if (!confirmToken && !loginToken) return null;

  if (!hashAuthPromise) {
    hashAuthPromise = (async () => {
      try {
        if (confirmToken) {
          await apiRequest("/auth/confirm", {
            method: "POST",
            body: { token: confirmToken },
          });
        } else if (loginToken) {
          await apiRequest("/auth/login/verify", {
            method: "POST",
            body: { token: loginToken, code: loginToken },
          });
        }
      } catch (err) {
        console.warn("[Fotissimo] Automatische Hash-Bestätigung fehlgeschlagen:", err);
      } finally {
        try {
          window.history.replaceState(
            null,
            document.title,
            window.location.pathname + window.location.search
          );
        } catch {
          // ignore history errors
        }
        hashAuthPromise = null;
      }
    })();
  }

  return hashAuthPromise;
}

function hasLocalStorage() {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

const storeBase = {
  get: (key, fallback = null) => {
    if (!hasLocalStorage()) return fallback;
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      return raw !== null ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set: (key, value) => {
    if (!hasLocalStorage()) return Promise.resolve(false);
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      return Promise.resolve(true);
    } catch (err) {
      return Promise.reject(err);
    }
  },
  remove: (key) => {
    if (!hasLocalStorage()) return Promise.resolve(false);
    try {
      window.localStorage.removeItem(STORAGE_PREFIX + key);
      return Promise.resolve(true);
    } catch (err) {
      return Promise.reject(err);
    }
  },
};

export const store = guardedProxy("store", storeBase);

let saveCounter = 0;
const sessionKbItems = [];

export const kb = guardedProxy("kb", {
  search: () => {
    warnOnce('[Fotissimo] "kb.search" liest im Stub noch aus dem fluechtigen Sitzungs-Speicher (Mediathek-API folgt).');
    return Promise.resolve({
      data: [...sessionKbItems],
      hasMore: false,
      nextCursor: null,
    });
  },
  get: (id) => {
    const found = sessionKbItems.find((entry) => entry.id === id);
    if (!found) {
      return Promise.reject(new Error(`Eintrag "${id}" nicht im Sitzungs-Speicher gefunden.`));
    }
    return Promise.resolve(found);
  },
  save: (nameOrItem, content, options = {}) => {
    warnOnce('[Fotissimo] "kb.save" speichert im Stub noch fluechtig im Browser-RAM.');
    saveCounter += 1;
    const now = new Date().toISOString();
    const isObjectArg =
      typeof nameOrItem === "object" &&
      nameOrItem !== null &&
      content === undefined;

    const mime = isObjectArg
      ? nameOrItem.mime_type || nameOrItem.mimeType || "application/octet-stream"
      : options.mimeType || (content && content.type) || "application/octet-stream";

    const savedRecord = isObjectArg
      ? {
          ...nameOrItem,
          id: nameOrItem.id || `local-${Date.now().toString(36)}-${saveCounter}`,
          mime_type: mime,
          mimeType: mime,
          created_at: nameOrItem.created_at || now,
          createdAt: nameOrItem.createdAt || now,
        }
      : {
          id: options.id || `local-${Date.now().toString(36)}-${saveCounter}`,
          name: String(nameOrItem || `file-${saveCounter}`),
          mime_type: mime,
          mimeType: mime,
          metadata: options.metadata || {},
          size: (content && content.size) || 0,
          created_at: now,
          createdAt: now,
        };

    const existingIndex = sessionKbItems.findIndex(
      (entry) => entry.name === savedRecord.name && savedRecord.name.startsWith("fotissimo-hide-")
    );
    if (existingIndex !== -1) {
      sessionKbItems[existingIndex] = savedRecord;
    } else {
      sessionKbItems.unshift(savedRecord);
    }

    return Promise.resolve(savedRecord);
  },
  delete: (id) => {
    warnOnce('[Fotissimo] "kb.delete" loescht im Stub nur aus dem fluechtigen Sitzungs-Speicher.');
    const index = sessionKbItems.findIndex((entry) => entry.id === id);
    if (index !== -1) sessionKbItems.splice(index, 1);
    return Promise.resolve({ ok: true, id });
  },
});

export const user = guardedProxy("user", {
  me: async () => {
    try {
      await processAuthHashIfPresent();
      const data = await apiRequest("/auth/me", { method: "GET" });
      const u = (data && data.user) || data;
      if (u && (u.id || u.email)) {
        return {
          id: u.id,
          name: u.displayName || u.display_name || u.name || u.email.split("@")[0],
          email: u.email,
          role: u.role || "user",
          authenticated: true,
        };
      }
      return { ...GUEST_USER };
    } catch (err) {
      if (err && err.status === 401) {
        return { ...GUEST_USER };
      }
      console.warn("[Fotissimo] /auth/me nicht erreichbar, nutze Gastmodus:", err);
      return { ...GUEST_USER };
    }
  },
  register: ({ email, displayName }) =>
    apiRequest("/auth/register", {
      method: "POST",
      body: { email, displayName },
    }),
  confirm: ({ token }) =>
    apiRequest("/auth/confirm", {
      method: "POST",
      body: { token: extractTokenOrCode(token) },
    }),
  requestLogin: (arg) => {
    const rawEmail = typeof arg === "object" && arg !== null ? arg.email : arg;
    const cleanEmail = String(rawEmail || "").trim().toLowerCase();
    try {
      if (cleanEmail && typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.setItem(PENDING_EMAIL_KEY, cleanEmail);
      }
    } catch {
      // ignore storage errors
    }
    return apiRequest("/auth/login/request", {
      method: "POST",
      body: { email: cleanEmail },
    });
  },
  verifyLogin: async (arg, emailArg) => {
    const rawToken =
      typeof arg === "object" && arg !== null
        ? arg.tokenOrCode || arg.token || arg.code
        : arg;
    const rawEmail =
      typeof arg === "object" && arg !== null ? arg.email : emailArg;

    const cleanToken = extractTokenOrCode(rawToken);
    let cleanEmail = String(rawEmail || "").trim().toLowerCase();

    if (!cleanEmail) {
      try {
        if (typeof window !== "undefined" && window.sessionStorage) {
          cleanEmail = window.sessionStorage.getItem(PENDING_EMAIL_KEY) || "";
        }
      } catch {
        // ignore storage errors
      }
    }

    const isSixDigitCode = /^\d{6}$/.test(cleanToken);

    try {
      return await apiRequest("/auth/login/verify", {
        method: "POST",
        body: {
          token: cleanToken,
          code: cleanToken,
          ...(cleanEmail ? { email: cleanEmail } : {}),
        },
      });
    } catch (firstErr) {
      // Bei 6-stelligem Zahlencode niemals auf /auth/confirm ausweichen
      if (isSixDigitCode || cleanToken.length <= 10) {
        throw firstErr;
      }
      try {
        return await apiRequest("/auth/confirm", {
          method: "POST",
          body: { token: cleanToken },
        });
      } catch {
        throw firstErr;
      }
    }
  },
  logout: () =>
    apiRequest("/auth/logout", {
      method: "POST",
    }),
});

export const ai = guardedProxy("ai");

export const ready = Object.assign(() => Promise.resolve(), {
  then: (res, rej) => Promise.resolve().then(res, rej),
});

export const getSpaceId = () => Promise.resolve(null);
