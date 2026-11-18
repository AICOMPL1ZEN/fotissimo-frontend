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

export const ALT_TEXT_CONTEXTS = [
    { id: 'standard', label: 'Standard (Website / CMS)', hint: 'Sachliche, knappe Bildbeschreibung für Screenreader (WCAG 1.1.1)' },
    { id: 'editorial', label: 'Redaktionell & Presse', hint: 'Fokus auf Anlass, Handlung und Ort des Geschehens' },
    { id: 'product', label: 'Produkt & Detail', hint: 'Fokus auf Objekt, Beschaffenheit und sichtbare Merkmale' },
    { id: 'portrait', label: 'Porträt & Team', hint: 'Fokus auf Wirkung, Rolle/Situation ohne ungesicherte Klarnamen' },
    { id: 'decorative', label: 'Dekoratives Bild (alt="")', hint: 'Wird von Screenreadern übersprungen (reines Schmuckelement)' },
];

const PROMPT = `Analysiere dieses Bild für ein professionelles Digital Asset Management (DAM) und für Barrierefreiheit nach WCAG 2.2 / BITV 2.0.
Antworte ausschließlich mit validem JSON in exakt dieser Struktur:
{
  "category": "",
  "caption": "",
  "altText": "",
  "isDecorative": false,
  "tags": [],
  "text": ""
}
Regeln:
- category: genau EINE passende Kategorie aus: ${DAM_CATEGORIES.join(', ')}.
- caption: ein präziser, sachlicher deutscher Beschreibungssatz für das Archiv / die Bildunterschrift.
- altText: ein barrierefreier Alternativtext für Screenreader nach WCAG 2.2 (max. 140 Zeichen, direkt das Motiv und die Handlung beschreiben, KEINE Einleitung wie "Bild von", "Foto von" oder "Grafik zeigt", keine Kameradaten). Falls wichtiger Text im Bild steht, muss er im altText vorkommen.
- isDecorative: true NUR bei reinen Schmuckgrafiken, abstrakten Hintergründen oder Mustern ohne Informationsgehalt, sonst false.
- tags: 6 bis 12 kurze deutsche Schlagwörter (Kategorie, Motiv, Ortstyp, Objekte, Lichtstimmung, dominante Farben, Perspektive).
- text: im Bild lesbarer Text (z. B. auf Folien, Schildern, Bannern) wörtlich, sonst "".
Benenne niemals reale Personen mit Namen. Erfinde keine Fakten.`;

/**
 * Bereinigt einen Alt-Text nach WCAG-/BITV-Best-Practices (entfernt redundante Präfixe wie "Bild von").
 */
export function sanitizeAltText(raw = '') {
    let cleaned = String(raw || '')
        .replace(/\s+/g, ' ')
        .replace(/^(ein\s+|eine\s+)?(bild|foto|fotografie|aufnahme|grafik|abbildung|ansicht|darstellung)\s+(von|eines|einer|mit|zeigt)\s+/i, '')
        .replace(/^(dieses\s+|das\s+)?(bild|foto)\s+zeigt\s+/i, '')
        .trim();

    if (!cleaned) return '';
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    if (!/[.!?]$/.test(cleaned)) {
        cleaned += '.';
    }
    return cleaned;
}

/**
 * Erzeugt oder adaptiert einen barrierefreien Alt-Text passend zum gewählten Einsatzkontext.
 */
