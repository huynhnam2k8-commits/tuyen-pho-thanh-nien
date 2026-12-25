import { AppError, isTransient } from './errors';

/** Việc ghi lúc mất mạng: nằm trong máy, có mạng thì gửi, gửi xong mới xóa. Mỗi việc mang khóa chống trùng nên gửi lại không sinh hai bản. */
export function outbox<T>(key: string, id: (x: T) => string, send: (x: T) => Promise<unknown>) {
  const get = (): T[] => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } };
  const set = (x: T[]) => { try { if (x.length) localStorage.setItem(key, JSON.stringify(x)); else localStorage.removeItem(key); } catch { /* máy chặn bộ nhớ */ } };
  let busy = false;
  return {
    get, add: (x: T) => set([...get(), x]),
    /** Gửi lần lượt. Rớt mạng, quá tải, hết phiên thì giữ lại; bị từ chối dứt khoát thì bỏ và trả lỗi để báo người dùng. */
    async flush(): Promise<unknown[]> {
      if (busy) return [];
      busy = true;
      const refused: unknown[] = [];
      for (const x of get()) {
        try { await send(x); } catch (e) { if (isTransient(e) || (e instanceof AppError && e.code === 'SESSION_EXPIRED')) continue; refused.push(e); }
        set(get().filter((y) => id(y) !== id(x)));   // đọc lại, vì trong lúc gửi có thể vừa thêm việc mới
      }
      busy = false;
      return refused;
    },
  };
}
