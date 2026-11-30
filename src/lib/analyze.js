import { ai } from './ai-client.js';

export const DAM_CATEGORIES = [
    'Natur & Landschaft',
    'Produkt & Detail',
    'Porträt & Menschen',
    'Team & Kultur',
    'Architektur & Raum',
    'Präsentation & Folie',
    'Dokument & Screenshot',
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
- category: genau EINE passende Kategorie aus: ${DAM_CATEGORIES.join(', ')}.
- suggestedTitle: kurzer, prägnanter deutscher Titel (2 bis 6 Wörter).
- caption: ein präziser, sachlicher deutscher Beschreibungssatz für das Archiv.
- altText: ein barrierefreier Alternativtext für Screenreader nach WCAG 2.2 (max. 140 Zeichen, direkt das Motiv beschreiben, KEINE Einleitung wie "Bild von" oder "Foto von", keine Kameradaten).
- isDecorative: true NUR bei reinen Schmuckgrafiken ohne Informationsgehalt, sonst false.
- tags: 6 bis 12 kurze deutsche Schlagwörter.
- text: im Bild lesbarer Text wörtlich, sonst "".`;

const VISION_TIMEOUT_MS = 45000;

/**
 * Prüft, ob ein Dateiname oder Titel nur ein generischer Kamera-/Smartphone-Zähler ist (z. B. "1000013769", "IMG_4021").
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
 * Analysiert Bildaufbau, Farbverteilung, Natur-/Wald-/Holz-Muster, Produkt-Freisteller
 * und echte UI-Screenshots über ein 64x64 Canvas.
 */
async function inspectVisualCharacteristics(imageDataUrl) {
    const fallback = {
        mood: 'Natürliches Licht',
        colorTag: '',
        orientation: 'Querformat',
        width: 1280,
        height: 960,
        isWhiteBackdropProduct: false,
        isTrueUiScreenshot: false,
        isNatureOrForestScene: false,
        hasWoodOrPathTones: false,
        isSlideOrDocPattern: false,
        hasSkyGroundPattern: false,
        hasSkinToneCenter: false,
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
                const isMobileAspect = ratio >= 0.41 && ratio <= 0.53;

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
                let greenVegetationCount = 0;
                let woodEarthCount = 0;
                let flatUiPixelCount = 0;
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

                        // Horizontale Kontrastkanten & identische Nachbarpixel (UI-Flächen)
                        if (x > 0) {
                            const prevIdx = (y * size + (x - 1)) * 4;
                            const pr = data[prevIdx], pg = data[prevIdx + 1], pb = data[prevIdx + 2];
                            const prevLum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
                            if (Math.abs(lum - prevLum) > 65) sharpEdges++;
                            if (Math.abs(r - pr) <= 2 && Math.abs(g - pg) <= 2 && Math.abs(b - pb) <= 2) {
                                flatUiPixelCount++;
                            }
                        }

                        // Vegetation / Wald / Blätter (Grün dominiert über Rot und Blau)
                        if (g > r + 6 && g > b + 10 && lum > 25 && lum < 215 && sat > 0.12) {
                            greenVegetationCount++;
                        }

                        // Holz / Weg / Rinde / warme Erdtöne (Rot > Grün > Blau bei mittlerer Sättigung)
                        if (r > g + 8 && g > b + 6 && lum >= 45 && lum <= 185 && sat >= 0.14 && sat <= 0.62) {
                            woodEarthCount++;
                        }

                        // Äußerer Seitenrahmen (für Produkt-Freisteller vor hellem Hintergrund)
                        const isSideBorder = y >= 8 && y <= 55 && (x <= 9 || x >= 54);
                        if (isSideBorder) {
                            borderTotal++;
                            if (lum > 224 && sat < 0.14) borderWhiteCount++;
                        }

                        // Bildzentrum (Objekt- / Porträtbereich)
                        const isCenter = x >= 15 && x <= 48 && y >= 14 && y <= 49;
                        if (isCenter) {
                            centerTotal++;
                            if (sat > 0.20 || lum < 195) centerColoredCount++;
                            if (r > 105 && g > 55 && b > 35 && r > g && g > b && (r - g) >= 14 && (r - g) <= 55 && sat >= 0.18 && sat <= 0.58 && lum >= 95) {
                                centerSkinCount++;
                            }
                        }

                        // Oberes Drittel (Himmel)
                        if (y < 20) {
                            topTotal++;
                            if (b > r + 14 && b > 130 && lum > 115) topSkyCount++;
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
                const greenRatio = greenVegetationCount / count;
                const woodEarthRatio = woodEarthCount / count;
                const flatUiRatio = flatUiPixelCount / count;
                const edgeDensity = sharpEdges / count;

                // 1. Produkt-Freisteller (heller, cleaner Rand + farbiges Objekt in der Mitte, z. B. EDEKA-Becher)
                const isWhiteBackdropProduct = borderWhiteRatio > 0.58 && centerColoredRatio > 0.20;

                // 2. Natur-, Wald- oder Parkaufnahme (deutlicher Grünanteil oder Kombination aus Grün + Holz/Erde/Himmel)
                const isNatureOrForestScene = !isWhiteBackdropProduct && (
                    greenRatio >= 0.14 ||
                    (greenRatio >= 0.08 && (woodEarthRatio >= 0.12 || skyRatio >= 0.25))
                );
                const hasWoodOrPathTones = woodEarthRatio >= 0.14;
                const hasSkyGroundPattern = skyRatio > 0.30 && (greenRatio > 0.10 || woodEarthRatio > 0.10);

                // 3. Echter App-/UI-Screenshot (nur wenn einfarbige UI-Flächen dominieren und KEIN Naturfoto vorliegt)
                const isTrueUiScreenshot = !isWhiteBackdropProduct && !isNatureOrForestScene && isMobileAspect && flatUiRatio > 0.38;

                // 4. Präsentationsfolie / Dokument
                const isSlideOrDocPattern = !isWhiteBackdropProduct && !isNatureOrForestScene && edgeDensity > 0.10 && flatUiRatio > 0.35;

                // 5. Porträt-Indikator (nur wenn kein Wald/Holz dominiert)
                const hasSkinToneCenter = !isWhiteBackdropProduct && !isNatureOrForestScene && centerSkinRatio > 0.26 && borderWhiteRatio < 0.55;

                const mood = isWhiteBackdropProduct
                    ? 'Freisteller / Studiohintergrund'
                    : avgLum > 180
                        ? 'Hell & Freundlich'
                        : avgLum < 75
                            ? 'Wald- / Abendstimmung'
                            : 'Natürliches Licht';

                let colorTag = '';
                if (greenRatio >= 0.12 || (avgG > avgR + 10 && avgG > avgB + 10)) colorTag = 'Grüntöne / Natur';
                else if (avgB > avgR + 20 && avgB > 100) colorTag = 'Blau- & Kühltöne';
                else if (woodEarthRatio >= 0.15 || (avgR > avgB + 24 && avgR > 105)) colorTag = 'Warme Holz- & Erdtöne';

                resolve({
                    mood,
                    colorTag,
                    orientation,
                    width: w,
                    height: h,
                    isWhiteBackdropProduct,
                    isTrueUiScreenshot,
                    isNatureOrForestScene,
                    hasWoodOrPathTones,
                    isSlideOrDocPattern,
                    hasSkyGroundPattern,
                    hasSkinToneCenter,
                    isMobileAspect,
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
 * Führt bei Produktbildern, Folien oder UI-Screenshots eine clientseitige OCR über Tesseract.js durch.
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
                new Promise((_, rej) => setTimeout(() => rej(new Error('OCR Script Timeout')), 10000)),
            ]);
        }
        if (!window.Tesseract) return '';

        const result = await Promise.race([
            window.Tesseract.recognize(imageDataUrl, 'deu'),
            new Promise((_, rej) => setTimeout(() => rej(new Error('OCR Recognize Timeout')), 14000)),
        ]);

        const rawLines = (result?.data?.lines || [])
            .filter(l => (l.confidence || 0) >= 55)
            .map(l => String(l.text || '').replace(/\[|•_~«»„“"']/g, ' ').replace(/\s+/g, ' ').trim())
            .filter(line => {
                if (line.length < 3) return false;
                // Ignoriere Smartphone-Sperrbildschirm- & Statusleisten-Texte (Uhrzeit, Datum, Netzbetreiber)
                if (/^\d{1,2}:\d{2}(\s|$)/.test(line)) return false;
                if (/^(mo|di|mi|do|fr|sa|so)\.,?\s*\d{1,2}\.\s*[a-zäöü]+/i.test(line)) return false;
                if (/fraenk|telekom|vodafone|o2\s*-?\s*de|5g|lte|wlan/i.test(line)) return false;
                if (/^(<\s*)?(sortiment|zurück|menü|startseite|teilen|schließen)$/i.test(line)) return false;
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
    if (/vegan|creme|bio|zutaten|geschmack|genuss|edeka|rewe|aldi|lidl|gramm|ml|stück|packung|flasche|becher|produkt|preis|herzstücke|€/.test(lowerAll)) {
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

    // OCR nur ausführen, wenn es KEIN reines Natur-/Waldbild ist, sondern Produkt, Folie oder UI-Screenshot
    let ocrText = String(meta.text || '').trim();
    if (!ocrText && !visual.isNatureOrForestScene && (visual.isWhiteBackdropProduct || visual.isTrueUiScreenshot || visual.isSlideOrDocPattern)) {
        ocrText = await extractTextViaBrowserOcr(image);
    }
    const { ocrTags, suggestedTitle: ocrTitle, detectedCategory } = parseOcrInsights(ocrText);

    // Kategorie nach echtem Bildinhalt bestimmen
    let category = 'Sonstiges';
    const lowerContext = `${hasReadableFilename ? rawFilename : ''} ${eventName} ${location} ${ocrText}`.toLowerCase();

    if (detectedCategory) {
        category = detectedCategory;
    } else if (visual.isWhiteBackdropProduct || /produkt|verpackung|becher|flasche|packung|artikel|shop|merch/.test(lowerContext)) {
        category = 'Produkt & Detail';
    } else if (visual.isNatureOrForestScene || visual.hasSkyGroundPattern || /natur|wald|baum|bäume|holzweg|steg|pfad|park|see|berg|landschaft|outdoor|garten|pflanze/.test(lowerContext)) {
        category = 'Natur & Landschaft';
    } else if (visual.isSlideOrDocPattern || /folie|slide|chart|diagramm|präsentation/.test(lowerContext)) {
        category = visual.orientation === 'Querformat' ? 'Präsentation & Folie' : 'Dokument & Screenshot';
    } else if (visual.isTrueUiScreenshot || /screenshot|bildschirmfoto|app|interface/.test(lowerContext)) {
        category = 'Dokument & Screenshot';
    } else if (/bühne|keynote|barcamp|meetup|konferenz|workshop|publikum|vortrag|event|messe/.test(lowerContext) || Boolean(eventName)) {
        category = 'Event & Konferenz';
    } else if (/team|gruppe|community|netzwerk|kollegen|mitarbeiter/.test(lowerContext)) {
        category = 'Team & Kultur';
    } else if (visual.hasSkinToneCenter || /portrait|porträt|profil|headshot|person/.test(lowerContext)) {
        category = 'Porträt & Menschen';
    } else if (/gebäude|architektur|raum|office|büro|fassade|innenraum/.test(lowerContext) || hasCameraExif) {
        category = 'Architektur & Raum';
    }

    // Schlagwörter passend zum erkannten Motiv zusammenstellen
    const tagSet = new Set();
    tagSet.add(category);

    if (category === 'Natur & Landschaft') {
        if (visual.isNatureOrForestScene) tagSet.add('Wald & Bäume');
        if (visual.hasWoodOrPathTones) tagSet.add('Holzweg / Naturpfad');
        tagSet.add('Außenaufnahme');
    }
    if (visual.isWhiteBackdropProduct) {
        tagSet.add('Freisteller');
        tagSet.add('Produktaufnahme');
    }
    if (visual.isTrueUiScreenshot) {
        tagSet.add('Smartphone-Screenshot');
    }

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

    // Sinnvollen Titel vorschlagen, falls bisher nur eine Nummer wie "1000013769" oder "1000012194" dasteht
    let bestTitle = ocrTitle || (hasReadableFilename ? rawFilename : '');
    if (!bestTitle) {
        if (category === 'Natur & Landschaft' && visual.isNatureOrForestScene && visual.hasWoodOrPathTones) {
            bestTitle = 'Waldweg & Holzsteg im Grünen';
        } else if (category === 'Natur & Landschaft' && visual.isNatureOrForestScene) {
            bestTitle = 'Wald- und Naturaufnahme';
        } else if (category === 'Produkt & Detail' && visual.isWhiteBackdropProduct) {
            bestTitle = 'Freigestellte Produktansicht';
        }
    }

    // 1. Archiv-Caption (für das DAM)
    const captionParts = [];
    if (category === 'Natur & Landschaft' && visual.isNatureOrForestScene && visual.hasWoodOrPathTones) {
        captionParts.push(`Natur- und Waldaufnahme mit hölzernem Steg oder Weg durch grünen Baumbestand (${visual.orientation})`);
    } else if (category === 'Natur & Landschaft' && visual.isNatureOrForestScene) {
        captionParts.push(`Natur- und Landschaftsaufnahme im Grünen (${visual.orientation})`);
    } else if (bestTitle) {
        captionParts.push(`${category}: ${bestTitle}`);
    } else if (visual.isWhiteBackdropProduct) {
        captionParts.push(`Freigestellte Produkt- und Objektansicht vor hellem Hintergrund (${visual.orientation})`);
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
    if (category === 'Natur & Landschaft' && visual.isNatureOrForestScene && visual.hasWoodOrPathTones) {
        altParts.push('Geschwungener Holzsteg durch einen dicht bewachsenen, grünen Wald');
    } else if (category === 'Natur & Landschaft' && visual.isNatureOrForestScene) {
        altParts.push('Grüne Wald- und Naturlandschaft mit dichtem Baumbestand');
    } else if (bestTitle) {
        altParts.push(
            visual.isWhiteBackdropProduct
                ? `Produktansicht: ${bestTitle} vor weißem Hintergrund`
                : bestTitle
        );
    } else {
        const categorySubjectMap = {
            'Natur & Landschaft': 'Landschafts- und Naturmotiv im Freien',
            'Produkt & Detail': visual.isWhiteBackdropProduct
                ? 'Freigestelltes Produkt vor weißem Hintergrund'
                : 'Produkt- und Detailansicht',
            'Dokument & Screenshot': 'Smartphone-Screenshot einer App- oder Dokumentansicht',
            'Präsentation & Folie': 'Präsentationsfolie mit Text- und Grafikanteil',
            'Porträt & Menschen': 'Porträtaufnahme',
            'Team & Kultur': 'Team- und Gruppenszene',
            'Architektur & Raum': 'Innenraum- oder Architekturansicht',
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

/* ---------------------------------------------------------------------------
 * Hilfsfunktionen für die Vision-Analyse (lokal implementiert)
 * ------------------------------------------------------------------------- */

function withTimeout(fn, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            const err = new Error('Vision-Analyse hat das Zeitlimit überschritten');
            err.code = 'VISION_TIMEOUT';
            reject(err);
        }, ms);
        Promise.resolve()
            .then(() => fn())
            .then((value) => {
                clearTimeout(timer);
                resolve(value);
            })
            .catch((err) => {
                clearTimeout(timer);
                reject(err);
            });
    });
}

function singleLine(value = '') {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normalizeTags(tags) {
    if (!Array.isArray(tags)) return [];
    return tags.map(t => singleLine(t)).filter(Boolean);
}

function normalizeFotissimoMeta(meta = {}) {
    return {
        ...meta,
        exif: meta.exif || {},
        tags: Array.isArray(meta.tags) ? meta.tags : [],
    };
}

function isExplicitlyDecorative(record) {
    return Boolean(record.isDecorative);
}

function readExistingTitle(record) {
    return singleLine(record.title || record.suggestedTitle || record.filename || '');
}

function readOcrText(record) {
    return singleLine(record.text || record.ocrText || '');
}

function preferredContext(record, category, decorative) {
    if (decorative) return 'decorative';
    if (ALT_TEXT_CONTEXTS.some(c => c.id === record.altContext)) return record.altContext;
    return category === 'Produkt & Detail' ? 'product' : 'standard';
}

function parseVisionResponse(response) {
    let data = {};
    if (response && typeof response === 'object' && typeof response.text !== 'string') {
        data = response;
    } else {
        const raw = typeof response === 'object' ? String(response.text ?? '') : String(response ?? '');
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
            try {
                data = JSON.parse(match[0]);
            } catch {
                data = {};
            }
        }
    }

    const pick = (v) => (typeof v === 'string' ? v.trim() : '');
    return {
        category: pick(data.category),
        suggestedTitle: pick(data.suggestedTitle),
        caption: pick(data.caption),
        altText: pick(data.altText),
        isDecorative: Boolean(data.isDecorative),
        tags: normalizeTags(data.tags),
        text: pick(data.text),
    };
}

async function buildMetadataFallback(record, errorCode, image) {
    // Nutzt die intelligente Heuristik, wenn ein Bild vorliegt;
    // sonst bleibt der Datensatz unverändert erhalten.
    if (typeof image === 'string' && image.trim()) {
        const smart = await buildSmartDamFallback(image, record);
        return {
            ...smart,
            analysisSource: 'fallback',
            analysisStatus: errorCode || 'FALLBACK',
            analysisError: '',
            needsReview: true,
        };
    }

    return {
        category: singleLine(record.category) || 'Sonstiges',
        suggestedTitle: readExistingTitle(record),
        caption: singleLine(record.caption),
        altText: sanitizeAltText(record.altText || record.caption || ''),
        isDecorative: isExplicitlyDecorative(record),
        altContext: preferredContext(record, singleLine(record.category) || 'Sonstiges', isExplicitlyDecorative(record)),
        tags: normalizeTags(record.tags),
        text: readOcrText(record),
        analysisSource: 'fallback',
        analysisStatus: errorCode || 'FALLBACK',
        analysisError: errorCode || '',
        needsReview: true,
    };
}

/* ---------------------------------------------------------------------------
 * Öffentliche API
 * ------------------------------------------------------------------------- */

/**
 * Vision-Ergebnisse sind ungeprüfte Vorschläge.
 * Vorhandene Beschreibungen und Kategorien bleiben erhalten.
 *
 * Wichtig: Der Aufrufer muss analysisStatus auswerten.
 */
export async function analyzeImage(image, meta = {}) {
    const record = normalizeFotissimoMeta(meta);

    if (typeof image !== 'string' || !image.trim()) {
        return buildMetadataFallback(record, 'NO_IMAGE', image);
    }

    if (!ai || typeof ai.vision !== 'function') {
        return buildMetadataFallback(record, 'VISION_UNAVAILABLE', image);
    }

    try {
        const response = await withTimeout(
            () => ai.vision(image, PROMPT, { detail: 'high' }),
            VISION_TIMEOUT_MS
        );

        const data = parseVisionResponse(response);

        const decorative = isExplicitlyDecorative(record);
        const existingAlt = sanitizeAltText(record.altText);
        const existingCaption = singleLine(record.caption);
        const existingTitle = readExistingTitle(record);
        const existingText = readOcrText(record);
        const existingTags = normalizeTags(record.tags);

        const existingCategory = singleLine(record.category);
        const hasExistingCategory = DAM_CATEGORIES.includes(existingCategory);

        const category = hasExistingCategory
            ? existingCategory
            : data.category;

        const suggestedAltText = data.altText || data.caption;
        const suggestedCaption = data.caption || data.altText;

        return {
            // Kompatible Felder für bestehende Aufrufer.
            // Bestehende Inhalte werden bevorzugt.
            category,
            suggestedTitle: data.suggestedTitle,
            caption: existingCaption || suggestedCaption,
            altText: existingAlt || suggestedAltText,
            isDecorative: decorative,
            altContext: preferredContext(record, category, decorative),
            tags: existingTags.length ? existingTags : data.tags,
            text: existingText || data.text,

            // Neue Analyse separat dokumentieren.
            suggestedCategory: data.category,
            suggestedCaption,
            suggestedAltText,
            suggestedTags: data.tags,
            suggestedText: data.text,

            analysisSource: 'vision',
            analysisStatus: 'suggested',
            analysisError: '',
            needsReview: true,

            altTextSource: existingAlt ? 'existing' : 'vision',
            preservedAltText: existingAlt,
            preservedTitle: existingTitle,

            // Dekorativ wird niemals automatisch aus dem Bild abgeleitet.
            decorativeSuggestion: false,

            reviewHint:
                'KI-Vorschläge sind inhaltlich ungeprüft. Bestehende Angaben wurden erhalten; Vorschläge am Bild und im Veröffentlichungskontext prüfen.',
        };
    } catch (error) {
        const failureCode = error?.code === 'VISION_TIMEOUT'
            ? 'VISION_TIMEOUT'
            : 'VISION_FAILED';

        console.info(
            '[Fotissimo DAM] Keine verwertbare Vision-Analyse.',
            failureCode
        );

        return buildMetadataFallback(record, failureCode, image);
    }
}
