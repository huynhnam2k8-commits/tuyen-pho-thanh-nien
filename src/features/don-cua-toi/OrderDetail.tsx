import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Load, useAct, useMe, useRpc, useWeekMap } from '../../app/query';
import { now } from '../../data/clock';
import { usePhotoSlot, useUploading } from '../../data/photo';
import { call } from '../../data/repository';
import type { Booking, Order } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayShort, hm, hmDay, partWord } from '../../domain/time';
import { Area, Badge, Button, Card, Chip, H2, LinkButton, Note, Rows, Screen, Sheet } from '../../ui/kit';
import { StreetMap } from '../../ui/StreetMap';
import { ItemList } from '../../ui/ItemList';
import { OrderBadge, PhotoField, PhotoView, REASONS, REFUND_NAME, SlotLine, slotText } from '../chung/chung';
import { freeCarts, stallsOf } from '../dang-ky/ChonCho';

const EVENTS: Record<string, string> = { 'order.submitted': 'Gửi đăng ký', 'order.approved': 'BQL duyệt', 'order.needs_fix': 'BQL trả lại để bổ sung', 'order.rejected': 'Chưa hợp lệ', 'order.expired': 'Hết giờ giữ xe', 'order.cancelled': 'Hủy', 'order.draft': 'Lấy lại xe sau khi hết giờ', 'order.awaiting_payment': 'Chờ đóng phí', 'booking.moved': 'BQL đổi chỗ', 'booking.cancelled': 'Hủy một lượt', 'refund.done': 'Đã hoàn phí' };

