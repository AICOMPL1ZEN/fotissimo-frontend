function loadImageFromUrl(url, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      reject(new Error('Zeitüberschreitung beim Laden des Bildes.'));
    }, timeoutMs);

    img.onload = () => {
      clearTimeout(timer);
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img)).catch(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Bild konnte nicht über URL geladen werden.'));
    };
    img.src = url;
  });
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Datei konnte nicht per FileReader gelesen werden.'));
    reader.readAsDataURL(file);
  });
}

function once(el, event, ms = 15000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Video konnte nicht gelesen werden.')), ms);
    el.addEventListener(
      event,
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true }
    );
    el.addEventListener(
      'error',
      () => {
        clearTimeout(t);
        reject(new Error('Video-Format wird vom Browser nicht unterstützt.'));
      },
      { once: true }
    );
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
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    if (!source.complete || (source.naturalWidth || 0) <= 0 || (source.naturalHeight || 0) <= 0) {
      throw new Error('Bildquelle ist noch nicht vollständig dekodiert.');
    }
  }

  const safeW = Number(w) > 0 ? Number(w) : 1280;
  const safeH = Number(h) > 0 ? Number(h) : 960;
  const scale = Math.min(1, max / Math.max(safeW, safeH, 1));
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas-Kontext nicht verfügbar.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);

  try {
    ctx.drawImage(source, 0, 0, targetW, targetH);
  } catch (err) {
    canvas.width = 1;
    canvas.height = 1;
    throw err;
  }

  const encoded = encodeCanvas(canvas, quality);
  canvas.width = 1;
  canvas.height = 1;
  return encoded;
}

function createFallbackThumb(file, max = 800, quality = 0.85) {
  const canvas = document.createElement('canvas');
  canvas.width = max;
  canvas.height = Math.round(max * 0.75);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const ext =
    file && file.name && file.name.includes('.')
      ? file.name.split('.').pop().toUpperCase().slice(0, 6)
      : 'BILD';

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ext, canvas.width / 2, canvas.height / 2 - 20);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '20px sans-serif';
  const shortName = file && file.name ? file.name.slice(0, 32) : 'Vorschau';
  ctx.fillText(shortName, canvas.width / 2, canvas.height / 2 + 30);

  const encoded = encodeCanvas(canvas, quality);
  canvas.width = 1;
  canvas.height = 1;

  return {
    thumb: encoded,
    width: max,
    height: Math.round(max * 0.75),
    fallback: true,
  };
}

export async function imageThumb(file, max = 1280, quality = 0.85, existingUrl = null) {
  // Stufe 1: createImageBitmap (stabilste Hardware-Dekodierung auf Android Chrome)
  if (typeof createImageBitmap === 'function') {
    try {
      let bitmap;
      try {
        bitmap = await createImageBitmap(file, {
          resizeWidth: max,
          resizeQuality: 'high',
        });
      } catch {
        bitmap = await createImageBitmap(file);
      }
      try {
        const w = bitmap.width || 1280;
        const h = bitmap.height || 960;
        const thumb = draw(bitmap, w, h, max, quality);
        if (thumb && thumb.startsWith('data:image/')) {
          return { thumb, width: w, height: h, fallback: false };
        }
      } finally {
        if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      }
    } catch {
      // Weiter zu Stufe 2
    }
  }

  // Stufe 2: FileReader DataURL -> Image -> Canvas (unabhängig von flüchtigen Android blob:-URLs)
  try {
    const rawDataUrl = await readFileAsDataUrl(file);
    if (rawDataUrl && rawDataUrl.startsWith('data:image/')) {
      try {
        const img = await loadImageFromUrl(rawDataUrl);
        const w = img.naturalWidth || img.width || 1280;
        const h = img.naturalHeight || img.height || 960;
        const thumb = draw(img, w, h, max, quality);
        if (thumb && thumb.startsWith('data:image/')) {
          return { thumb, width: w, height: h, fallback: false };
        }
      } catch {
        // Wenn das Canvas-Zeichnen scheitert, direkt die echte Bild-DataURL nutzen (kein blauer "JPG"-Kasten!)
        return { thumb: rawDataUrl, width: 1280, height: 960, fallback: false };
      }
    }
  } catch {
    // Weiter zu Stufe 3
  }

  // Stufe 3: Vorhandene oder neue Object-URL
  try {
    const objectUrl = existingUrl || URL.createObjectURL(file);
    const shouldRevoke = !existingUrl;
    try {
      const img = await loadImageFromUrl(objectUrl);
      const w = img.naturalWidth || img.width || 1280;
      const h = img.naturalHeight || img.height || 960;
      const thumb = draw(img, w, h, max, quality);
      if (shouldRevoke) setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      return { thumb, width: w, height: h, fallback: false };
    } catch (err) {
      if (shouldRevoke) URL.revokeObjectURL(objectUrl);
      throw err;
    }
  } catch {
    // Letzter Notanker
  }

  return createFallbackThumb(file, 800, quality);
}

export async function probeVideo(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.preload = 'metadata';
  v.muted = true;
  v.src = url;
  try {
    await once(v, 'loadedmetadata');
    return {
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      width: v.videoWidth || 1280,
      height: v.videoHeight || 720,
    };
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
    return {
      thumb: draw(v, v.videoWidth, v.videoHeight, max, quality),
      width: v.videoWidth || 1280,
      height: v.videoHeight || 720,
      duration,
      fallback: false,
    };
  } catch (err) {
    console.warn('[Fotissimo] Video-Poster fehlgeschlagen, nutze Platzhalter:', file && file.name, err);
    return { ...createFallbackThumb(file, 800, quality), duration: 0 };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
