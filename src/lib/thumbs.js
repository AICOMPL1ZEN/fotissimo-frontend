function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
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
    if (webp && webp.startsWith('data:image/webp')) {
      return webp;
    }
  } catch {
    // Fallback auf JPEG
  }
  return canvas.toDataURL('image/jpeg', quality);
}

function draw(source, w, h, max, quality) {
  const safeW = w || 1280;
  const safeH = h || 960;
  const scale = Math.min(1, max / Math.max(safeW, safeH, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(safeW * scale));
  canvas.height = Math.max(1, Math.round(safeH * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return encodeCanvas(canvas, quality);
}

// Erzeugt ein sauberes Platzhalter-Thumbnail, falls der Browser ein Spezialformat (z.B. HEIC/CMYK/RAW) lokal nicht dekodieren kann
function createFallbackThumb(file, max = 800, quality = 0.85) {
  const canvas = document.createElement('canvas');
  canvas.width = max;
  canvas.height = Math.round(max * 0.75);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const ext = (file && file.name && file.name.includes('.'))
    ? file.name.split('.').pop().toUpperCase().slice(0, 6)
    : 'BILD';

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ext, canvas.width / 2, canvas.height / 2 - 20);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '20px sans-serif';
  const shortName = (file && file.name) ? file.name.slice(0, 32) : 'Vorschau';
  ctx.fillText(shortName, canvas.width / 2, canvas.height / 2 + 30);

  return {
    thumb: encodeCanvas(canvas, quality),
    width: canvas.width,
    height: canvas.height,
    fallback: true,
  };
}

export async function imageThumb(file, max = 1280, quality = 0.85) {
  // 1. Versuch: Moderne createImageBitmap-API (stabiler bei großen Fotos & EXIF-Rotation)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const thumb = draw(bitmap, bitmap.width, bitmap.height, max, quality);
        return { thumb, width: bitmap.width, height: bitmap.height };
      } finally {
        if (typeof bitmap.close === 'function') bitmap.close();
      }
    } catch {
      // Weiter zu Versuch 2
    }
  }

  // 2. Versuch: Klassisches HTMLImageElement über Object-URL
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth || img.width || 1280;
    const h = img.naturalHeight || img.height || 960;
    return { thumb: draw(img, w, h, max, quality), width: w, height: h };
  } catch (err) {
    console.warn('[Fotissimo] Lokale Bildvorschau fehlgeschlagen, nutze Platzhalter für:', file && file.name, err);
    // 3. Versuch: Upload nicht abbrechen, sondern sauberen Platzhalter liefern
    return createFallbackThumb(file, 800, quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function probeVideo(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.preload = 'metadata';
  v.muted = true;
  v.src = url;
  try {
    await once(v, 'loadedmetadata');
    return { duration: Number.isFinite(v.duration) ? v.duration : 0, width: v.videoWidth, height: v.videoHeight };
  } catch {
    return { duration: 0, width: 1280, height: 720 };
  } finally {
    URL.revokeObjectURL(url);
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
    return { thumb: draw(v, v.videoWidth, v.videoHeight, max, quality), width: v.videoWidth, height: v.videoHeight, duration };
  } catch (err) {
    console.warn('[Fotissimo] Video-Poster fehlgeschlagen, nutze Platzhalter:', file && file.name, err);
    return { ...createFallbackThumb(file, 800, quality), duration: 0 };
  } finally {
    URL.revokeObjectURL(url);
  }
}