export function Component() {
  const { id = '' } = useParams();
  const q = useRpc('get_order', { p_order: id }, { refetchInterval: 60_000 });
  return <Screen title={q.data ? `Đơn ${q.data.code}` : 'Đơn'} sub={q.data ? `Tuần ${q.data.week.week_no}` : undefined} back="/don"><Load q={q} rows={4}>{(o) => <Body o={o} />}</Load></Screen>;
}
function Body({ o }: { o: Order }) {
  const [ask, setAsk] = useState<{ kind: 'change' | 'cancel'; b: Booking } | null>(null), [complain, setComplain] = useState(false);
  const step = ['draft', 'awaiting_payment'].includes(o.status) ? (o.proof_count ? 'minh-chung' : 'mat-hang') : o.status === 'needs_fix' || o.status === 'expired' ? 'minh-chung' : null;
  const canAsk = (b: Booking) => b.active && ['submitted', 'approved', 'needs_fix'].includes(o.status) && Date.parse(b.starts_at) > now();
  const canComplain = o.published && now() < Date.parse(o.complaint_until) && !['draft', 'expired', 'cancelled'].includes(o.status);
  return (
    <div className="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-4">
        <Card className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><OrderBadge o={o} /><b className="num text-lg">{vnd(o.amount)}</b></div>
          {(o.fix_note || o.fix_reason) && ['needs_fix', 'rejected'].includes(o.status) && <Note tone={o.status === 'rejected' ? 'bad' : 'warn'}><b>{REASONS[o.fix_reason ?? 'other'] ?? 'Lý do khác'}.</b> {o.fix_note} {o.fix_until && o.status === 'needs_fix' && `Hạn ${hmDay(o.fix_until)}.`}</Note>}
          {step && <LinkButton wide to={`/dang-ky/${o.id}/${step}`}>{o.status === 'needs_fix' ? 'Bổ sung ngay' : o.status === 'expired' ? 'Đã lỡ chuyển tiền?' : 'Làm tiếp'}</LinkButton>}
          {o.status === 'approved' && !o.published && <p className="text-sm text-ink-2">Đơn vị chỉ tập kết và bày bán sau khi có xác nhận chính thức lúc {hmDay(o.week.publish_at)}.</p>}
          {o.status === 'submitted' && !o.published && <p className="text-sm text-ink-2">Số thứ tự {o.queue_no}. Đơn vị chỉ tập kết và bày bán sau khi có xác nhận chính thức lúc {hmDay(o.week.publish_at)}.</p>}
        </Card>
        {o.bookings.map((b) => (
          <Card key={b.id} className="space-y-2 p-3"><SlotLine b={b} />
            {!b.active && <Badge tone="mute">Lượt này đã hủy hoặc đã nhả</Badge>}{b.locked && b.active && <Note tone="bad">Buổi bị khóa: {b.locked}</Note>}
            <ItemList items={b.items} />
            {canAsk(b) && <div className="flex gap-2"><Button small look="plain" className="flex-1" onClick={() => setAsk({ kind: 'change', b })}>Xin đổi chỗ</Button><Button small look="plain" className="flex-1" onClick={() => setAsk({ kind: 'cancel', b })}>Xin hủy buổi</Button></div>}
          </Card>
        ))}
      </div>
      <div className="space-y-4">
        {o.equipment.length > 0 && <Card><H2>Bếp và đồ điện</H2><Rows items={o.equipment.map((e) => [`${e.quantity} ${e.label.toLowerCase()}`, <span key="v" className="flex flex-col items-end gap-1"><Badge tone={e.decision === 'allowed' ? 'ok' : e.decision === 'denied' ? 'bad' : 'warn'}>{e.decision === 'allowed' ? 'Được dùng' : e.decision === 'denied' ? 'Không được dùng' : 'Chưa được mang theo'}</Badge>{e.power_point && <span className="text-sm font-normal">{e.decision === 'allowed' ? `Lấy điện ở ${e.power_point}` : e.power_point}</span>}</span>])} /></Card>}
        {!!o.proofs?.length && <Card><H2>Minh chứng đã nộp</H2><div className="flex flex-wrap gap-3">{o.proofs.map((p) => <div key={p.path} className="w-24 text-note"><PhotoView bucket="minh-chung" path={p.path} alt="Biên lai" className="size-24" />{hm(p.at)}{p.rejected_reason && <span className="block text-bad-ink">{REASONS[p.rejected_reason] ?? 'Bị trả'}</span>}</div>)}</div><p className="mt-2 text-sm">Nội dung: <b className="num">{o.transfer_text}</b></p></Card>}
        {o.refunds.length > 0 && <Card><H2>Hoàn phí</H2><Rows items={o.refunds.map((r) => [REASONS[r.reason] ?? r.reason, <span key="v" className="flex flex-col items-end gap-1"><span className="num">{vnd(r.amount)}</span><Badge tone={REFUND_NAME[r.status][1]}>{REFUND_NAME[r.status][0]}</Badge></span>])} /><p className="mt-1 text-sm text-ink-2">Tiền hoàn chuyển về đúng tài khoản đã chuyển tới. Web không hỏi số tài khoản của đơn vị.</p></Card>}
        {canComplain && <Button wide look="plain" onClick={() => setComplain(true)}>Phản ánh kết quả, tới {hm(o.complaint_until)}</Button>}
        {o.published && !canComplain && o.status !== 'cancelled' && <p className="text-sm text-ink-2">Đã hết giờ phản ánh kết quả. Có việc gấp, đơn vị bấm Nhắn BQL ở mục <Link to="/don/yeu-cau" className="font-semibold text-blue-deep underline">Yêu cầu</Link>.</p>}
        {!!o.history?.length && <Card><H2>Dòng thời gian</H2><ol className="space-y-2 border-l-2 border-line pl-4">{o.history.map((h, i) => <li key={i} className="relative"><span aria-hidden className="absolute top-2 -left-[21px] size-2.5 rounded-full bg-blue" /><b className="font-semibold">{EVENTS[h.action] ?? 'Cập nhật'}</b><span className="num block text-sm text-ink-2">{hmDay(h.at)}</span></li>)}</ol></Card>}
      </div>
      {ask && <AskSheet o={o} kind={ask.kind} b={ask.b} onClose={() => setAsk(null)} />}
      {complain && <ComplaintSheet o={o} onClose={() => setComplain(false)} />}
    </div>
  );
}

