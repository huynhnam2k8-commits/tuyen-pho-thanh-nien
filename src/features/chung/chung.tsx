import { Camera, CircleAlert, ImageOff, RotateCw, X, ZoomIn } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { Bucket } from '../../data/backend';
import { errorText } from '../../data/errors';
import { photoUrl } from '../../data/repository';
import { thumbOf, type PhotoSlot } from '../../data/photo';
import type { Booking, Item, Order, OrderStatus, PlainItem, Role, ShiftPos, Violation, Week } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayLong, dm, dow, hm, hmDay, partName, partWord } from '../../domain/time';
import { placeName } from '../../ui/StreetMap';
import { Badge, Button, Sheet, type Tone } from '../../ui/kit';

/* ---------- Chữ của trạng thái ---------- */
export const ROLE_NAME: Record<Role, string> = { fee: 'Thu phí', map: 'Sơ đồ', duty: 'Trực', head: 'Trưởng BQL', admin: 'Quản trị' };
export const SHIFT_NAME: Record<ShiftPos, string> = { registration: 'Mở và đóng đăng ký', reconcile: 'Đối chiếu chuyển khoản', publish: 'Công bố kết quả', report: 'Kiểm tra báo cáo cuối buổi', spot: 'Kiểm tra bất chợt' };
export const LEVEL_NAME: Record<Violation['level'], string> = { reminder: 'Nhắc nhở', minor: 'Nhẹ', repeat: 'Tái diễn', serious: 'Nghiêm trọng' };
export const REASONS: Record<string, string> = {
  short: 'Thiếu tiền', wrong_text: 'Sai nội dung chuyển khoản', blurry: 'Ảnh mờ, không đọc được', not_receipt: 'Không phải biên lai', reused: 'Ảnh đã dùng cho đơn khác', no_money: 'Chưa thấy tiền trong sao kê', other: 'Lý do khác',
  NOT_SENT_BEFORE_CLOSE: 'Chưa bấm Gửi trước giờ đóng', NOT_FIXED_IN_TIME: 'Quá hạn bổ sung', overpaid: 'Chuyển dư', rejected: 'Đơn không hợp lệ', cancelled: 'Hủy buổi', session_locked: 'Buổi bán bị khóa', slot_lost: 'Đã chuyển tiền nhưng mất xe', not_sent: 'Đã chuyển tiền nhưng chưa gửi đơn',
};
export const REFUND_NAME: Record<string, [string, Tone]> = { checking: ['Chờ đối chiếu', 'warn'], pending: ['Chờ hoàn', 'wait'], done: ['Đã hoàn', 'ok'], declined: ['Không hoàn', 'mute'] };

export function statusOf(o: { status: OrderStatus; published: boolean; week: Pick<Week, 'publish_at'> }): [string, Tone] {
  switch (o.status) {
    case 'draft': return ['Đang giữ tạm', 'mute'];
    case 'submitted': return o.published ? ['Đang kiểm tra, BQL sẽ báo sau', 'wait'] : ['Chờ duyệt', 'wait'];
    case 'needs_fix': return ['Cần bổ sung', 'warn'];
    case 'awaiting_payment': return ['Chờ đóng phí', 'warn'];
    case 'approved': return o.published ? ['Đã xác nhận', 'ok'] : [`Đã duyệt, chờ công bố ${hm(o.week.publish_at)} ${dow(o.week.publish_at)}`, 'ok'];
    case 'rejected': return ['Chưa hợp lệ', 'bad'];
    case 'expired': return ['Hết giờ giữ', 'mute'];
    case 'cancelled': return ['Đã hủy', 'mute'];
  }
}
export const OrderBadge = ({ o }: { o: Parameters<typeof statusOf>[0] }) => { const [t, tone] = statusOf(o); return <Badge tone={tone}>{t}</Badge>; };

