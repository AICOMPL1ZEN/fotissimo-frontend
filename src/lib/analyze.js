import { ai } from './ai-client.js';

const PROMPT = `Analysiere dieses Bild für eine Fotogalerie. Antworte ausschließlich mit JSON in der Form {"tags": [], "caption": "", "text": ""}.
- tags: bis zu 12 kurze deutsche Schlagwörter (Motiv, Art des Ortes, Objekte, Stimmung, Farben).
- caption: ein sachlicher deutscher Satz, der das Bild beschreibt.
- text: im Bild lesbarer Text wörtlich, sonst leerer String.
Benenne oder identifiziere niemals Personen. Keine Vermutungen über Namen, Alter, Herkunft, Gesundheit oder andere persönliche Merkmale. Erfinde nichts, lass Unklares weg.`;

export async function analyzeImage(image) {
    const res = await ai.vision(image, PROMPT, { detail: 'low' });
    const match = String(res?.content || '').match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Die KI-Antwort enthielt kein auswertbares Ergebnis.');
    const data = JSON.parse(match[0]);
    return {
        tags: (Array.isArray(data.tags) ? data.tags : []).map(t => String(t).trim()).filter(Boolean).slice(0, 12),
        caption: String(data.caption || '').trim(),
        text: String(data.text || '').trim(),
    };
}
