import { ai } from './ai-client.js';

export const DAM_CATEGORIES = [
    'Produkt & Detail',
    'Dokument & Screenshot',
    'Präsentation & Folie',
    'Porträt & Menschen',
    'Team & Kultur',
    'Architektur & Raum',
    'Natur & Landschaft',
    'Event & Konferenz',
    'Sonstiges',
];

export const ALT_TEXT_CONTEXTS = [
    { id: 'standard', label: 'Standard (Website / CMS)', hint: 'Sachliche, knappe Bildbeschreibung für Screenreader (WCAG 1.1.1)' },
    { id: 'editorial', label: 'Redaktionell & Presse', hint: 'Fokus auf Anlass, Handlung und Ort des Geschehens' },
    { id: 'product', label: 'Produkt & Detail', hint: 'Fokus auf Objekt, Marke, Beschaffenheit und sichtbare Merkmale' },
    { id: 'portrait', label: 'Porträt & Team', hint: 'Fokus auf Wirkung, Rolle/Situation ohne ungesicherte Klarnamen' },
    { id: 'decorative', label: 'Dekoratives Bild (alt="")', hint: 'Wird von Screenreadern übersprungen (reines Schmuckelement)' },
];

const PROMPT = `Analysiere dieses Bild für ein professionelles Digital Asset Management (DAM) und für Barrierefreiheit nach WCAG 2.2 / BITV 2.0.
Antworte ausschließlich mit validem JSON in exakt dieser Struktur:
{
  "category": "",
  "suggestedTitle": "",
  "caption": "",
  "altText": "",
  "isDecorative": false,
  "tags": [],
  "text": ""
}
Regeln:
- category: genau EINE passende Kategorie aus: ${DAM_CATEGORIES.join(', ')}. Wähle "Event & Konferenz" NUR, wenn eindeutig eine Veranstaltung, Bühne, Publikum oder ein Workshop sichtbar ist. Bei Produkten, Verpackungen, Lebensmitteln oder Freistellern IMMER "Produkt & Detail" wählen. Bei Smartphone-Screenshots von Apps/Shops "Dokument & Screenshot" oder "Produkt & Detail" wählen.
- suggestedTitle: kurzer, prägnanter deutscher Titel (2 bis 6 Wörter), z. B. Marken-/Produktname oder Hauptmotiv.
- caption: ein präziser, sachlicher deutscher Beschreibungssatz für das Archiv / die Bildunterschrift.
- altText: ein barrierefreier Alternativtext für Screenreader nach WCAG 2.2 (max. 140 Zeichen, direkt das Motiv beschreiben, KEINE Einleitung wie "Bild von" oder "Foto von", keine Kameradaten). Sichtbarer Haupttext auf Produkten/Folien muss enthalten sein.
- isDecorative: true NUR bei reinen Schmuckgrafiken oder abstrakten Mustern ohne Informationsgehalt, sonst false.
- tags: 6 bis 12 kurze deutsche Schlagwörter (Kategorie, konkrete Objekte, Marken/Begriffe aus dem Bild, Bildaufbau, Lichtstimmung).
- text: im Bild lesbarer Text wörtlich, sonst "".
Benenne niemals reale Personen mit Namen. Erfinde keine Fakten.`;

/**
 * Prüft, ob ein Dateiname oder Titel nur ein generischer Kamera-/Smartphone-Zähler ist (z. B. "1000012194", "IMG_4021").
 */