export function buildContextualAltText(meta = {}, contextId = 'standard') {
    if (contextId === 'decorative' || meta.isDecorative) {
        return '';
    }

    const category = meta.category || 'Event & Konferenz';
    const eventName = String(meta.event || '').trim();
    const location = String(meta.location || meta.exif?.location || '').trim();
    const ocrText = String(meta.ocrText || meta.text || '').trim();
    const rawTitle = String(meta.title || meta.filename || '')
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();
    const hasMeaningfulTitle = rawTitle && !/^(img|dsc|pxl|vid|whatsapp|photo|image|screenshot|sam|202\d)[\s_-]*\d+$/i.test(rawTitle);

    const baseAlt = sanitizeAltText(meta.altText || meta.caption || '');
    // Entferne technische Kameraklammern aus Caption-Fallbacks, da sie im Alt-Text stören
    const cleanBase = baseAlt.replace(/\s*\(aufgenommen mit[^)]+\)\.?\s*$/i, '').trim();

    if (contextId === 'editorial') {
        const parts = [];
        if (hasMeaningfulTitle) parts.push(rawTitle);
        else if (cleanBase) parts.push(cleanBase.replace(/\.$/, ''));
        else parts.push(`${category}-Szene`);

        if (eventName && !parts.join(' ').toLowerCase().includes(eventName.toLowerCase())) {
            parts.push(`beim Anlass „${eventName}“`);
        }
        if (location && !parts.join(' ').toLowerCase().includes(location.toLowerCase())) {
            parts.push(`in ${location}`);
        }
        return sanitizeAltText(parts.join(' '));
    }

    if (contextId === 'product') {
        const subject = hasMeaningfulTitle ? rawTitle : 'Objekt- und Detailansicht';
        const tags = Array.isArray(meta.tags) ? meta.tags.slice(0, 3).join(', ') : '';
        return sanitizeAltText(tags ? `${subject} – sichtbare Merkmale: ${tags}` : subject);
    }

    if (contextId === 'portrait') {
        const subject = hasMeaningfulTitle ? `Porträtaufnahme: ${rawTitle}` : 'Porträt- und Personenaufnahme';
        const contextSuffix = eventName ? ` im Rahmen von „${eventName}“` : location ? ` in ${location}` : '';
        return sanitizeAltText(`${subject}${contextSuffix}`);
    }

    // Standard (Website / CMS)
    if (cleanBase) {
        if (ocrText && ocrText.length <= 60 && !cleanBase.toLowerCase().includes(ocrText.toLowerCase())) {
            return sanitizeAltText(`${cleanBase.replace(/\.$/, '')} (Text im Bild: „${ocrText}“)`);
        }
        return sanitizeAltText(cleanBase);
    }

    const fallbackParts = [];
    if (hasMeaningfulTitle) fallbackParts.push(rawTitle);
    else fallbackParts.push(`${category}`);
    if (eventName) fallbackParts.push(`bei „${eventName}“`);
    if (location) fallbackParts.push(`in ${location}`);
    return sanitizeAltText(fallbackParts.join(' '));
}

/**
 * Prüft einen Alt-Text nach WCAG 2.2 / BITV 2.0 Kriterien für die Anzeige im UI.
 */
