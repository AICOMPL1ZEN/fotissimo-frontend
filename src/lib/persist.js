import { useState, useEffect, useRef } from 'react';
import { store, ready } from '@nuwacom/sdk';

let errorListener = null;

export function onStoreError(fn) {
    errorListener = fn;
    return () => { if (errorListener === fn) errorListener = null; };
}

export async function safeSet(key, value) {
    try {
        await store.set(key, value);
        return true;
    } catch (e) {
        errorListener?.(`„${key}“ konnte in diesem Browser nicht gespeichert werden: ${e?.message || e}`);
        return false;
    }
}

const keepStored = (stored, current) => (stored === undefined ? current : stored);

// Reads only after `ready`, merges stored + in-memory state and never writes on mount.
export function usePersisted(key, initial, merge = keepStored) {
    const [value, setValue] = useState(() => merge(store.get(key, undefined), initial));
    const [loaded, setLoaded] = useState(false);
    const skipFirst = useRef(true);

    useEffect(() => {
        let alive = true;
        ready.then(() => {
            if (!alive) return;
            const stored = store.get(key, undefined);
            setValue(cur => merge(stored, cur));
            setLoaded(true);
        });
        return () => { alive = false; };
    }, [key]);

    useEffect(() => {
        if (!loaded) return;
        if (skipFirst.current) { skipFirst.current = false; return; }
        safeSet(key, value);
    }, [loaded, value, key]);

    return [value, setValue, loaded];
}