export function isGenericFilename(name = '') {
    const clean = String(name || '')
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();
    if (!clean) return true;
    if (/^\d{5,}$/.test(clean)) return true;
    if (/^(img|dsc|pxl|vid|mov|whatsapp|signal|telegram|photo|image|pic|screenshot|screen|sam|dji|gopro|p|pa|pb|pc|20\d{2})[\s_-]*\d+(\s*\(\d+\))?$/i.test(clean)) return true;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(clean)) return true;
    if (/^[\d\s_-]+$/.test(clean)) return true;
    return false;
}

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

    const category = meta.category || 'Sonstiges';
    const eventName = String(meta.event || '').trim();
    const location = String(meta.location || meta.exif?.location || '').trim();
    const ocrText = String(meta.ocrText || meta.text || '').trim();
    const rawTitle = String(meta.title || meta.filename || '')
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();
    const hasMeaningfulTitle = !isGenericFilename(rawTitle);

    const baseAlt = sanitizeAltText(meta.altText || meta.caption || '');
    const cleanBase = baseAlt.replace(/\s*\(aufgenommen mit[^)]+\)\.?\s*$/i, '').trim();

    if (contextId === 'editorial') {
        const parts = [];
        if (hasMeaningfulTitle) parts.push(rawTitle);
        else if (cleanBase) parts.push(cleanBase.replace(/\.$/, ''));
        else parts.push(category);

        if (eventName && !parts.join(' ').toLowerCase().includes(eventName.toLowerCase())) {
            parts.push(`beim Anlass „${eventName}“`);
        }
        if (location && !parts.join(' ').toLowerCase().includes(location.toLowerCase())) {
            parts.push(`in ${location}`);
        }
        return sanitizeAltText(parts.join(' '));
    }

    if (contextId === 'product') {
        const subject = hasMeaningfulTitle ? rawTitle : (cleanBase ? cleanBase.replace(/\.$/, '') : 'Produkt- und Detailansicht');
        const specificTags = (Array.isArray(meta.tags) ? meta.tags : [])
            .filter(t => !['Hochformat', 'Querformat', 'Quadratisch', 'Hell & Freundlich', 'Natürliches Licht', 'Event & Konferenz'].includes(t))
            .slice(0, 4)
            .join(', ');
        return sanitizeAltText(specificTags && !subject.includes(specificTags) ? `${subject} (${specificTags})` : subject);
    }

    if (contextId === 'portrait') {
        const subject = hasMeaningfulTitle ? `Porträtaufnahme: ${rawTitle}` : 'Porträt- und Personenaufnahme';
        const contextSuffix = eventName ? ` im Rahmen von „${eventName}“` : location ? ` in ${location}` : '';
        return sanitizeAltText(`${subject}${contextSuffix}`);
    }

    if (cleanBase) {
        if (ocrText && ocrText.length <= 75 && !cleanBase.toLowerCase().includes(ocrText.slice(0, 18).toLowerCase())) {
            return sanitizeAltText(`${cleanBase.replace(/\.$/, '')} – Beschriftung: „${ocrText}“`);
        }
        return sanitizeAltText(cleanBase);
    }

    const fallbackParts = [];
    if (hasMeaningfulTitle) fallbackParts.push(rawTitle);
    else if (ocrText) fallbackParts.push(`Motiv mit Aufschrift „${ocrText.slice(0, 80)}“`);
    else fallbackParts.push(category);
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
            badge: 'Dekorativ (alt="")',
            hint: 'Dekoratives Element: Screenreader überspringen dieses Bild.',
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
    if (/\.(jpg|jpeg|png|webp|gif|heic)$/i.test(text) || isGenericFilename(text.replace(/\.$/, ''))) {
        return {
            status: 'warn',
            badge: 'Dateiname / Nummer erkannt',
            hint: 'Eine Dateinummer oder ein Dateiname ist kein aussagekräftiger Alternativtext.',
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
        badge: `Geprüft (${text.length} Zeichen)`,
        hint: 'Prägnant formuliert – bitte inhaltlich kurz auf Kontexttreue prüfen.',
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
 * Analysiert Bildaufbau, Zonen (Rand vs. Zentrum), Freisteller-Hintergrund,
 * Screenshot-Geometrie und Farbkontraste über ein 64x64 Canvas.
 */
async function inspectVisualCharacteristics(imageDataUrl) {
    const fallback = {
        mood: 'Natürliches Licht',
        colorTag: '',
        orientation: 'Querformat',
        width: 1280,
        height: 960,
        isWhiteBackdropProduct: false,
        isMobileScreenshotRatio: false,
        isSlideOrDocPattern: false,
        hasSkyGroundPattern: false,
        hasSkinToneCenter: false,
        dominantColorName: '',
    };
    if (typeof document === 'undefined' || !imageDataUrl) {
        return fallback;
    }
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const w = img.naturalWidth || 1280;
                const h = img.naturalHeight || 960;
                const ratio = w / Math.max(h, 1);
                const orientation = ratio > 1.15 ? 'Querformat' : ratio < 0.85 ? 'Hochformat' : 'Quadratisch';
                const isMobileScreenshotRatio = ratio >= 0.42 && ratio <= 0.52;

                const size = 64;
                const c = document.createElement('canvas');
                c.width = size;
                c.height = size;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0, size, size);
                const { data } = ctx.getImageData(0, 0, size, size);

                let rSum = 0, gSum = 0, bSum = 0, lumSum = 0;
                let borderWhiteCount = 0, borderTotal = 0;
                let centerColoredCount = 0, centerTotal = 0;
                let centerSkinCount = 0;
                let topSkyCount = 0, topTotal = 0;
                let bottomGreenEarthCount = 0, bottomTotal = 0;
                let sharpEdges = 0;

                const count = size * size;

                for (let y = 0; y < size; y++) {
                    for (let x = 0; x < size; x++) {
                        const idx = (y * size + x) * 4;
                        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
                        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                        const maxC = Math.max(r, g, b);
                        const minC = Math.min(r, g, b);
                        const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;

                        rSum += r; gSum += g; bSum += b; lumSum += lum;

                        // Horizontale scharfe Kanten (Text / UI / Folien)
                        if (x > 0) {
                            const prevIdx = (y * size + (x - 1)) * 4;
                            const prevLum = 0.299 * data[prevIdx] + 0.587 * data[prevIdx + 1] + 0.114 * data[prevIdx + 2];
                            if (Math.abs(lum - prevLum) > 65) sharpEdges++;
                        }

                        // Äußerer Rahmen (ohne oberste/unterste Smartphone-Statusleiste)
                        const isSideBorder = y >= 8 && y <= 55 && (x <= 8 || x >= 55);
                        if (isSideBorder) {
                            borderTotal++;
                            if (lum > 228 && sat < 0.12) borderWhiteCount++;
                        }

                        // Bildzentrum (Objekt- / Porträtbereich)
                        const isCenter = x >= 16 && x <= 47 && y >= 14 && y <= 49;
                        if (isCenter) {
                            centerTotal++;
                            if (sat > 0.22 || lum < 195) centerColoredCount++;
                            // Hautton-Heuristik im Zentrum
                            if (r > 95 && g > 40 && b > 20 && r > g && r > b && (r - g) > 12 && (r - b) > 25 && sat >= 0.15 && sat <= 0.65) {
                                centerSkinCount++;
                            }
                        }

                        // Oberes Drittel (Himmel-Prüfung)
                        if (y < 18) {
                            topTotal++;
                            if (b > r + 15 && b > 135 && lum > 120) topSkyCount++;
                        }
                        // Unteres Drittel (Natur/Wiese/Wald-Prüfung)
                        if (y > 42) {
                            bottomTotal++;
                            if (g > r + 8 && g >= b && lum > 40 && lum < 190) bottomGreenEarthCount++;
                        }
                    }
                }

                const avgR = rSum / count;
                const avgG = gSum / count;
                const avgB = bSum / count;
                const avgLum = lumSum / count;

                const borderWhiteRatio = borderWhiteCount / Math.max(borderTotal, 1);
                const centerColoredRatio = centerColoredCount / Math.max(centerTotal, 1);
                const centerSkinRatio = centerSkinCount / Math.max(centerTotal, 1);
                const skyRatio = topSkyCount / Math.max(topTotal, 1);
                const greenRatio = bottomGreenEarthCount / Math.max(bottomTotal, 1);
                const edgeDensity = sharpEdges / count;

                // 1. Produkt-Freisteller / Studio-Produktbild (heller, cleaner Rand + farbiges Objekt in der Mitte)
                const isWhiteBackdropProduct = borderWhiteRatio > 0.62 && centerColoredRatio > 0.22;

                // 2. Präsentationsfolie / Dokument (viele harte Textkanten + sehr homogener Hintergrund)
                const isSlideOrDocPattern = !isWhiteBackdropProduct && edgeDensity > 0.11 && (avgLum > 205 || avgLum < 55);

                // 3. Außenaufnahme / Landschaft
                const hasSkyGroundPattern = skyRatio > 0.35 && greenRatio > 0.22;

                // 4. Porträt-Indikator
                const hasSkinToneCenter = !isWhiteBackdropProduct && centerSkinRatio > 0.24 && borderWhiteRatio < 0.55;

                const mood = isWhiteBackdropProduct
                    ? 'Freisteller / Studiohintergrund'
                    : avgLum > 180
                        ? 'Hell & Freundlich'
                        : avgLum < 75
                            ? 'Low-Key / Kontrastreich'
                            : 'Natürliches Licht';

                let colorTag = '';
                if (avgG > avgR + 14 && avgG > avgB + 12) colorTag = 'Grüntöne';
                else if (avgB > avgR + 20 && avgB > 100) colorTag = 'Blau- & Kühltöne';
                else if (avgR > avgB + 26 && avgR > 110) colorTag = 'Warme Farbtöne';

                resolve({
                    mood,
                    colorTag,
                    orientation,
                    width: w,
                    height: h,
                    isWhiteBackdropProduct,
                    isMobileScreenshotRatio,
                    isSlideOrDocPattern,
                    hasSkyGroundPattern,
                    hasSkinToneCenter,
                });
            } catch {
                resolve(fallback);
            }
        };
        img.onerror = () => resolve(fallback);
        img.src = imageDataUrl;
    });
}

