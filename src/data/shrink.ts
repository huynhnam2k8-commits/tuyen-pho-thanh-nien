/** Vẽ lại qua canvas: nhỏ hơn, và mất luôn EXIF cùng tọa độ GPS. Trả về mỗi cỡ một ảnh. */
export async function shrink(file: Blob, sides: number[]): Promise<Blob[]> {
  const bmp = await decode(file);
  const out: Blob[] = [];
  for (const side of sides) out.push(await encode(bmp, side, side > 400 ? 250_000 : 20_000));
  return out;
}
async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) {
    if (typeof Image === 'undefined') throw e;
    const img = new Image(), url = URL.createObjectURL(file);
    img.src = url;
    try { await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
  }
}
async function encode(src: ImageBitmap | HTMLImageElement, side: number, target: number): Promise<Blob> {
  const k = Math.min(1, side / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
  const c = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = 'white'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
  const save = (type: string, quality: number): Promise<Blob | null> => ('convertToBlob' in c ? c.convertToBlob({ type, quality }) : new Promise((r) => c.toBlob(r, type, quality)));
  let best: Blob | null = null;
  for (const q of [0.82, 0.68, 0.52, 0.38]) {
    let b = await save('image/webp', q);
    if (b?.type !== 'image/webp') b = await save('image/jpeg', q);   // Safari cũ không xuất được WebP
    best = b ?? best;
    if (best && best.size <= target) break;
  }
  if (!best) throw new Error('canvas');
  return best;
}
