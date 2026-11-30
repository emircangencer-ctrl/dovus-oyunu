/**
 * Görüntü yükleme: dosya ağdan alınır, ana iş parçacığını bekletmeden çözülür (createImageBitmap) ve ekran kartına
 * hazır biçimde (ön-çarpımlı alfa, renk dönüştürmesiz) döner. Desteklenmeyen tarayıcıda <img>'ye düşer.
 */
export async function loadBitmap(url: string, opts: { mask?: boolean } = {}): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      return await createImageBitmap(blob, {
        premultiplyAlpha: opts.mask ? 'none' : 'premultiply',
        colorSpaceConversion: 'none',
      });
    } catch {
      // aşağıdaki yola düş
    }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Görsel yüklenemedi: ${url}`));
    img.src = url;
  });
}
