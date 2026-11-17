import { ai } from './ai-client.js';

const DAM_CATEGORIES = [
    'Event & Konferenz',
    'Porträt & Menschen',
    'Team & Kultur',
    'Architektur & Raum',
    'Natur & Landschaft',
    'Produkt & Detail',
    'Präsentation & Folie',
    'Dokument & Screenshot',
    'Sonstiges',
];

const PROMPT = `Analysiere dieses Bild für ein professionelles Digital Asset Management (DAM).
Antworte ausschließlich mit validem JSON in exakt dieser Struktur:
{
  "category": "",
  "caption": "",
  "tags": [],
  "text": ""
}
Regeln:
- category: genau EINE passende Kategorie aus: ${DAM_CATEGORIES.join(', ')}.
- caption: ein präziser, sachlicher deutscher Beschreibungssatz für das Bild (auch als Alt-Text geeignet).
- tags: 6 bis 12 kurze deutsche Schlagwörter (Kategorie, Motiv, Ortstyp, Objekte, Lichtstimmung, dominante Farben, Perspektive).
- text: im Bild lesbarer Text (z. B. auf Folien, Schildern, Bannern) wörtlich, sonst "".
Benenne niemals reale Personen mit Namen. Erfinde keine Fakten.`;

/**
 * Löst GPS-Koordinaten (lat, lng) datenschutzfreundlich in einen lesbaren Ortsnamen auf.
 */
