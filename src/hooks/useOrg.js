import { useEffect } from 'react';
import { usePersisted } from '@/lib/persist.js';
import { DEFAULT_ORG, ACCENTS } from '@/data/sample.js';

const mergeObj = (stored, cur) => {
    if (!stored || typeof stored !== 'object') return cur;
    const merged = { ...cur, ...stored };
    if (!merged.name || merged.name === 'Mein Team') {
        merged.name = cur.name;
    }
    return merged;
};

const mergeBool = (stored, cur) => (typeof stored === 'boolean' ? stored : cur);

export default function useOrg() {
    const [org, setOrg] = usePersisted('org', DEFAULT_ORG, mergeObj);
    const [dark, setDark] = usePersisted('darkMode', false, mergeBool);

    useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle('dark', !!dark);
        const accent = ACCENTS.find(a => a.id === org.accent) || ACCENTS[0];
        const value = dark ? accent.dark : accent.light;
        root.style.setProperty('--primary', value);
        root.style.setProperty('--ring', value);
        root.style.setProperty('--primary-foreground', dark ? '222 47% 11%' : '0 0% 100%');
    }, [org.accent, dark]);

    return { org, setOrg, dark, setDark };
}
