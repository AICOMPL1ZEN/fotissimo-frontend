function loadImage(url) {
    return new Promise((resolve, reject) => {
        const img = new Image();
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

function draw(source, w, h, max, quality) {
    const scale = Math.min(1, max / Math.max(w, h, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
}

export async function imageThumb(file, max = 400, quality = 0.55) {
    const url = URL.createObjectURL(file);
    try {
        const img = await loadImage(url);
        return { thumb: draw(img, img.naturalWidth, img.naturalHeight, max, quality), width: img.naturalWidth, height: img.naturalHeight };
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
    } finally {
        URL.revokeObjectURL(url);
    }
}

export async function videoPoster(file, max = 400, quality = 0.55) {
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
    } finally {
        URL.revokeObjectURL(url);
    }
}