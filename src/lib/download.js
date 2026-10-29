export function downloadEntry(entry) {
    if (!entry?.src) return false;
    const a = document.createElement('a');
    a.href = entry.src;
    a.download = entry.meta?.fileName || entry.title || 'fotissimo-datei';
    a.addEventListener('click', ev => ev.stopPropagation());
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
}

export async function downloadMany(entries, max = 5, gapMs = 350) {
    const list = entries.filter(e => e?.src).slice(0, max);
    for (let i = 0; i < list.length; i++) {
        downloadEntry(list[i]);
        if (i < list.length - 1) await new Promise(r => setTimeout(r, gapMs));
    }
    return list.length;
}