/* ---------- Lượt, món ---------- */
export const slotText = (b: Pick<Booking, 'cart' | 'part' | 'date'>) => `Xe số ${b.cart}, ${partWord(b.part)} ${dow(b.date)} ${dm(b.date)}`;
export function SlotLine({ b, children }: { b: Pick<Booking, 'cart' | 'part' | 'date' | 'pos' | 'starts_at' | 'ends_at'>; children?: ReactNode }) {
  return (
    <div className={`flex items-center gap-3 rounded-btn px-3 py-2.5 ${b.part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}>
      <span className="num grid size-10 shrink-0 place-items-center rounded-xl bg-card text-lg font-extrabold" aria-hidden>{b.cart}</span>
      <div className="min-w-0 flex-1"><p className="font-semibold">Xe số {b.cart}, {placeName(b.pos)}</p><p className="num text-sm">{partName(b.part)}, {hm(b.starts_at)} đến {hm(b.ends_at)}<br />{dayLong(b.date)}</p></div>
      {children}
    </div>
  );
}
export const ItemList = ({ items }: { items: (PlainItem & Partial<Item>)[] }) => (
  <ul className="divide-y divide-line">
    {items.map((i, k) => (
      <li key={k} className="py-2"><div className="flex justify-between gap-3"><span className="min-w-0 [overflow-wrap:anywhere]">{i.name}</span><span className="num shrink-0 font-semibold">{vnd(i.price)}<span className="font-normal text-ink-2">/{i.unit_label}</span></span></div>
        {!!i.warned?.length && <p className="mt-1 text-note font-semibold text-warn-ink">Có từ cần xem kỹ: {i.warned.join(', ')}{i.explanation && <span className="font-normal">. Đơn vị giải thích: {i.explanation}</span>}</p>}</li>
    ))}
  </ul>
);
export const orderTitle = (o: Order) => (o.bookings.length === 1 ? slotText(o.bookings[0]) : `${o.bookings.length} lượt, tuần ${o.week.week_no}`);
export const until = (iso: string) => hmDay(iso);

/* ---------- Ảnh ---------- */
export function PhotoView({ bucket = 'hinh', path, alt, className = 'size-20', small = true }: { bucket?: Bucket; path: string | null | undefined; alt: string; className?: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const url = async (p: string) => photoUrl(bucket, p);
  const q = useQuery({ queryKey: ['photo', bucket, path, small], queryFn: async () => (small ? url(thumbOf(path!)).catch(() => url(path!)) : url(path!)), enabled: !!path, staleTime: 240_000, retry: false });
  if (!path || q.error) return <div className={`grid place-items-center rounded-xl bg-mute text-mute-ink ${className}`} title="Ảnh không mở được hoặc đã xóa theo hạn giữ"><ImageOff size={20} aria-label="Không có ảnh" /></div>;
  if (!q.data) return <div className={`skeleton ${className}`} />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Phóng to: ${alt}`} className={`relative shrink-0 overflow-hidden rounded-xl border border-line ${className}`}>
        <img src={q.data} alt={alt} width={320} height={320} loading="lazy" decoding="async" className="size-full object-cover" />
        <ZoomIn size={16} aria-hidden className="absolute right-1 bottom-1 rounded bg-card p-0.5" />
      </button>
      {open && <Viewer bucket={bucket} path={path} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}
function Viewer({ bucket, path, alt, onClose }: { bucket: Bucket; path: string; alt: string; onClose: () => void }) {
  return <Sheet title={alt} onClose={onClose}><Zoomable bucket={bucket} path={path} alt={alt} className="h-[62dvh]" /></Sheet>;
}
/** Phóng to bằng hai ngón (trình duyệt tự lo trong khung cuộn), xoay bằng nút */
export function Zoomable({ bucket, path, alt, className = '' }: { bucket: Bucket; path: string; alt: string; className?: string }) {
  const [turn, setTurn] = useState(0), [zoom, setZoom] = useState(1);
  const q = useQuery({ queryKey: ['photo', bucket, path, false], queryFn: () => photoUrl(bucket, path), staleTime: 240_000, retry: false });
  return (
    <div className={`relative overflow-hidden rounded-xl bg-mute ${className}`}>
      <div className="size-full touch-pan-x touch-pan-y overflow-auto [touch-action:pan-x_pan-y_pinch-zoom]">
        {q.data ? <img src={q.data} alt={alt} style={{ transform: `rotate(${turn * 90}deg)`, width: `${zoom * 100}%`, height: `${zoom * 100}%`, maxWidth: 'none' }} className="object-contain transition-transform duration-200" /> : q.error ? <p className="p-4 text-center">{errorText(q.error)}</p> : <div className="skeleton size-full" />}
      </div>
      <div className="absolute right-2 bottom-2 flex gap-2">
        <button type="button" aria-label="Phóng to" onClick={() => setZoom((z) => (z >= 3 ? 1 : z + 1))} className="grid size-11 place-items-center rounded-full bg-card"><ZoomIn size={20} /></button>
        <button type="button" aria-label="Xoay ảnh" onClick={() => setTurn((t) => t + 1)} className="grid size-11 place-items-center rounded-full bg-card"><RotateCw size={20} /></button>
      </div>
    </div>
  );
}
/** Ô chọn hoặc chụp ảnh, có tiến trình, thử lại và xem trước */
export function PhotoField({ slot, label, hint, camera, big }: { slot: PhotoSlot; label: string; hint?: string; camera?: boolean; big?: boolean }) {
  const busy = slot.state === 'working' || slot.state === 'uploading';
  return (
    <div>
      <label className={`relative flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-card border-2 border-dashed text-center focus-within:outline-3 focus-within:outline-blue ${slot.state === 'ready' ? 'border-line' : 'border-blue'} ${big ? 'min-h-56' : 'min-h-36'} bg-card`}>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" capture={camera ? 'environment' : undefined} className="sr-only" disabled={busy} onChange={(e) => { slot.pick(e.target.files?.[0]); e.target.value = ''; }} />
        {slot.photo && slot.state !== 'failed' ? <img src={slot.photo.url} alt={label} className={`w-full object-contain ${big ? 'max-h-80' : 'max-h-48'}`} /> : <><Camera size={30} aria-hidden className="text-blue" /><span className="px-3 font-semibold">{label}</span>{hint && <span className="px-4 text-note text-ink-2">{hint}</span>}</>}
        {busy && <span className="absolute inset-x-3 bottom-3 rounded-full bg-card p-1 outline-1 outline-line"><span className="block h-2.5 rounded-full bg-blue transition-transform" style={{ transformOrigin: 'left', transform: `scaleX(${slot.state === 'working' ? 0.05 : Math.max(0.05, slot.percent / 100)})` }} /><span className="sr-only" role="status">Đang tải ảnh {slot.percent}%</span></span>}
      </label>
      {slot.state === 'ready' && <p className="mt-1.5 text-center text-note text-ink-2">{label}: đã tải lên. Bấm vào ảnh để thay.</p>}
      {slot.state === 'failed' && <div role="alert" className="mt-2 flex items-center gap-2 rounded-btn bg-bad px-3 py-2 text-sm text-bad-ink"><CircleAlert size={18} aria-hidden className="shrink-0" /><span className="flex-1">{errorText(slot.error)}</span><Button small look="plain" onClick={slot.retry}>Thử lại</Button></div>}
    </div>
  );
}
/** Nhiều ảnh nhỏ kề nhau */
export const Photos = ({ paths, alt }: { paths: string[]; alt: string }) => (paths.length ? <div className="flex flex-wrap gap-2">{paths.map((p, i) => <PhotoView key={p} path={p} alt={`${alt} ${i + 1}`} />)}</div> : null);
export const RemoveX = ({ onClick, label }: { onClick: () => void; label: string }) => <button type="button" aria-label={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 active:bg-line"><X size={20} aria-hidden /></button>;
