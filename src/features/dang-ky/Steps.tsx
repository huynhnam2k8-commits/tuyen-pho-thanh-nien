import { Cart } from '../../ui/Cart';
import type { Order } from '../../data/types';
import { Countdown, Failed, Note, Screen, Skeleton, useGlide, useTick } from '../../ui/kit';
import { errorText } from '../../data/errors';
import { hmDay } from '../../domain/time';
import { useRpc } from '../../app/query';
import { useEffect, useRef, type ReactNode } from 'react';
import { OutOfTime } from './HetGio';

const NAMES = ['Chọn ngày bán', 'Chọn buổi bán', 'Chọn vị trí gian hàng', 'Điền sản phẩm và giá', 'Kiểm tra thành tiền', 'Xem mã QR và cú pháp', 'Chuyển khoản', 'Tải lên minh chứng', 'Gửi đăng ký'];

/** Chín chấm trên con đường, chiếc xe lăn từ bước vừa xong tới bước đang làm, kể cả khi sang màn khác */
export function Steps({ at }: { at: number }) {
  const xe = useGlide('buoc', at);
  return (
    <div className="px-4 pt-6 pb-1.5" role="img" aria-label={`Bước ${at} trên 9: ${NAMES[at - 1]}`}>
      <div className="@container relative mx-auto h-2.5 max-w-xl rounded-full bg-road">
        {NAMES.map((n, i) => <span key={n} className={`absolute top-1/2 size-2.5 -translate-1/2 rounded-full ${i + 1 < at ? 'bg-blue' : i + 1 === at ? 'bg-blue' : 'border-2 border-line bg-card'}`} style={{ left: `${3 + i * 11.75}%` }} />)}
        <span {...xe} className="xe-buoc"><Cart n={at} state="free" /></span>
      </div>
      <p className="mt-1 text-center text-note text-ink-2">Bước {at}/9: <b className="font-semibold text-ink">{NAMES[at - 1]}</b></p>
    </div>
  );
}

/** Khung chung của màn 2, 3, 4: tải đơn, đồng hồ giữ xe, hết giờ thì đổi sang màn xử lý */
export function OrderStep({ id, at, title, back, footer, children }: { id: string; at: number | ((o: Order) => number); title: string; back: string; footer: (o: Order) => ReactNode; children: (o: Order) => ReactNode }) {
  const q = useRpc('get_order', { p_order: id }, { refetchInterval: 60_000 });
  const o = q.data, road = <div className="yen -mx-4 -mt-4 border-b border-line bg-card"><Steps at={typeof at === 'number' ? at : o ? at(o) : 8} /></div>;
  if (!o) return <Screen title={title} back={back}>{q.error ? <Failed message={errorText(q.error)} onRetry={() => void q.refetch()} /> : road}{!q.error && <Skeleton rows={4} />}</Screen>;
  if (o.status === 'expired') return <OutOfTime order={o} />;
  const open = ['draft', 'awaiting_payment', 'needs_fix'].includes(o.status);
  if (!open) return <Screen title={title} back="/don"><Note tone="wait">Đơn này đã gửi rồi, không sửa được nữa.</Note></Screen>;
  const end = o.fix_until ?? o.hold_expires_at!, kept = o.status === 'draft' && o.proof_count > 0;
  return (
    <Screen title={title} sub={o.status === 'needs_fix' ? `Bổ sung đơn ${o.code}, hạn ${hmDay(end)}` : undefined} back={back} footer={footer(o)}
      right={!kept && <Clock end={end} onEnd={() => void q.refetch()} what={o.status === 'draft' ? 'để gửi đơn' : 'để nộp minh chứng'} />}>
      {road}
      {kept ? <Note tone="ok">Xe được giữ tới {hmDay(end)}. Nhớ bấm <b>Gửi đăng ký</b>.</Note> : <Hurry end={end} />}
      {children(o)}
    </Screen>
  );
}
const useLeft = (end: string) => { const ms = Date.parse(end) - useTick(1000); return { ms, hurry: ms > 0 && ms <= 180_000 }; };
/** Nằm trên thanh tiêu đề để cuộn tới đâu cũng thấy. Còn 3 phút thì đổi đỏ, rung nhẹ; trình đọc màn hình chỉ đọc ở mốc 5, 3, 1 phút */
function Clock({ end, onEnd, what }: { end: string; onEnd: () => void; what: string }) {
  const { ms, hurry } = useLeft(end);
  const mark = ms <= 0 ? '' : ms <= 60_000 ? 'Còn 1 phút' : ms <= 180_000 ? 'Còn 3 phút' : ms <= 300_000 ? 'Còn 5 phút' : '';
  const buzzed = useRef(false);
  useEffect(() => { if (hurry && !buzzed.current) { buzzed.current = true; navigator.vibrate?.([80, 60, 80]); } }, [hurry]);
  return <div className={`my-1 mr-2 ml-auto rounded-xl px-3 py-1 text-center text-note leading-tight font-semibold ${hurry ? 'bg-red text-white' : 'bg-sun'}`}><p>Còn <b className="text-lg leading-tight font-extrabold"><Countdown to={end} onEnd={onEnd} /></b> <span className="block">{what}</span></p><span className="sr-only" aria-live="polite">{mark}</span></div>;
}
const Hurry = ({ end }: { end: string }) => useLeft(end).hurry && <Note tone="bad">Đã chuyển tiền thì tải ảnh lên ngay để giữ xe.</Note>;