function AskSheet({ o, kind, b, onClose }: { o: Order; kind: 'change' | 'cancel'; b: Booking; onClose: () => void }) {
  const act = useAct();
  const [reason, setReason] = useState(''), [want, setWant] = useState<{ session_id: string; cart: number } | null>(null), [id] = useState(() => crypto.randomUUID());
  const send = () => act.run(() => call('create_request', { p_id: id, p_kind: kind, p_order: o.id, p_booking: b.id, p_reason: reason, p_want_session: want?.session_id, p_want_cart: want?.cart }), onClose);
  return (
    <Sheet title={kind === 'cancel' ? 'Xin hủy buổi' : 'Xin đổi chỗ'} onClose={onClose} footer={<Button wide disabled={reason.trim().length < 3 || (kind === 'change' && !want)} busy={act.busy && 'Đang gửi…'} onClick={() => void send()}>Gửi yêu cầu cho BQL</Button>}>
      <div className="space-y-4"><p className="font-semibold">{slotText(b)}</p>
        {kind === 'cancel' && <Note tone={b.refund_offer ? 'ok' : 'warn'}>{b.refund_offer ? `Báo trước từ ${o.week.cancel_hours} giờ, đề xuất hoàn đủ ${vnd(b.refund_offer)}.` : `Còn dưới ${o.week.cancel_hours} giờ nên đề xuất hoàn 0đ. BQL xét từng trường hợp.`}</Note>}
        {kind === 'change' && <SlotPicker weekId={o.week.id} value={want} onPick={setWant} />}
        <Area label="Lý do" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
        <p className="text-sm text-ink-2">Đơn vị không tự bỏ hoặc thêm buổi. Yêu cầu có hiệu lực khi BQL đồng ý.</p></div>
    </Sheet>
  );
}
/** Chọn một chỗ trống trong tuần, dùng cho đổi chỗ và xử lý buổi bị khóa */
export function SlotPicker({ weekId, value, onPick }: { weekId: string; value: { session_id: string; cart: number } | null; onPick: (v: { session_id: string; cart: number }) => void }) {
  const { data: me } = useMe(), map = useWeekMap(weekId), carts = me?.carts ?? [];
  const [i, setI] = useState(-1);
  return <Load q={map} rows={1} tall>{(d) => {
    const ok = d.sessions.map((s, k) => ({ s, k })).filter(({ s }) => !s.locked && Date.parse(s.starts_at) > now()), at = i < 0 ? ok[0]?.k ?? 0 : i;
    return <div className="space-y-3"><div className="-mx-4 flex gap-2 overflow-x-auto px-4">{ok.map(({ s, k }) => <Chip key={s.id} on={k === at} tone={s.part === 'S' ? 'morning' : 'afternoon'} onClick={() => setI(k)}>{dayShort(s.date)} {partWord(s.part)}<span className="block text-note font-normal">còn {freeCarts(d, k, carts).length}</span></Chip>)}</div>
      <StreetMap compact flipped={me?.flipped} stalls={stallsOf(d, at, carts, value?.session_id === d.sessions[at]?.id ? [value.cart] : [])} onPick={(c) => freeCarts(d, at, carts).includes(c) && onPick({ session_id: d.sessions[at].id, cart: c })} /></div>;
  }}</Load>;
}
function ComplaintSheet({ o, onClose }: { o: Order; onClose: () => void }) {
  const act = useAct(), { data: me } = useMe();
  const [reason, setReason] = useState(''), [photo, setPhoto] = useState<string>(), [id] = useState(() => crypto.randomUUID()), up = useUploading();
  const slot = usePhotoSlot({ key: 'phan-anh-' + o.id, bucket: 'hinh', folder: `${me!.unit!.id}/phan-anh`, onReady: (p) => setPhoto(p.path) });
  return (
    <Sheet title="Phản ánh kết quả" onClose={onClose} footer={<Button wide disabled={reason.trim().length < 5} busy={up || (act.busy && 'Đang gửi…')} onClick={() => act.run(() => call('file_complaint', { p_id: id, p_order: o.id, p_reason: reason, p_photo: photo }), onClose)}>Gửi phản ánh</Button>}>
      <div className="space-y-4"><p>Đơn {o.code}, nhận phản ánh tới {hmDay(o.complaint_until)}. Hai đơn vị tranh nhau một chỗ thì ai nộp minh chứng hợp lệ sớm hơn được ưu tiên, theo giờ máy chủ.</p><Area label="Kết quả sai chỗ nào" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} /><PhotoField slot={slot} label="Ảnh kèm theo (không bắt buộc)" /></div>
    </Sheet>
  );
}
