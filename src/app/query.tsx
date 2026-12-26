import { keepPreviousData, QueryCache, QueryClient, useQuery, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { now, setServerNow } from '../data/clock';
import type { SlotMsg } from '../data/backend';
import { AppError, errorText } from '../data/errors';
import { canReach, lastContact } from '../data/lien-he';
import { backend, call, hasSession } from '../data/repository';
import type { RpcArgs } from '../data/rpc-args.gen';
import type { Me, RpcResult, Week, WeekMap } from '../data/types';
import { weekPhase, type Phase } from '../domain/week';
import { Button, ContactLinks, Empty, Failed, Skeleton, toast } from '../ui/kit';

export const qc: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (e, q) => { if (e instanceof AppError && e.code === 'SESSION_EXPIRED' && q.queryKey[0] !== 'me') void qc.invalidateQueries({ queryKey: ['me'] }); } }),
  defaultOptions: { queries: { retry: false, staleTime: 10_000, gcTime: 30 * 60_000, networkMode: 'always' }, mutations: { networkMode: 'always' } },
});

type Out<K> = K extends keyof RpcResult ? RpcResult[K] : null;
export function useRpc<K extends keyof RpcArgs>(fn: K, args?: RpcArgs[K], opt: Partial<UseQueryOptions<Out<K>, Error>> = {}): UseQueryResult<Out<K>, Error> {
  return useQuery<Out<K>, Error>({ queryKey: [fn, args ?? {}], queryFn: () => (call as any)(fn, args), placeholderData: keepPreviousData as any, ...opt });
}
export const refresh = async (...fns: (keyof RpcArgs)[]) => { await Promise.all(fns.length ? fns.map((f) => qc.invalidateQueries({ queryKey: [f] })) : [qc.invalidateQueries()]); };

/** Không hỏi được máy chủ: dự án đang tạm dừng, hoặc mất đường truyền */
export const isDown = (e: Error | null) => e instanceof AppError && ['PAUSED', 'NETWORK'].includes(e.code);
export function Resting({ onRetry }: { onRetry: () => void }) {
  const c = lastContact();
  return <Empty title={navigator.onLine ? 'Web đang tạm nghỉ' : 'Đang mất mạng'} action={<Button look="plain" onClick={onRetry}>Thử lại</Button>}>{navigator.onLine ? <>Máy chủ chưa trả lời. Bạn thử lại sau ít phút{canReach(c) ? <>, hoặc nhắn BQL.<ContactLinks c={c!} className="justify-center" /></> : '.'}</> : 'Có mạng lại thì web tự tải tiếp.'}</Empty>;
}
/** Chỗ nào bảo người ta nhắn BQL thì kèm luôn số bấm được. BQL chưa để liên hệ thì chỉ người khác để hỏi */
export function AskBql({ why, className = '' }: { why: ReactNode; className?: string }) {
  const { data: me } = useMe(), q = useRpc('get_public_today', undefined, { enabled: me === null, staleTime: 300_000 });
  const c = me?.contact ?? q.data?.contact ?? lastContact();
  if (!c && !q.error) return null;   // chưa biết thì khoan nói
  return canReach(c) ? <div className={className}>{why}<ContactLinks c={c!} className={className.includes('text-center') ? 'justify-center' : ''} /></div>
    : <p className={className}>BQL chưa để liên hệ trên web, bạn hỏi người gửi link kích hoạt cho đơn vị nhé.</p>;
}
/** Bốn trạng thái của mọi màn: đang tải, lỗi, có dữ liệu (màn tự lo trạng thái trống); mất mạng thì thanh trên cùng báo. */
export function Load<T>({ q, children, rows = 3, tall }: { q: UseQueryResult<T, Error>; children: (d: T) => ReactNode; rows?: number; tall?: boolean }) {
  if (q.data !== undefined && q.data !== null) return <>{children(q.data)}</>;
  if (q.error) return isDown(q.error) ? <Resting onRetry={() => void q.refetch()} /> : <Failed message={errorText(q.error)} onRetry={() => void q.refetch()} />;
  return <Skeleton rows={rows} className={tall ? 'h-72' : 'h-20'} />;
}

export function showError(e: unknown) {
  toast(errorText(e), { bad: true });
  if (e instanceof AppError && ['WRONG_STATE', 'VERSION_CONFLICT', 'ASSIGN_CONFLICT', 'CHANGE_WAITING'].includes(e.code)) void refresh();
  if (e instanceof AppError && e.code === 'SESSION_EXPIRED') void qc.invalidateQueries({ queryKey: ['me'] });
}
/** Một việc ghi: khóa nút, báo lỗi, làm mới dữ liệu */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const run = async <T,>(work: () => Promise<T>, done?: string | ((r: T) => void)): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await work();
      void refresh();
      if (typeof done === 'string') toast(done); else done?.(r);
      return r;
    } catch (e) { showError(e); return undefined; } finally { setBusy(false); }
  };
  return { busy, run };
}

