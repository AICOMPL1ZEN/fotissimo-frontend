// Platzhalter fuer die Plattform-API der Ursprungsplattform.
// store.get liefert synchron den Default (wie persist.js es erwartet).
// store.set und alle anderen Methoden schlagen ehrlich fehl: es wird NICHTS gespeichert.
const warned = new Set();

function notConnected(name) {
  return () => {
    if (!warned.has(name)) {
      warned.add(name);
      console.warn(`[Fotissimo] Plattform-API "${name}" ist nicht angebunden (Stub).`);
    }
    return Promise.reject(new Error(`Plattform-API "${name}" ist nicht angebunden.`));
  };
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

export const kb = new Proxy(
  {},
  {
    get: (_, prop) =>
      typeof prop === "string" && prop !== "then" ? notConnected(`kb.${prop}`) : undefined,
  }
);

// Als Funktion und als Promise nutzbar: ready() und ready.then(...)
export const ready = Object.assign(() => Promise.resolve(), {
  then: (res, rej) => Promise.resolve().then(res, rej),
});
// Platzhalter: Space-ID der Ursprungsplattform, lokal fest.
export const getSpaceId = () => Promise.resolve("local");

// Platzhalter: KI-Analyse nicht angebunden (analyze.js ruft ai.vision auf).
export const ai = new Proxy(
  {},
  {
    get: (_, prop) =>
      typeof prop === "string" && prop !== "then" ? notConnected(`ai.${prop}`) : undefined,
  }
);
// Platzhalter: Nutzeridentität der Ursprungsplattform. Keine echte Anmeldung.
export const user = new Proxy(
  {},
  {
    get: (_, prop) =>
      typeof prop === "string" && prop !== "then" ? notConnected(`user.${prop}`) : undefined,
  }
);
