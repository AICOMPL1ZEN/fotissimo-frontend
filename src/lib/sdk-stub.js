// Platzhalter fuer die Plattform-API der Ursprungsplattform.
// Macht den Build lauffaehig, speichert aber NICHTS.
// Wird durch einen Adapter auf fotissimo-api ersetzt.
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

function stub(prefix) {
  return new Proxy(
    {},
    {
      get: (_, prop) =>
        typeof prop === "string" && prop !== "then"
          ? notConnected(`${prefix}.${prop}`)
          : undefined,
    }
  );
}

export const store = stub("store");
export const kb = stub("kb");

// Als Funktion und als Promise nutzbar: ready() und await ready
export const ready = Object.assign(() => Promise.resolve(), {
  then: (res, rej) => Promise.resolve().then(res, rej),
});
