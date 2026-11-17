function guessImageMime(file) {
  if (file && typeof file.type === 'string' && file.type.startsWith('image/')) {
    return file.type;
  }
  const name = (file && file.name ? file.name : '').toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.heic') || name.endsWith('.heif')) return 'image/heic';
  if (name.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      let result = String(reader.result || '');
      // Samsung S21+ Fix: Falls der Browser 'data:application/octet-stream;base64,...' liefert,
      // korrigieren wir den Header auf den echten Bild-MIME-Typ, damit Browser & Server (sharp) es als Bild erkennen!
      if (result.startsWith('data:') && !result.startsWith('data:image/') && !result.startsWith('data:video/')) {
        const commaIdx = result.indexOf(',');
        if (commaIdx !== -1) {
          const mime = guessImageMime(file);
          result = `data:${mime};base64,${result.slice(commaIdx + 1)}`;
        }
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Datei konnte nicht per FileReader gelesen werden.'));
    reader.readAsDataURL(file);
  });
}

function loadImageFromUrl(url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';

    const timer = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      reject(new Error('Zeitüberschreitung beim Laden des Bildes.'));
    }, timeoutMs);

    img.onload = () => {
      clearTimeout(timer);
      const verify = () => {
        if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
          resolve(img);
        } else {
          reject(new Error('HTMLImageElement hat ungültige Abmessungen (0x0).'));
        }
      };
      if (typeof img.decode === 'function') {
        img.decode().then(verify).catch(verify);
      } else {
        verify();
      }
    };

    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Bild konnte nicht dekodiert werden.'));
    };

    img.src = url;
  });
}

function once(el, event, ms = 15000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Video konnte nicht gelesen werden.')), ms);
    el.addEventListener(event, () => { clearTimeout(t); resolve(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(t); reject(new Error('Video-Format wird vom Browser nicht unterstützt.')); }, { once: true });
  });
}

function encodeCanvas(canvas, quality) {
  try {
    const webp = canvas.toDataURL('image/webp', quality);
    if (webp && webp.startsWith('data:image/webp') && webp.length > 200) {
      return webp;
    }
  } catch {
    // Fallback auf JPEG
  }
  return canvas.toDataURL('image/jpeg', quality);
}

export function draw(source, w, h, max = 1280, quality = 0.85) {
  if (!source) {
    throw new Error('Keine gültige Bildquelle für Canvas.');
  }

  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    if (!source.complete || source.naturalWidth === 0 || source.naturalHeight === 0) {
      throw new Error('HTMLImageElement ist im broken state.');
    }
  }

  const actualW = Number(source?.naturalWidth || source?.videoWidth || source?.width || w || 0);
  const actualH = Number(source?.naturalHeight || source?.videoHeight || source?.height || h || 0);

  if (actualW <= 0 || actualH <= 0) {
    throw new Error('Bildquelle hat keine gültigen Abmessungen.');
  }

  const scale = Math.min(1, max / Math.max(actualW, actualH, 1));
  const targetW = Math.max(1, Math.round(actualW * scale));
  const targetH = Math.max(1, Math.round(actualH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas-Kontext nicht verfügbar.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  const encoded = encodeCanvas(canvas, quality);
  canvas.width = 1;
  canvas.height = 1;
  return encoded;
}

function createVideoFallbackThumb(file, max = 800, quality = 0.85) {
  const canvas = document.createElement('canvas');
  canvas.width = max;
  canvas.height = Math.round(max * 0.75);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const ext = (file && file.name && file.name.includes('.'))
    ? file.name.split('.').pop().toUpperCase().slice(0, 6)
    : 'VIDEO';

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ext, canvas.width / 2, canvas.height / 2 - 20);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '20px sans-serif';
  const shortName = (file && file.name) ? file.name.slice(0, 32) : 'Video';
  ctx.fillText(shortName, canvas.width / 2, canvas.height / 2 + 30);

  const thumb = encodeCanvas(canvas, quality);
  return {
    thumb,
    dataUrl: thumb,
    width: canvas.width,
    height: canvas.height,
    ratio: canvas.width / canvas.height,
    fallback: true,
  };
}

export async function imageThumb(file, max = 1280, quality = 0.85) {
  // Stufe 1: createImageBitmap (schnellster Pfad, wenn vom Smartphone unterstützt)
  if (file && typeof createImageBitmap === 'function') {
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(file);
      const w = bitmap.width || 0;
      const h = bitmap.height || 0;
      if (w > 0 && h > 0) {
        const thumb = draw(bitmap, w, h, max, quality);
        if (typeof bitmap.close === 'function') bitmap.close();
        if (thumb && thumb.startsWith('data:image/')) {
          return { thumb, dataUrl: thumb, width: w, height: h, ratio: w / h, fallback: false };
        }
      } else if (typeof bitmap.close === 'function') {
        bitmap.close();
      }
    } catch {
      if (bitmap && typeof bitmap.close === 'function') {
        try { bitmap.close(); } catch {}
      }
    }
  }

  // Stufe 2: Echte DataURL lesen (mit automatischer MIME-Korrektur für Samsung S21+)
  let rawDataUrl = '';
  try {
    rawDataUrl = await readFileAsDataUrl(file);
  } catch {
    rawDataUrl = '';
  }

  if (rawDataUrl && rawDataUrl.startsWith('data:image/')) {
    try {
      const img = await loadImageFromUrl(rawDataUrl);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const thumb = draw(img, w, h, max, quality);
      if (thumb && thumb.startsWith('data:image/')) {
        return { thumb, dataUrl: thumb, width: w, height: h, ratio: w / h, fallback: false };
      }
    } catch {
      // WICHTIG: Kein künstliches "JPG"-Platzhalterbild erzeugen!
      // Wir geben die echte Bild-DataURL zurück, damit der Server (sharp) auf dem VPS das echte Foto verarbeitet!
      return { thumb: rawDataUrl, dataUrl: rawDataUrl, width: 1280, height: 960, ratio: 4 / 3, fallback: false };
    }
  }

  // Stufe 3: Falls selbst DataURL einen Sonder-Header hatte, trotzdem Rohdaten an Server geben statt "JPG"-Schild
  if (rawDataUrl) {
    return { thumb: rawDataUrl, dataUrl: rawDataUrl, width: 1280, height: 960, ratio: 4 / 3, fallback: false };
  }

  throw new Error('Bilddatei konnte auf diesem Gerät nicht gelesen werden.');
}

export async function probeVideo(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.preload = 'metadata';
  v.muted = true;
  v.src = url;
  try {
    await once(v, 'loadedmetadata');
    return { duration: Number.isFinite(v.duration) ? v.duration : 0, width: v.videoWidth || 1280, height: v.videoHeight || 720 };
  } catch {
    return { duration: 0, width: 1280, height: 720 };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function videoPoster(file, max = 1280, quality = 0.85) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  try {
    await once(v, 'loadeddata');
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    v.currentTime = Math.min(1, duration / 2 || 0.1);
    await once(v, 'seeked');
    const w = v.videoWidth || 1280;
    const h = v.videoHeight || 720;
    const thumb = draw(v, w, h, max, quality);
    return { thumb, dataUrl: thumb, width: w, height: h, ratio: w / h, duration };
  } catch (err) {
    console.warn('[Fotissimo] Video-Poster fehlgeschlagen, nutze Video-Platzhalter:', file && file.name, err);
    return { ...createVideoFallbackThumb(file, 800, quality), duration: 0 };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export default {
  readFileAsDataUrl,
  draw,
  imageThumb,
  probeVideo,
  videoPoster,
};
