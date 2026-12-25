import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { backend, retrying } from './repository';
import type { Bucket } from './backend';
import { AppError } from './errors';
import { shrink } from './shrink';

export interface Photo { path: string; sha256: string; url: string }

/** Thu nhỏ trong Worker nếu máy hỗ trợ OffscreenCanvas, không thì làm trên luồng chính */
function shrinkAway(file: Blob, sides: number[]): Promise<Blob[]> {
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return shrink(file, sides);
  return new Promise<Blob[]>((done, fail) => {
    const w = new Worker(new URL('./shrink.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); if (e.data) done(e.data); else fail(new Error()); };
    w.onerror = () => { w.terminate(); fail(new Error()); };
    w.postMessage({ file, sides });
  }).catch(() => shrink(file, sides));
}
export async function preparePhoto(file: File, maxSide: number): Promise<{ big: Blob; small: Blob; sha256: string }> {
  if (/svg|pdf/i.test(file.type) || /\.(svg|pdf)$/i.test(file.name)) throw new AppError('IMAGE_UNREADABLE');
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());   // băm tệp gốc để phát hiện dùng lại ảnh
  try {
    const [big, small] = await shrinkAway(file, [maxSide, 320]);
    return { big, small, sha256: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('') };
  } catch { throw new AppError('IMAGE_UNREADABLE'); }
}
export const thumbOf = (path: string) => path.replace(/\.(webp|jpg)$/, '_nho.$1');

/* Ảnh chưa tải lên xong nằm trong IndexedDB, đóng web mở lại vẫn còn */
type Saved = { big: Blob; small: Blob; sha256: string; path: string };
const idb = <T,>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T | undefined>((done) => {
  try {
    const o = indexedDB.open('tptn-anh', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('cho');
    o.onerror = () => done(undefined);
    o.onsuccess = () => { const r = run(o.result.transaction('cho', mode).objectStore('cho')); r.onsuccess = () => { done(r.result); o.result.close(); }; r.onerror = () => { done(undefined); o.result.close(); }; };
  } catch { done(undefined); }
});

export interface PhotoSlot { state: 'empty' | 'working' | 'uploading' | 'ready' | 'failed'; percent: number; photo: Photo | null; error: unknown; pick(f: File | undefined): void; retry(): void; clear(): void }

/* Các ô ảnh đang tải trên màn hình */
const going = new Set<object>(), ears = new Set<() => void>();
const listen = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
const mark = (me: object, on: boolean) => { if (on) going.add(me); else going.delete(me); ears.forEach((f) => f()); };
/** Chữ cho nút gửi khi còn ảnh đang tải, để không gửi đi mà thiếu ảnh. Mất mạng thì không chờ: phiếu kiểm tra lưu được với ghi chú thay ảnh. */
export const useUploading = () => useSyncExternalStore(listen, () => going.size > 0 && navigator.onLine) && 'Đang tải ảnh…';

/** Một ô ảnh: chọn, nén, giữ trên máy, tải lên có tiến trình, tự thử lại. folder: '{đơn vị}/{đơn}' */
export function usePhotoSlot(opt: { key: string; bucket: Bucket; folder: string; maxSide?: number; /** Trả Promise thì ảnh còn giữ trên máy tới khi xong, lỗi thì bấm Thử lại được */ onReady?: (p: Photo) => unknown }): PhotoSlot {
  const [s, set] = useState<Pick<PhotoSlot, 'state' | 'percent' | 'photo' | 'error'>>({ state: 'empty', percent: 0, photo: null, error: null });
  const ready = useRef(opt.onReady);
  ready.current = opt.onReady;
  const saved = useRef<Saved | null>(null), busy = s.state === 'working' || s.state === 'uploading';
  useEffect(() => { if (!busy) return; const me = {}; mark(me, true); return () => mark(me, false); }, [busy]);

  const send = async () => {
    const x = saved.current;
    if (!x) return;
    const url = URL.createObjectURL(x.big);
    set({ state: 'uploading', percent: 0, photo: { path: x.path, sha256: x.sha256, url }, error: null });
    try {
      const b = await backend();
      await retrying(() => b.upload(opt.bucket, x.path, x.big, (percent) => set((o) => ({ ...o, percent }))));
      await retrying(() => b.upload(opt.bucket, thumbOf(x.path), x.small)).catch(() => {});   // thiếu ảnh nhỏ thì dùng ảnh lớn
      const photo = { path: x.path, sha256: x.sha256, url };
      await ready.current?.(photo);
      await idb('readwrite', (st) => st.delete(opt.key));
      set({ state: 'ready', percent: 100, photo, error: null });
    } catch (error) { set((o) => ({ ...o, state: 'failed', error: error instanceof AppError && error.code === 'NETWORK' ? new AppError('UPLOAD_FAILED') : error })); }
  };
  useEffect(() => { void idb<Saved>('readonly', (st) => st.get(opt.key)).then((x) => { if (x && !saved.current) { saved.current = x; void send(); } }); }, [opt.key]);

  return {
    ...s,
    pick: (f) => {
      if (!f) return;
      set({ state: 'working', percent: 0, photo: null, error: null });
      preparePhoto(f, opt.maxSide ?? 1280).then(async (p) => {
        saved.current = { ...p, path: `${opt.folder}/${crypto.randomUUID()}.${p.big.type === 'image/webp' ? 'webp' : 'jpg'}` };
        await idb('readwrite', (st) => st.put(saved.current, opt.key));
        await send();
      }).catch((error) => set({ state: 'failed', percent: 0, photo: null, error }));
    },
    retry: () => void send(),
    clear: () => { saved.current = null; void idb('readwrite', (st) => st.delete(opt.key)); set({ state: 'empty', percent: 0, photo: null, error: null }); },
  };
}