export function evaluateAltTextQuality(altText = '', isDecorative = false) {
    if (isDecorative) {
        return {
            status: 'ok',
            badge: 'WCAG Dekorativ (alt="")',
            hint: 'Dekoratives Element: Screenreader überspringen dieses Bild korrekt.',
        };
    }
    const text = String(altText || '').trim();
    if (!text) {
        return {
            status: 'missing',
            badge: 'Alt-Text fehlt',
            hint: 'Für informative Bilder ist ein Alternativtext nach WCAG 1.1.1 / BITV 2.0 erforderlich.',
        };
    }
    if (/^(bild|foto|grafik|aufnahme)\s+(von|zeigt)/i.test(text)) {
        return {
            status: 'warn',
            badge: 'Präfix vermeiden',
            hint: 'Tipp: „Bild von…“ weglassen – Screenreader kündigen Grafiken bereits selbst an.',
        };
    }
    if (/\.(jpg|jpeg|png|webp|gif|heic)$/i.test(text) || /^(img|dsc|pxl)[_-]?\d+/i.test(text)) {
        return {
            status: 'warn',
            badge: 'Dateiname erkannt',
            hint: 'Ein Dateiname ist kein barrierefreier Alternativtext.',
        };
    }
    if (text.length > 150) {
        return {
            status: 'warn',
            badge: `Lang (${text.length} Zeichen)`,
            hint: 'Empfehlung für Screenreader: möglichst prägnant unter 140–150 Zeichen bleiben.',
        };
    }
    return {
        status: 'ok',
        badge: `WCAG-konform (${text.length} Zeichen)`,
        hint: 'Prägnant, ohne redundante Floskeln und direkt für CMS oder HTML-Export nutzbar.',
    };
}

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
 * Erzeugt eine reichhaltige DAM-Klassifizierung inkl. barrierefreiem Alt-Text (WCAG 2.2)
 * aus Bildmerkmalen, EXIF-, Orts- und Dateidaten, falls der externe KI-Vision-Dienst nicht erreichbar ist.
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

    const hasReadableFilename = filename && !/^(img|dsc|pxl|vid|whatsapp|photo|image|screenshot|sam|202\d)[\s_-]*\d+$/i.test(filename);
    if (hasReadableFilename) {
        filename
            .split(/\s+/)
            .map(w => w.trim())
            .filter(w => w.length >= 3 && !/^\d+$/.test(w))
            .slice(0, 4)
            .forEach(w => tagSet.add(w.charAt(0).toUpperCase() + w.slice(1)));
    }

    const tags = Array.from(tagSet).filter(Boolean).slice(0, 12);

    // 1. Archiv-Caption (inkl. Kameradetails für das DAM)
    const captionParts = [];
    captionParts.push(`${category}-Aufnahme im ${visual.orientation || 'Querformat'}`);
    if (eventName) captionParts.push(`beim Anlass „${eventName}“`);
    if (location) captionParts.push(`in ${location}`);
    if (camera) {
        const camDetail = [camera, lens].filter(Boolean).join(' mit ');
        captionParts.push(`(aufgenommen mit ${camDetail})`);
    }
    const caption = `${captionParts.join(' ')}.`;

    // 2. Barrierefreier Alt-Text nach WCAG 2.2 / BITV 2.0 (ohne Kamera-Metadaten, direktes Motiv)
    const altParts = [];
    if (hasReadableFilename) {
        altParts.push(filename.charAt(0).toUpperCase() + filename.slice(1));
    } else {
        const categorySubjectMap = {
            'Event & Konferenz': 'Veranstaltungsszene',
            'Porträt & Menschen': 'Porträtaufnahme',
            'Team & Kultur': 'Team- und Gruppenszene',
            'Architektur & Raum': 'Innenraum- oder Architekturansicht',
            'Natur & Landschaft': 'Landschafts- und Naturmotiv',
            'Produkt & Detail': 'Detail- und Objektansicht',
            'Präsentation & Folie': 'Präsentationsfolie oder Bühnenprojektion',
            'Dokument & Screenshot': 'Bildschirmdarstellung oder Dokumentansicht',
            'Sonstiges': 'Fotografisches Motiv',
        };
        altParts.push(categorySubjectMap[category] || 'Fotografisches Motiv');
    }
    if (eventName) altParts.push(`bei „${eventName}“`);
    if (location) altParts.push(`in ${location}`);
    const altText = sanitizeAltText(altParts.join(' '));

    return {
        category,
        caption,
        altText,
        isDecorative: false,
        altContext: 'standard',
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
                const isDecorative = Boolean(data.isDecorative);
                const text = String(data.text || '').trim();
                const rawAlt = String(data.altText || caption || '').trim();
                const altText = isDecorative ? '' : sanitizeAltText(rawAlt);

                if (caption || altText || rawTags.length > 0) {
                    return {
                        category,
                        tags: rawTags.slice(0, 12),
                        caption: caption || altText,
                        altText,
                        isDecorative,
                        altContext: isDecorative ? 'decorative' : 'standard',
                        text,
                    };
                }
            }
        }
    } catch (err) {
        console.info('[Fotissimo DAM] Vision-KI nicht direkt erreichbar, nutze intelligente lokale DAM-Analyse:', err?.message);
    }

    // 2. Garantierter DAM-Fallback (visuelle Bildanalyse + EXIF + GEO + WCAG Alt-Text)
    return buildSmartDamFallback(image, meta);
}