/**
 * Führt bei Bildern mit Textanteil (Produkten, Screenshots, Folien) eine schnelle
 * clientseitige OCR über Tesseract.js (CDN) durch, damit echte Markennamen und Beschriftungen erkannt werden.
 */
let tesseractPromise = null;
async function extractTextViaBrowserOcr(imageDataUrl) {
    if (typeof window === 'undefined' || !imageDataUrl) return '';
    try {
        if (!window.Tesseract) {
            if (!tesseractPromise) {
                tesseractPromise = new Promise((resolve, reject) => {
                    const s = document.createElement('script');
                    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
                    s.async = true;
                    s.onload = () => resolve(window.Tesseract);
                    s.onerror = reject;
                    document.head.appendChild(s);
                });
            }
            await Promise.race([
                tesseractPromise,
                new Promise((_, rej) => setTimeout(() => rej(new Error('OCR Timeout')), 6500)),
            ]);
        }
        if (!window.Tesseract) return '';

        const result = await Promise.race([
            window.Tesseract.recognize(imageDataUrl, 'deu+eng'),
            new Promise((_, rej) => setTimeout(() => rej(new Error('OCR Recognize Timeout')), 9000)),
        ]);

        const rawLines = (result?.data?.lines || [])
            .filter(l => (l.confidence || 0) >= 58)
            .map(l => String(l.text || '').replace(/[|•_~«»„“"']/g, ' ').replace(/\s+/g, ' ').trim())
            .filter(line => {
                if (line.length < 3) return false;
                // Ignoriere Smartphone-Statusleisten (z. B. "14:00", "5G", "91%", "< Sortiment")
                if (/^\d{1,2}:\d{2}(\s|$)/.test(line)) return false;
                if (/^(<\s*)?(sortiment|zurück|menü|startseite|teilen| schließen)$/i.test(line)) return false;
                const letters = (line.match(/[a-zA-ZäöüÄÖÜß]/g) || []).length;
                return letters >= 3;
            });

        return rawLines.slice(0, 6).join(' · ');
    } catch {
        return '';
    }
}

/**
 * Extrahiert sinnvolle deutsche Schlagwörter und einen Titelvorschlag aus erkanntem Bildtext (OCR).
 */
function parseOcrInsights(ocrText = '') {
    if (!ocrText) return { ocrTags: [], suggestedTitle: '', detectedCategory: '' };

    const segments = ocrText
        .split('·')
        .map(s => s.trim())
        .filter(s => s.length >= 3);

    const stopWords = new Set([
        'und', 'oder', 'der', 'die', 'das', 'mit', 'für', 'von', 'aus', 'auf', 'im', 'in', 'den', 'dem',
        'ein', 'eine', 'einer', 'ist', 'sind', 'wird', 'werden', 'auch', 'als', 'bei', 'nach', 'über',
        'sortiment', 'mehr', 'infos', 'hier', 'jetzt', 'neu', 'alle', 'zum', 'zur',
    ]);

    const wordCandidates = [];
    for (const seg of segments) {
        const cleanedSeg = seg.replace(/[^a-zA-ZäöüÄÖÜß0-9\s&-]/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleanedSeg.length >= 4 && cleanedSeg.length <= 36) {
            wordCandidates.push(cleanedSeg);
        }
        cleanedSeg.split(/\s+/).forEach(w => {
            if (w.length >= 4 && !/^\d+$/.test(w) && !stopWords.has(w.toLowerCase())) {
                wordCandidates.push(w);
            }
        });
    }

    const uniqueTags = [];
    const seen = new Set();
    for (const item of wordCandidates) {
        const key = item.toLowerCase();
        if (!seen.has(key) && uniqueTags.length < 6) {
            seen.add(key);
            uniqueTags.push(item);
        }
    }

    const lowerAll = ocrText.toLowerCase();
    let detectedCategory = '';
    if (/vegan|creme|bio|zutaten|geschmack|genuss|edeka|rewe|aldi|lidl|gramm|ml|stück|packung|flasche|becher|produkt|preis|€/.test(lowerAll)) {
        detectedCategory = 'Produkt & Detail';
    } else if (/agenda|kapitel|folie|fazit|überblick|strategie|roadmap|kpi|prozent|%/.test(lowerAll)) {
        detectedCategory = 'Präsentation & Folie';
    } else if (/konferenz|barcamp|keynote|speaker|bühne|programm|ticket/.test(lowerAll)) {
        detectedCategory = 'Event & Konferenz';
    }

    const suggestedTitle = segments.slice(0, 2).join(' – ').slice(0, 65).trim();
    return { ocrTags: uniqueTags, suggestedTitle, detectedCategory };
}

/**
 * Erzeugt eine präzise DAM-Klassifizierung inkl. barrierefreiem Alt-Text (WCAG 2.2)
 * aus visueller Bildzonen-Analyse, Browser-OCR, EXIF- und Ortsdaten.
 */
async function buildSmartDamFallback(image, meta = {}) {
    const visual = await inspectVisualCharacteristics(image);
    const exif = meta.exif || {};
    const rawFilename = String(meta.filename || meta.title || '').replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const hasReadableFilename = !isGenericFilename(rawFilename);
    const location = meta.location || exif.location || '';
    const eventName = meta.event || '';
    const camera = exif.camera || '';
    const lens = exif.lens || '';
    const hasCameraExif = Boolean(camera || exif.iso || exif.exposureTime || exif.aperture);

    // Bei Produkt-Freistellern, Screenshots, Folien oder fehlenden Kamera-EXIFs Browser-OCR ausführen
    let ocrText = String(meta.text || '').trim();
    if (!ocrText && (visual.isWhiteBackdropProduct || visual.isMobileScreenshotRatio || visual.isSlideOrDocPattern || !hasCameraExif)) {
        ocrText = await extractTextViaBrowserOcr(image);
    }
    const { ocrTags, suggestedTitle: ocrTitle, detectedCategory } = parseOcrInsights(ocrText);

    // Kategorie präzise bestimmen (KEIN blinder Fallback auf "Event & Konferenz"!)
    let category = 'Sonstiges';
    const lowerContext = `${ hasReadableFilename ? rawFilename : '' } ${eventName} ${location} ${ocrText}`.toLowerCase();

    if (detectedCategory) {
        category = detectedCategory;
    } else if (visual.isWhiteBackdropProduct) {
        category = 'Produkt & Detail';
    } else if (/produkt|verpackung|becher|flasche|packung|artikel|shop|merch|detail|objekt/.test(lowerContext)) {
        category = 'Produkt & Detail';
    } else if (visual.isMobileScreenshotRatio && !hasCameraExif) {
        category = ocrText ? 'Produkt & Detail' : 'Dokument & Screenshot';
    } else if (visual.isSlideOrDocPattern || /screen|screenshot|folie|slide|chart|diagramm|dokument|pdf/.test(lowerContext)) {
        category = visual.orientation === 'Querformat' ? 'Präsentation & Folie' : 'Dokument & Screenshot';
    } else if (/bühne|keynote|barcamp|meetup|konferenz|workshop|publikum|vortrag|event|messe/.test(lowerContext) || Boolean(eventName)) {
        category = 'Event & Konferenz';
    } else if (/team|gruppe|community|netzwerk|kollegen|mitarbeiter/.test(lowerContext)) {
        category = 'Team & Kultur';
    } else if (visual.hasSkinToneCenter || /portrait|porträt|profil|headshot|person/.test(lowerContext) || (exif.focalLength && Number(String(exif.focalLength).replace(/[^\d.]/g, '')) >= 50 && visual.orientation === 'Hochformat')) {
        category = 'Porträt & Menschen';
    } else if (visual.hasSkyGroundPattern || /natur|wald|park|see|berg|landschaft|outdoor|garten|pflanze|blume/.test(lowerContext)) {
        category = 'Natur & Landschaft';
    } else if (/gebäude|architektur|raum|office|büro|fassade|innenraum/.test(lowerContext)) {
        category = 'Architektur & Raum';
    } else if (exif.lat && exif.lng) {
        category = 'Natur & Landschaft';
    } else if (hasCameraExif) {
        category = 'Architektur & Raum';
    }

    // Schlagwörter gezielt zusammenstellen
    const tagSet = new Set();
    tagSet.add(category);

    if (visual.isWhiteBackdropProduct) tagSet.add('Freisteller');
    if (visual.isMobileScreenshotRatio && !hasCameraExif) tagSet.add('Smartphone-Screenshot');

    ocrTags.forEach(t => tagSet.add(t));

    if (visual.orientation) tagSet.add(visual.orientation);
    if (visual.mood) tagSet.add(visual.mood);
    if (visual.colorTag) tagSet.add(visual.colorTag);
    if (eventName) tagSet.add(eventName);
    if (location) {
        location.split(',').map(s => s.trim()).filter(Boolean).forEach(part => tagSet.add(part));
    }
    if (camera) tagSet.add(camera);

    if (hasReadableFilename) {
        rawFilename
            .split(/\s+/)
            .map(w => w.trim())
            .filter(w => w.length >= 3 && !/^\d+$/.test(w))
            .slice(0, 4)
            .forEach(w => tagSet.add(w.charAt(0).toUpperCase() + w.slice(1)));
    }

    const tags = Array.from(tagSet).filter(Boolean).slice(0, 12);

    const bestTitle = ocrTitle || (hasReadableFilename ? rawFilename : '');

    // 1. Archiv-Caption (für das DAM)
    const captionParts = [];
    if (bestTitle) {
        captionParts.push(`${category}: ${bestTitle}`);
    } else if (visual.isWhiteBackdropProduct) {
        captionParts.push(`Freigestellte Produkt- und Objektansicht im ${visual.orientation}`);
    } else {
        captionParts.push(`${category}-Aufnahme im ${visual.orientation || 'Querformat'}`);
    }
    if (ocrText && ocrText !== bestTitle) {
        captionParts.push(`(Erkannter Bildtext: „${ocrText.slice(0, 110)}“)`);
    }
    if (eventName) captionParts.push(`beim Anlass „${eventName}“`);
    if (location) captionParts.push(`in ${location}`);
    if (camera) {
        const camDetail = [camera, lens].filter(Boolean).join(' mit ');
        captionParts.push(`(aufgenommen mit ${camDetail})`);
    }
    const caption = `${captionParts.join(' ')}.`;

    // 2. Barrierefreier Alt-Text nach WCAG 2.2 / BITV 2.0
    const altParts = [];
    if (bestTitle) {
        altParts.push(
            visual.isWhiteBackdropProduct
                ? `Produktansicht: ${bestTitle} vor hellem Hintergrund`
                : bestTitle
        );
    } else {
        const categorySubjectMap = {
            'Produkt & Detail': visual.isWhiteBackdropProduct
                ? 'Freigestelltes Produkt vor weißem Hintergrund'
                : 'Produkt- und Detailansicht',
            'Dokument & Screenshot': 'Smartphone-Screenshot einer Produkt- oder App-Ansicht',
            'Präsentation & Folie': 'Präsentationsfolie mit Text- und Grafikanteil',
            'Porträt & Menschen': 'Porträtaufnahme',
            'Team & Kultur': 'Team- und Gruppenszene',
            'Architektur & Raum': 'Innenraum- oder Architekturansicht',
            'Natur & Landschaft': 'Landschafts- und Naturmotiv',
            'Event & Konferenz': 'Veranstaltungsszene',
            'Sonstiges': 'Fotografisches Motiv',
        };
        altParts.push(categorySubjectMap[category] || 'Fotografisches Motiv');
    }
    if (eventName) altParts.push(`bei „${eventName}“`);
    if (location) altParts.push(`in ${location}`);
    const altText = sanitizeAltText(altParts.join(' '));

    return {
        category,
        suggestedTitle: bestTitle,
        caption,
        altText,
        isDecorative: false,
        altContext: category === 'Produkt & Detail' ? 'product' : 'standard',
        tags,
        text: ocrText,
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
                const category = DAM_CATEGORIES.includes(String(data.category || '').trim())
                    ? String(data.category).trim()
                    : 'Sonstiges';
                const rawTags = (Array.isArray(data.tags) ? data.tags : [])
                    .map(t => String(t).trim())
                    .filter(Boolean);
                if (category && !rawTags.includes(category)) {
                    rawTags.unshift(category);
                }
                const caption = String(data.caption || '').trim();
                const suggestedTitle = String(data.suggestedTitle || '').trim();
                const isDecorative = Boolean(data.isDecorative);
                const text = String(data.text || '').trim();
                const rawAlt = String(data.altText || caption || '').trim();
                const altText = isDecorative ? '' : sanitizeAltText(rawAlt);

                if (caption || altText || rawTags.length > 0) {
                    return {
                        category,
                        suggestedTitle,
                        tags: rawTags.slice(0, 12),
                        caption: caption || altText,
                        altText,
                        isDecorative,
                        altContext: isDecorative ? 'decorative' : (category === 'Produkt & Detail' ? 'product' : 'standard'),
                        text,
                    };
                }
            }
        }
    } catch (err) {
        console.info('[Fotissimo DAM] Vision-KI nicht direkt erreichbar, nutze lokale Zonen- & OCR-Analyse:', err?.message);
    }

    // 2. Garantierte DAM-Analyse (Zonen-Erkennung + Browser-OCR + EXIF + GEO + WCAG Alt-Text)
    return buildSmartDamFallback(image, meta);
}
