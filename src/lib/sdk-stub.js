// Platzhalter fuer die Plattform-API der Ursprungsplattform.
// store.get liefert synchron den Default (wie persist.js es erwartet).
// store.set und alle nicht ausdruecklich definierten Methoden schlagen ehrlich fehl:
// es wird NICHTS gespeichert.
// Ausnahme (Zwischenstufe): user.me() liefert eine Gast-Identitaet ohne Rechte und
// kb.search() liefert eine leere Liste, damit die Oberflaeche ohne Backend pruefbar ist.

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

// Bewusst vorgegebene Antwort, keine echte Funktion.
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
  get: (_key, fallback) => fallback,
  set: notConnected("store.set"),
};

export const store = new Proxy(storeBase, {
  get: (target, prop) => {
    if (prop in target) return target[prop];
    return typeof prop === "string" && prop !== "then" ? notConnected(`store.${prop}`) : undefined;
  },
});

export const kb = guardedProxy("kb", {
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

// Als Funktion und als Promise nutzbar: ready() und ready.then(...)
export const ready = Object.assign(() => Promise.resolve(), {
  then: (res, rej) => Promise.resolve().then(res, rej),
});

// Platzhalter: Space-ID der Ursprungsplattform, lokal fest.
export const getSpaceId = () => Promise.resolve("local");
