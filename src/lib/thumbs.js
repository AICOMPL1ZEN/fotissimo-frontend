function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error || new Error('FileReader-Fehler'));
        reader.readAsDataURL(blob);
    });
}

export function draw(source, maxDim = 720, quality = 0.82) {
    if (!source) {
        throw new Error('Keine Bildquelle übergeben');
    }

    // Schutz gegen HTMLImageElement im 'broken' oder unvollständigen Status
    if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
        if (!source.complete || source.naturalWidth === 0 || source.naturalHeight === 0) {
            throw new Error('HTMLImageElement ist noch nicht dekodiert oder im broken state');
        }
    }

    const srcW = Number(source?.naturalWidth || source?.videoWidth || source?.width || 0);
    const srcH = Number(source?.naturalHeight || source?.videoHeight || source?.height || 0);

    if (!srcW || !srcH) {
        throw new Error('Bildquelle hat keine gültigen Abmessungen');
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('2D-Canvas-Kontext nicht verfügbar');
    }

    ctx.drawImage(source, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return {
        dataUrl,
        thumb: dataUrl,
        width: srcW,
        height: srcH,
        thumbWidth: width,
        thumbHeight: height,
        ratio: srcW / srcH,
    };
}

export async function imageThumb(file, maxDim = 720, quality = 0.82) {
    if (!file) {
        return { dataUrl: '', thumb: '', width: 0, height: 0, ratio: 1 };
    }

    // 1. Moderner, robuster Weg via createImageBitmap (Hardware-beschleunigt auf Android Chrome / S21+)
    if (typeof createImageBitmap === 'function') {
        let bitmap = null;
        try {
            bitmap = await createImageBitmap(file);
            const res = draw(bitmap, maxDim, quality);
            if (typeof bitmap.close === 'function') bitmap.close();
            return res;
        } catch (bitmapErr) {
            if (bitmap && typeof bitmap.close === 'function') {
                try { bitmap.close(); } catch {}
            }
            console.warn('[thumbs] createImageBitmap Fallback aktiv:', bitmapErr?.message);
        }
    }

    // 2. Klassischer Weg über ObjectURL + explizites img.decode() (verhindert 'broken state' bei drawImage)
    let objectUrl = '';
    try {
        objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.decoding = 'async';

        await new Promise((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Bild konnte im Browser nicht geladen werden'));
            img.src = objectUrl;
        });

        if (typeof img.decode === 'function') {
            try {
                await img.decode();
            } catch {
                // Falls decode() fehlschlägt, prüft der nächste Schritt naturalWidth/complete
            }
        }

        if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
            const res = draw(img, maxDim, quality);
            URL.revokeObjectURL(objectUrl);
            return res;
        }
        URL.revokeObjectURL(objectUrl);
    } catch (imgErr) {
        if (objectUrl) {
            try { URL.revokeObjectURL(objectUrl); } catch {}
        }
        console.warn('[thumbs] HTMLImageElement Fallback aktiv:', imgErr?.message);
    }

    // 3. Notfall-Fallback: Originaldatei an Server übergeben (Server generiert 1280px WebP per sharp)
    try {
        const fallbackUrl = await blobToDataUrl(file);
        return {
            dataUrl: fallbackUrl,
            thumb: fallbackUrl,
            width: 1280,
            height: 960,
            thumbWidth: 1280,
            thumbHeight: 960,
            ratio: 4 / 3,
        };
    } catch {
        return { dataUrl: '', thumb: '', width: 0, height: 0, ratio: 1 };
    }
}

export async function videoPoster(file, maxDim = 720, quality = 0.8) {
    if (!file) {
        return { dataUrl: '', thumb: '', width: 0, height: 0, duration: 0, ratio: 16 / 9 };
    }

    return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.muted = true;
        video.playsInline = true;

        let settled = false;
        const finish = (payload) => {
            if (settled) return;
            settled = true;
            try {
                URL.revokeObjectURL(url);
            } catch {}
            resolve(payload);
        };

        const timer = setTimeout(() => {
            finish({ dataUrl: '', thumb: '', width: 1280, height: 720, duration: 0, ratio: 16 / 9 });
        }, 8000);

        video.onloadedmetadata = () => {
            const target = Math.min(1, Math.max(0.1, (video.duration || 0) * 0.1));
            try {
                video.currentTime = target;
            } catch {
                clearTimeout(timer);
                try {
                    const out = draw(video, maxDim, quality);
                    finish({ ...out, duration: Number(video.duration) || 0 });
                } catch {
                    finish({ dataUrl: '', thumb: '', width: video.videoWidth || 1280, height: video.videoHeight || 720, duration: Number(video.duration) || 0, ratio: 16 / 9 });
                }
            }
        };

        video.onseeked = () => {
            clearTimeout(timer);
            try {
                const out = draw(video, maxDim, quality);
                finish({ ...out, duration: Number(video.duration) || 0 });
            } catch {
                finish({ dataUrl: '', thumb: '', width: video.videoWidth || 1280, height: video.videoHeight || 720, duration: Number(video.duration) || 0, ratio: 16 / 9 });
            }
        };

        video.onerror = () => {
            clearTimeout(timer);
            finish({ dataUrl: '', thumb: '', width: 1280, height: 720, duration: 0, ratio: 16 / 9 });
        };

        video.src = url;
    });
}

export default {
    draw,
    imageThumb,
    videoPoster,
};
