export const SOURCE = 'Fotissimo';
export const LEGACY_SOURCES = ['Fotissimo', 'Aperture'];

export const DEFAULT_ORG = { name: 'AI COMPL1ZEN', accent: 'navy' };

export const ACCENTS = [
    { id: 'navy', label: 'Navy', hex: '#1E3A5F', light: '213 52% 25%', dark: '213 55% 70%' },
    { id: 'slate', label: 'Schiefer', hex: '#475569', light: '215 19% 35%', dark: '215 20% 72%' },
    { id: 'green', label: 'Grün', hex: '#16A34A', light: '142 76% 28%', dark: '142 60% 55%' },
    { id: 'ink', label: 'Tinte', hex: '#0F172A', light: '222 47% 11%', dark: '210 40% 92%' },
];

export const CLOUD_TOTAL_GB = 1; // Testphase: 1 GB Kontingent-Anzeige (Server-Enforcement folgt spaeter)
export const FILE_MAX_BYTES = 25 * 1024 * 1024;
export const VIDEO_MAX_SECONDS = 120;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export const FIELD_LABELS = {
    title: 'Titel',
    place: 'Ort',
    people: 'Personen',
    tags: 'Tags',
    aiCaption: 'Beschreibung',
};