export async function resolveGeoLocation(lat, lng) {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return '';
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=14&accept-language=de`;
        const res = await fetch(url, {
            headers: { 'Accept': 'application/json' },
            signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) return '';
        const data = await res.json();
        const addr = data?.address || {};
        const city = addr.city || addr.town || addr.village || addr.municipality || addr.suburb || '';
        const state = addr.state || '';
        const country = addr.country || '';
        const poi = data?.name && data.name !== city ? data.name : '';
        const parts = [poi, city, state || country].filter(Boolean);
        return parts.slice(0, 2).join(', ');
    } catch {
        return '';
    }
}

/**
 * Analysiert Farbstimmung, Helligkeit und Bildaufbau direkt über ein Mini-Canvas,
 * damit selbst ohne externen Vision-API-Key immer fundierte DAM-Metadaten entstehen.
 */
async function inspectVisualCharacteristics(imageDataUrl) {
    if (typeof document === 'undefined' || !imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
        return { mood: 'Ausgewogen', colorTag: '', orientation: 'Querformat' };
    }
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            try {
                const w = img.naturalWidth || 1280;
                const h = img.naturalHeight || 960;
                const ratio = w / Math.max(h, 1);
                const orientation = ratio > 1.15 ? 'Querformat' : ratio < 0.85 ? 'Hochformat' : 'Quadratisch';

                const c = document.createElement('canvas');
                c.width = 24;
                c.height = 24;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0, 24, 24);
                const { data } = ctx.getImageData(0, 0, 24, 24);

                let rSum = 0, gSum = 0, bSum = 0, lumSum = 0;
                const count = data.length / 4;
                for (let i = 0; i < data.length; i += 4) {
                    const r = data[i], g = data[i + 1], b = data[i + 2];
                    rSum += r; gSum += g; bSum += b;
                    lumSum += (0.299 * r + 0.587 * g + 0.114 * b);
                }
                const avgR = rSum / count;
                const avgG = gSum / count;
                const avgB = bSum / count;
                const avgLum = lumSum / count;

                const mood = avgLum > 175 ? 'Hell & Freundlich' : avgLum < 75 ? 'Low-Key / Abendstimmung' : 'Natürliches Licht';
                let colorTag = '';
                if (avgR > avgB + 28 && avgR > 110) colorTag = 'Warme Farbtöne';
                else if (avgB > avgR + 22 && avgB > 100) colorTag = 'Kühle Farbtöne';
                else if (avgG > avgR + 18 && avgG > avgB + 18) colorTag = 'Grüntöne / Natur';

                resolve({ mood, colorTag, orientation, width: w, height: h });
            } catch {
                resolve({ mood: 'Natürliches Licht', colorTag: '', orientation: 'Querformat' });
            }
        };
        img.onerror = () => resolve({ mood: 'Natürliches Licht', colorTag: '', orientation: 'Querformat' });
        img.src = imageDataUrl;
    });
}

/**
 * Erzeugt eine reichhaltige DAM-Klassifizierung aus Bildmerkmalen, EXIF-, Orts- und Dateidaten,
 * falls der externe KI-Vision-Dienst nicht erreichbar ist.
 */
async function buildSmartDamFallback(image, meta = {}) {
    const visual = await inspectVisualCharacteristics(image);
    const exif = meta.exif || {};
    const filename = String(meta.filename || '').replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const location = meta.location || exif.location || '';
    const eventName = meta.event || '';
    const camera = exif.camera || '';
    const lens = exif.lens || '';

    // Kategorie intelligent ableiten
    let category = 'Event & Konferenz';
    const lowerName = `${filename} ${eventName} ${location}`.toLowerCase();
    if (/screen|slide|folie|chart|diagramm|vortrag|keynote|bühne|barcamp|meetup|konferenz|workshop/.test(lowerName)) {
        category = 'Event & Konferenz';
    } else if (/portrait|porträt|profil|headshot|speaker|person/.test(lowerName)) {
        category = 'Porträt & Menschen';
    } else if (/team|gruppe|community|netzwerk|networking/.test(lowerName)) {
        category = 'Team & Kultur';
    } else if (/natur|wald|park|see|berg|landschaft|outdoor/.test(lowerName) || visual.colorTag === 'Grüntöne / Natur') {
        category = 'Natur & Landschaft';
    } else if (/gebäude|architektur|raum|office|büro|location/.test(lowerName)) {
        category = 'Architektur & Raum';
    } else if (exif.focalLength && Number(String(exif.focalLength).replace(/[^\d.]/g, '')) >= 50 && visual.orientation === 'Hochformat') {
        category = 'Porträt & Menschen';
    } else if (exif.lat && exif.lng && !eventName) {
        category = 'Natur & Landschaft';
    }

    // Schlagwörter zusammenstellen
    const tagSet = new Set();
    tagSet.add(category);
    if (visual.orientation) tagSet.add(visual.orientation);
    if (visual.mood) tagSet.add(visual.mood);
    if (visual.colorTag) tagSet.add(visual.colorTag);
    if (eventName) tagSet.add(eventName);
    if (location) {
        location.split(',').map(s => s.trim()).filter(Boolean).forEach(part => tagSet.add(part));
    }
    if (camera) {
        tagSet.add(camera);
    }
    if (exif.takenAt || exif.date) {
        const d = new Date(exif.takenAt || exif.date);
        if (!isNaN(d.getTime())) {
            const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
            tagSet.add(`${months[d.getMonth()]} ${d.getFullYear()}`);
            const hr = d.getHours();
            if (hr >= 6 && hr < 11) tagSet.add('Morgenaufnahme');
            else if (hr >= 11 && hr < 17) tagSet.add('Tageslicht');
            else if (hr >= 17 && hr < 21) tagSet.add('Abendaufnahme');
            else tagSet.add('Nachtaufnahme');
        }
    }
    if (exif.iso && Number(exif.iso) >= 800) tagSet.add('Available Light');
    if (exif.aperture && parseFloat(String(exif.aperture).replace(/[^\d.]/g, '')) <= 2.8) tagSet.add('Freistellung / Bokeh');

    // Sprechende Wörter aus Dateinamen ergänzen (ohne generische Kamera-Nummern wie IMG_1234 oder DSC001)
    if (filename && !/^(img|dsc|pxl|vid|whatsapp|photo|image|screenshot|sam|202\d)[\s_-]*\d+$/i.test(filename)) {
        filename
            .split(/\s+/)
            .map(w => w.trim())
            .filter(w => w.length >= 3 && !/^\d+$/.test(w))
            .slice(0, 4)
            .forEach(w => tagSet.add(w.charAt(0).toUpperCase() + w.slice(1)));
    }

    const tags = Array.from(tagSet).filter(Boolean).slice(0, 12);

    // Beschreibungsvorschlag (Caption) formulieren
    const captionParts = [];
    captionParts.push(`${category}-Aufnahme im ${visual.orientation || 'Querformat'}`);
    if (eventName) captionParts.push(`beim Anlass „${eventName}“`);
    if (location) captionParts.push(`in ${location}`);
    if (camera) {
        const camDetail = [camera, lens].filter(Boolean).join(' mit ');
        captionParts.push(`(aufgenommen mit ${camDetail})`);
    }
    const caption = `${captionParts.join(' ')}.`;

    return {
        category,
        caption,
        tags,
        text: '',
    };
}

export async function analyzeImage(image, meta = {}) {
    // 1. Versuch: KI-Vision über ai-client (falls verbunden)
    try {
        if (ai && typeof ai.vision === 'function') {
            const res = await ai.vision(image, PROMPT, { detail: 'low' });
            const match = String(res?.content || '').match(/\{[\s\S]*\}/);
            if (match) {
                const data = JSON.parse(match[0]);
                const category = String(data.category || '').trim() || 'Event & Konferenz';
                const rawTags = (Array.isArray(data.tags) ? data.tags : [])
                    .map(t => String(t).trim())
                    .filter(Boolean);
                if (category && !rawTags.includes(category)) {
                    rawTags.unshift(category);
                }
                const caption = String(data.caption || '').trim();
                const text = String(data.text || '').trim();

                if (caption || rawTags.length > 0) {
                    return {
                        category,
                        tags: rawTags.slice(0, 12),
                        caption,
                        text,
                    };
                }
            }
        }
    } catch (err) {
        console.info('[Fotissimo DAM] Vision-KI nicht direkt erreichbar, nutze intelligente lokale DAM-Analyse:', err?.message);
    }

    // 2. Garantierter DAM-Fallback (visuelle Bildanalyse + EXIF + GEO + Kontext)
    return buildSmartDamFallback(image, meta);
}
