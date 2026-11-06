// Platzhalter fuer die Plattform-API der Ursprungsplattform.
// store.get / store.set nutzen localStorage fuer lokale UI-Einstellungen (z. B. darkMode, Banner).
// kb.save und alle Schreib-Endpunkte fuer Medien schlagen weiterhin ehrlich fehl,
// bis fotissimo-api angebunden ist.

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
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop in target) return target[prop];
      return notConnected(`${prefix}.${prop}`);
    },
  });
}

const storeBase = {
  get: (key, fallback) => {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      return raw !== null ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set: (key, value) => {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      return Promise.resolve(true);
    } catch (err) {
      return Promise.reject(err);
    }
  },
};

export const store = new Proxy(storeBase, {
  get: (target, prop) => {
    if (prop in target) return target[prop];
    return typeof prop === "string" && prop !== "then" ? notConnected(`store.${prop}`) : undefined;
  },
});

// TESTMODUS: kb.save speichert NICHTS. Es gibt nur eine lokale ID zurueck,
// damit der Upload-Dialog durchlaeuft. Entfernen, sobald fotissimo-api + S3 stehen.
let saveCounter = 0;

export const kb = guardedProxy("kb", {
  search: placeholder("kb.search", { data: [], hasMore: false, nextCursor: null }),
  save: () => {
    warnOnce('[Fotissimo] "kb.save" speichert im Stub nichts (Testmodus, kein Server).');
    saveCounter += 1;
    return Promise.resolve({ id: `local-${Date.now().toString(36)}-${saveCounter}` });
  },
});

  search: placeholder("kb.search", { data: [], hasMore: false, nextCursor: null }),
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
