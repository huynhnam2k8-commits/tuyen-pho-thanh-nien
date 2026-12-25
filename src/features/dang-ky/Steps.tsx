import { Cart } from '../../ui/Cart';
import type { Order } from '../../data/types';
import { Countdown, Failed, Note, Screen, Skeleton, useTick } from '../../ui/kit';
import { errorText } from '../../data/errors';
import { hmDay } from '../../domain/time';
import { useRpc } from '../../app/query';
import { useEffect, useRef, type ReactNode } from 'react';
import { OutOfTime } from './HetGio';

const NAMES = ['Chọn ngày bán', 'Chọn buổi bán', 'Chọn vị trí gian hàng', 'Điền sản phẩm và giá', 'Kiểm tra thành tiền', 'Xem mã QR và cú pháp', 'Chuyển khoản', 'Tải lên minh chứng', 'Gửi đăng ký'];

/** Chín chấm trên con đường, chiếc xe đứng ở bước đang làm */
export function Steps({ at }: { at: number }) {
  return (
    <div className="px-4 pt-6 pb-1.5" role="img" aria-label={`Bước ${at} trên 9: ${NAMES[at - 1]}`}>
      <div className="relative mx-auto h-2.5 max-w-xl rounded-full bg-road">
        {NAMES.map((n, i) => <span key={n} className={`absolute top-1/2 size-2.5 -translate-1/2 rounded-full ${i + 1 < at ? 'bg-blue' : i + 1 === at ? 'bg-blue' : 'border-2 border-line bg-card'}`} style={{ left: `${3 + i * 11.75}%` }} />)}
        <span className="absolute bottom-0.5 -translate-x-1/2 transition-[left] duration-250 ease-out" style={{ left: `${3 + (at - 1) * 11.75}%` }}><Cart n={at} state="free" className="h-7" /></span>
      </div>
      <p className="mt-1 text-center text-note text-ink-2">Bước {at}/9: <b className="font-semibold text-ink">{NAMES[at - 1]}</b></p>
    </div>
  );
}

/** Khung chung của màn 2, 3, 4: tải đơn, đồng hồ giữ xe, hết giờ thì đổi sang màn xử lý */
export function OrderStep({ id, at, title, back, footer, children }: { id: string; at: number | ((o: Order) => number); title: string; back: string; footer: (o: Order) => ReactNode; children: (o: Order) => ReactNode }) {
  const q = useRpc('get_order', { p_order: id }, { refetchInterval: 60_000 });
  const o = q.data;
  if (!o) return <Screen title={title} back={back}>{q.error ? <Failed message={errorText(q.error)} onRetry={() => void q.refetch()} /> : <Skeleton rows={4} />}</Screen>;
  if (o.status === 'expired') return <OutOfTime order={o} />;
  const open = ['draft', 'awaiting_payment', 'needs_fix'].includes(o.status);
  if (!open) return <Screen title={title} back="/don"><Note tone="wait">Đơn này đã gửi rồi, không sửa được nữa.</Note></Screen>;
  const end = o.fix_until ?? o.hold_expires_at!;
  return (
    <Screen title={title} sub={o.status === 'needs_fix' ? `Bổ sung đơn ${o.code}, hạn ${hmDay(end)}` : undefined} back={back} footer={footer(o)}>
      <div className="-mx-4 -mt-4 border-b border-line bg-card"><Steps at={typeof at === 'function' ? at(o) : at} /></div>
      <HoldClock order={o} end={end} onEnd={() => void q.refetch()} />
      {children(o)}
    </Screen>
  );
}
function HoldClock({ order: o, end, onEnd }: { order: Order; end: string; onEnd: () => void }) {
  if (o.status === 'draft' && o.proof_count > 0) return <Note tone="ok">Xe được giữ tới {hmDay(end)}. Nhớ bấm <b>Gửi đăng ký</b>.</Note>;
  return <Ticker end={end} onEnd={onEnd} long={o.status !== 'draft'} />;
}
function Ticker({ end, onEnd, long }: { end: string; onEnd: () => void; long: boolean }) {
  return <HurryBox end={end}>{(hurry) => <><p className={`flex items-center justify-center gap-2 text-center font-semibold ${hurry ? 'text-white' : ''}`}>Còn <b className="text-lg font-extrabold"><Countdown to={end} onEnd={onEnd} /></b> để {long ? 'nộp minh chứng' : 'gửi đơn'}</p>{hurry && <p className="text-center text-sm text-white">Đã chuyển tiền thì tải ảnh lên ngay để giữ xe.</p>}</>}</HurryBox>;
}
/** Còn 3 phút thì đổi đỏ, rung nhẹ; trình đọc màn hình chỉ đọc ở mốc 5, 3, 1 phút */
function HurryBox({ end, children }: { end: string; children: (hurry: boolean) => ReactNode }) {
  const ms = Date.parse(end) - useTick(1000);
  const hurry = ms > 0 && ms <= 180_000;
  const mark = ms <= 0 ? '' : ms <= 60_000 ? 'Còn 1 phút' : ms <= 180_000 ? 'Còn 3 phút' : ms <= 300_000 ? 'Còn 5 phút' : '';
  const buzzed = useRef(false);
  useEffect(() => { if (hurry && !buzzed.current) { buzzed.current = true; navigator.vibrate?.([80, 60, 80]); } }, [hurry]);
  return <div className={`rounded-btn px-4 py-2.5 ${hurry ? 'bg-red' : 'bg-sun'}`}>{children(hurry)}<span className="sr-only" aria-live="polite">{mark}</span></div>;
}
