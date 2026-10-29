import { exifToIso } from '@/lib/date.js';

export function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const v = bytes / 1024 ** i;
    return `${v.toLocaleString('de-DE', { maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 })} ${units[i]}`;
}

const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function parseTiff(v, t) {
    const le = v.getUint16(t) === 0x4949;
    const u16 = o => v.getUint16(o, le);
    const u32 = o => v.getUint32(o, le);
    const readIfd = off => {
        const out = {};
        if (!off || t + off + 2 > v.byteLength) return out;
        const n = u16(t + off);
        for (let i = 0; i < n; i++) {
            const e = t + off + 2 + i * 12;
            if (e + 12 > v.byteLength) break;
            const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
            const size = (SIZES[type] || 1) * count;
            const p = size > 4 ? t + u32(e + 8) : e + 8;
            if (p + size > v.byteLength) continue;
            if (type === 2) {
                let s = '';
                for (let k = 0; k < count; k++) { const c = v.getUint8(p + k); if (!c) break; s += String.fromCharCode(c); }
                out[tag] = s.trim();
            } else if (type === 3) out[tag] = u16(p);
            else if (type === 4) out[tag] = u32(p);
            else if (type === 5 || type === 10) {
                const arr = [];
                for (let k = 0; k < count; k++) {
                    const num = type === 5 ? u32(p + k * 8) : v.getInt32(p + k * 8, le);
                    const den = type === 5 ? u32(p + k * 8 + 4) : v.getInt32(p + k * 8 + 4, le);
                    arr.push(den ? num / den : 0);
                }
                out[tag] = count === 1 ? arr[0] : arr;
            }
        }
        return out;
    };
    const ifd0 = readIfd(u32(t + 4));
    const ex = readIfd(ifd0[0x8769]);
    const gps = readIfd(ifd0[0x8825]);
    const res = {};
    if (ifd0[0x010f]) res.make = ifd0[0x010f];
    if (ifd0[0x0110]) res.model = ifd0[0x0110];
    if (ifd0[0x013b]) res.artist = ifd0[0x013b];
    if (ifd0[0x0131]) res.software = ifd0[0x0131];
    if (ex[0xa434]) res.lens = ex[0xa434];
    const taken = exifToIso(ex[0x9003] || ifd0[0x0132]);
    if (taken) res.dateTaken = taken;
    const exp = ex[0x829a];
    if (exp) res.exposure = exp < 1 ? `1/${Math.round(1 / exp)} s` : `${exp} s`;
    if (ex[0x829d]) res.fNumber = Math.round(ex[0x829d] * 10) / 10;
    if (ex[0x8827]) res.iso = ex[0x8827];
    if (ex[0x920a]) res.focalLength = Math.round(ex[0x920a]);
    const dms = a => (Array.isArray(a) && a.length === 3 ? a[0] + a[1] / 60 + a[2] / 3600 : null);
    const lat = dms(gps[2]), lon = dms(gps[4]);
    if (lat != null && lon != null && (lat || lon)) {
        res.gps = { lat: gps[1] === 'S' ? -lat : lat, lon: gps[3] === 'W' ? -lon : lon };
    }
    return res;
}

export async function readExif(file) {
    try {
        const buf = await file.slice(0, 256 * 1024).arrayBuffer();
        const v = new DataView(buf);
        if (v.getUint16(0) !== 0xffd8) return {};
        let off = 2;
        while (off + 10 < v.byteLength) {
            const marker = v.getUint16(off);
            const len = v.getUint16(off + 2);
            if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return parseTiff(v, off + 10);
            if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break;
            off += 2 + len;
        }
    } catch (e) {
        console.warn('Fotissimo: EXIF nicht lesbar', e?.message);
    }
    return {};
}