/** Phiên bị đăng xuất từ máy khác thì xóa phiên trên máy này, web tự về trang đăng nhập */
const getMe = async (): Promise<Me | null> => {
  if (!hasSession() || !(await (await backend()).signedIn())) return null;
  try { return await call('get_me'); } catch (e) { if (e instanceof AppError && e.code === 'SESSION_EXPIRED') { await (await backend()).signOut(false); return null; } throw e; }
};
export const useMe = () => useQuery<Me | null, Error>({ queryKey: ['me'], queryFn: getMe, staleTime: 60_000, refetchInterval: 60_000 });
export const useOnline = () => {
  const [on, set] = useState(navigator.onLine);
  useEffect(() => { const f = () => { set(navigator.onLine); if (navigator.onLine) void refresh(); }; addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  return on;
};

/** Giai đoạn của tuần, tự đổi đúng mốc theo giờ máy chủ mà không cần tải lại trang */
export function usePhase(w: Week | undefined): Phase | undefined {
  const [, tick] = useState(0);
  const phase = w && weekPhase(w, now());
  useEffect(() => {
    if (!w) return;
    const next = [w.open_at, w.close_at, w.publish_at, w.extra_open_at, w.extra_until ?? w.ends_at, w.ends_at].map((x) => Date.parse(x) - now()).filter((x) => x > 0).sort((a, b) => a - b)[0];
    if (!next || next > 864e5) return;
    const t = setTimeout(() => { tick((n) => n + 1); setTimeout(() => void refresh('get_week_map', 'get_weeks', 'get_home'), Math.random() * 800); }, next + 30);
    return () => clearTimeout(t);
  }, [w, phase]);
  return phase;
}

/** Dòng vẽ tạm từ gói tin tức thời: gói tin không nói xe của ai, có thể chính là xe mình vừa giữ */
export const UNSURE = 'chua-ro';
/** Sơ đồ tuần, cập nhật tức thời. Mất kết nối tức thời thì hỏi lại mỗi 10 giây. */
export function useWeekMap(weekId: string | undefined) {
  const [live, setLive] = useState(true);
  const q = useRpc('get_week_map', { p_week: weekId ?? '' }, { enabled: !!weekId, refetchInterval: live ? 120_000 : 10_000, placeholderData: undefined });
  const last = useRef(0), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!weekId) return;
    let off: (() => void) | undefined, dead = false;
    const key = ['get_week_map', { p_week: weekId }];
    const resync = (ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(() => void qc.invalidateQueries({ queryKey: key }), ms + Math.random() * ms); };
    const onSlot = (m: SlotMsg) => {
      qc.setQueryData<WeekMap>(key, (d) => {
        if (!d) return d;
        const i = d.sessions.findIndex((s) => s.id === m.session_id);
        const old = d.slots.find((r) => r[0] === i && r[1] === m.cart_id);
        if (i < 0 || (old && old[4])) return d;                       // xe của tôi thì chờ bản đầy đủ
        const rest = d.slots.filter((r) => r !== old);
        return { ...d, slots: m.state === 'f' ? rest : [...rest, [i, m.cart_id, m.state, old?.[3] ?? null, 0, null, null, null, null, UNSURE]] };
      });
      if (m.state !== 'f' || (last.current && m.version > last.current + 1)) resync(600);   // lấy tên đơn vị, và bù gói tin bị hụt
      last.current = m.version;
    };
    const start = () => { if (!off && !document.hidden) void backend().then((b) => { if (!dead && !off && !document.hidden) off = b.watchWeek(weekId, onSlot, setLive); }); };
    const vis = () => { if (document.hidden) { off?.(); off = undefined; } else { resync(50); start(); } };
    start();
    document.addEventListener('visibilitychange', vis);
    return () => { dead = true; off?.(); clearTimeout(timer.current); document.removeEventListener('visibilitychange', vis); };
  }, [weekId]);
  return { ...q, live };
}

// Không dùng qc.clear(): màn đang mở vẫn bám bản 'me' cũ nên không biết đã đổi người
const forget = () => qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
export async function afterLogin() { forget(); await qc.fetchQuery({ queryKey: ['me'], queryFn: getMe, staleTime: 0 }); }
export async function logOut(everywhere = false) { await (await backend()).signOut(everywhere); qc.setQueryData(['me'], null); forget(); }
export { setServerNow };
