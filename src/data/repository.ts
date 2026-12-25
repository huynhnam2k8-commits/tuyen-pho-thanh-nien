import site from '../../site.json';
import type { Backend, Bucket } from './backend';
import { setServerNow } from './clock';
import { AppError, isTransient } from './errors';
import type { RpcArgs } from './rpc-args.gen';
import type { RpcResult } from './types';

// Màn hình không gọi Supabase trực tiếp, chỉ đi qua tệp này. Khách không tải thư viện Supabase: gọi thẳng bằng fetch.
export const DEMO = import.meta.env.MODE === 'demo';
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const configured = DEMO || !!(URL_ && KEY);

let loaded: Promise<Backend> | undefined;
export const backend = (): Promise<Backend> =>
  // Viết thẳng điều kiện để bản phát hành không kéo theo phần xem thử
  (loaded ??= import.meta.env.MODE === 'demo' ? import('./mock/backend').then((m) => m.createMockBackend()) : import('./supabase/backend').then((m) => m.createSupabaseBackend(URL_!, KEY!)));

/** Bản xem thử dựng lại dữ liệu mỗi lần mở trang nên phiên chỉ nằm trong bộ nhớ */
export const demoSession = { on: false };
/** Có phiên đăng nhập trên máy không, để khách khỏi tải phần đăng nhập */
export const hasSession = () => { if (DEMO) return demoSession.on; try { return !!localStorage.getItem('tptn-auth'); } catch { return false; } };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms + Math.random() * ms * 0.4));

/** Thử lại tối đa 3 lần khi rớt mạng hoặc quá tải. Mọi lệnh ghi đều có khóa chống trùng ở máy chủ. */
export async function retrying<T>(run: () => Promise<T>, onWait?: (ms: number) => void): Promise<T> {
  for (const ms of [300, 900, 2700, 0]) {
    try { return await run(); } catch (e) { if (!ms || !isTransient(e)) throw e; onWait?.(ms); await wait(ms); }
  }
  throw new AppError('NETWORK');
}

type Out<K> = K extends keyof RpcResult ? RpcResult[K] : null;
type Args<K extends keyof RpcArgs> = {} extends RpcArgs[K] ? [args?: RpcArgs[K]] : [args: RpcArgs[K]];

export async function call<K extends keyof RpcArgs>(fn: K, ...[args]: Args<K>): Promise<Out<K>> {
  if (!configured) throw new AppError('NOT_CONFIGURED');
  const guest = !DEMO && !hasSession();
  const out = await retrying(async () => (guest ? guestRpc(fn, args ?? {}) : (await backend()).rpc(fn, (args ?? {}) as Record<string, unknown>)));
  const x = out as { server_now?: string; contact?: unknown } | null;
  if (x?.server_now) setServerNow(x.server_now);
  // Nhớ số liên hệ BQL để lúc máy chủ nghỉ vẫn chỉ được người dùng gọi ai
  if (x?.contact) try { localStorage.setItem('tptn-lien-he', JSON.stringify(x.contact)); } catch { /* máy chặn bộ nhớ */ }
  return out as Out<K>;
}

export function toAppError(status: number, body: any): AppError {
  if (body?.code === 'P0001') { let d = {}; try { d = JSON.parse(body.details ?? '{}'); } catch { /* không có chi tiết */ } return new AppError(body.message, d); }
  if (status === 540) return new AppError('PAUSED');
  if (status === 429 || status === 503 || status === 504) return new AppError('BUSY');
  if (status === 401) return new AppError('SESSION_EXPIRED');
  if (status === 403 || body?.code === '42501') return new AppError('NOT_ALLOWED');
  if (status === 0) return new AppError('NETWORK');
  return new AppError(`HTTP${status}:${body?.code ?? ''}:${body?.message ?? ''}`);
}
async function guestRpc(fn: string, args: object): Promise<unknown> {
  let r: Response;
  const w = window as { tptnSom?: Promise<Response> }, early = fn === 'get_public_today' ? w.tptnSom : undefined;   // som.js đã hỏi trước
  if (early) delete w.tptnSom;
  try { r = await (early ?? fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY!, 'content-type': 'application/json' }, body: JSON.stringify(args) })); } catch { throw new AppError('NETWORK'); }
  const body = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw toAppError(r.status, body);
  return body;
}
export async function account<T = any>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  return retrying(async () => (await backend()).account(action, body)) as Promise<T>;
}

/** Có ký tự @ là BQL, không có là đơn vị (mục 4.3) */
export const loginEmail = (name: string) => (name.includes('@') ? name.trim().toLowerCase() : `${name.trim().toLowerCase()}@${site.unitEmailDomain}`);

const urls = new Map<string, { url: string; until: number }>();
/** Liên kết xem ảnh có chữ ký, hạn 5 phút */
export async function photoUrl(bucket: Bucket, path: string): Promise<string> {
  const k = bucket + path, hit = urls.get(k);
  if (hit && hit.until > Date.now()) return hit.url;
  const url = await retrying(async () => (await backend()).photoUrl(bucket, path));
  urls.set(k, { url, until: Date.now() + 240e3 });
  return url;
}
