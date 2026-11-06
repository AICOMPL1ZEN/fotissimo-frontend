// Platzhalter fuer die Plattform-API der Ursprungsplattform.
// store.get / store.set nutzen localStorage fuer lokale UI-Einstellungen (z. B. darkMode, Banner).
// kb.save haelt Eintraege im Testmodus nur flüchtig im Arbeitsspeicher (RAM der aktuellen Tab-Sitzung),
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
      // Verhindert Endlosschleifen bei await / Promise-Auflösung und React-Symbol-Prüfungen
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

// TESTMODUS: Flüchtiger In-Memory-Speicher fuer den Upload-Dialog (ueberlebt keinen Seiten-Reload,
// verhindert aber QuotaExceededError im localStorage bei grossen Dateien).
let saveCounter = 0;
const sessionKbItems = [];

export const kb = guardedProxy("kb", {
  search: () => {
    warnOnce('[Fotissimo] "kb.search" liest im Stub nur aus dem flüchtigen Sitzungs-Speicher (kein Backend).');
    return Promise.resolve({
      data: [...sessionKbItems],
      hasMore: false,
      nextCursor: null,
    });
  },
  save: (item = {}) => {
    warnOnce('[Fotissimo] "kb.save" speichert im Stub nur flüchtig im Browser-RAM (Testmodus, kein Server).');
    saveCounter += 1;
    const savedRecord = {
      ...item,
      id: item.id || `local-${Date.now().toString(36)}-${saveCounter}`,
      createdAt: new Date().toISOString(),
    };
    sessionKbItems.unshift(savedRecord);
    return Promise.resolve(savedRecord);
  },
  delete: (id) => {
    warnOnce('[Fotissimo] "kb.delete" loescht im Stub nur aus dem flüchtigen Sitzungs-Speicher.');
    const index = sessionKbItems.findIndex((entry) => entry.id === id);
    if (index !== -1) sessionKbItems.splice(index, 1);
    return Promise.resolve({ ok: true, id });
  },
});

export const user = guardedProxy("user", {
  me: placeholder("user.me", {
    id: null,
    name: "Nicht angemeldet",
    email: "",
    role: "guest",
  }),
});

export const ai = guardedProxy("ai");

export const ready = Object.assign(() => Promise.resolve(), {
  then: (res, rej) => Promise.resolve().then(res, rej),
});

export const getSpaceId = () => Promise.resolve("local");
