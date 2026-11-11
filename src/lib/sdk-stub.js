// Platzhalter fuer die Plattform-API der Ursprungsplattform.
// store.get / store.set nutzen localStorage fuer lokale UI-Einstellungen (z. B. darkMode, Banner).
// kb.save / kb.get / kb.search halten Eintraege im Testmodus nur fluechtig im Arbeitsspeicher (RAM der aktuellen Tab-Sitzung),
// bis fotissimo-api + S3 angebunden sind.

const STORAGE_PREFIX = "fotissimo:";
const warned = new Set();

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

function placeholder(name, value) {
  return () => {
    warnOnce(`[Fotissimo] "${name}" liefert im Stub eine feste Platzhalter-Antwort (kein Backend).`);
    return Promise.resolve(value);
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
    warnOnce('[Fotissimo] "kb.search" liest im Stub nur aus dem fluechtigen Sitzungs-Speicher (kein Backend).');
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
    warnOnce('[Fotissimo] "kb.save" speichert im Stub nur fluechtig im Browser-RAM (Testmodus, kein Server).');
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
  me: placeholder("user.me", {
    id: null,
    name: "Gastmodus (lokal)",
    email: "",
    role: "guest",
  }),
});

export const ai = guardedProxy("ai");

export const ready = Object.assign(() => Promise.resolve(), {
  then: (res, rej) => Promise.resolve().then(res, rej),
});

export const getSpaceId = () => Promise.resolve(null);
