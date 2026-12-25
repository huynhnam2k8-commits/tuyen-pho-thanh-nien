import { useState } from 'react';
import { Load, useAct, useRpc } from '../../app/query';
import { call } from '../../data/repository';
import type { Req } from '../../data/types';
import { vnd } from '../../domain/money';
import { hmDay } from '../../domain/time';
import { Area, Badge, Button, Card, Chip, Empty, H2, Input, Note, Screen, Sheet, toast } from '../../ui/kit';
import { PhotoView, statusOf } from '../chung/chung';
import { KIND, Messages, REQ_STATUS } from '../don-cua-toi/Requests';
import { SlotPicker } from '../don-cua-toi/OrderDetail';
import { useCan } from './Shell';

const CANNED = ['BQL đã nhận, sẽ trả lời trước giờ công bố ạ.', 'Buổi đơn vị muốn đổi đã kín xe, đơn vị chọn buổi khác giúp em ạ.', 'BQL đồng ý, đơn vị xem lại lịch trên web giúp em ạ.', 'Đơn vị bổ sung thêm thông tin giúp em ạ.'];

export function Component() {
  const [open, setOpen] = useState(true), q = useRpc('get_requests', { p_open: open }, { refetchInterval: 20_000 });
  return (
    <Screen wide title="Yêu cầu"><div className="flex gap-2"><Chip on={open} onClick={() => setOpen(true)}>Đang chờ</Chip><Chip on={!open} onClick={() => setOpen(false)}>Đã xong</Chip></div>
      <Load q={q}>{(rows) => (rows.length ? <div className="grid items-start gap-3 lg:grid-cols-2">{rows.map((r) => <Item key={r.id} r={r} />)}</div> : <Empty title={open ? 'Không có yêu cầu nào đang chờ' : 'Chưa có yêu cầu nào'} />)}</Load></Screen>
  );
}
function Item({ r }: { r: Req }) {
  const can = useCan(), act = useAct(), [text, setText] = useState(''), [act2, setAct2] = useState<'yes' | 'no' | null>(null);
  const live = ['open', 'waiting_unit'].includes(r.status), edit = can('map');
  return (
    <Card className="min-w-0 space-y-2.5 p-3.5">
      <div className="flex flex-wrap items-center gap-2"><b className="flex-1 font-semibold">{KIND[r.kind]}{r.kind === 'tip' && r.want_cart ? ` về xe số ${r.want_cart}` : ''}</b><Badge tone={REQ_STATUS[r.status][1]}>{REQ_STATUS[r.status][0]}</Badge></div>
      {r.unit && <p className="text-sm"><b className="font-semibold">{r.unit.name}</b>, {r.unit.contact_name ?? 'chưa ghi người phụ trách'} {r.unit.contact_phone}</p>}
      <p className="num text-sm text-ink-2">{[r.order_code && `Đơn ${r.order_code}`, r.slot, hmDay(r.at)].filter(Boolean).join(', ')}</p>
      {r.want && <Note tone="wait">Muốn chuyển sang <b>{r.want}</b></Note>}{r.kind === 'locked' && r.want_refund && <Note tone="wait">Đơn vị chọn hoàn phí</Note>}
      <Messages r={r} />{r.photo_path && <PhotoView path={r.photo_path} alt="Ảnh kèm yêu cầu" />}
      {!!r.rivals?.length && <div><H2>Ai nộp minh chứng hợp lệ sớm hơn</H2><ol className="divide-y divide-line text-sm">{r.rivals.map((x, i) => <li key={i} className="flex justify-between gap-2 py-1.5"><span>{i + 1}. {x.unit}, {x.slot}<span className="block text-ink-2">{statusOf({ status: x.status, published: true, week: { publish_at: '' } })[0]}</span></span><span className="num shrink-0">{x.proof_at ? `${new Date(Date.parse(x.proof_at) + 7 * 36e5).toISOString().slice(11, 19)}` : 'chưa nộp'}</span></li>)}</ol><p className="text-note text-ink-2">Giờ máy chủ. Giờ in trên biên lai chỉ để tham khảo.</p></div>}
      {live && edit && r.kind !== 'tip' && <><div className="-mx-3.5 flex gap-2 overflow-x-auto px-3.5 big:flex-wrap">{CANNED.map((c) => <Chip key={c} className="max-w-64 text-left big:max-w-full" onClick={() => setText(c)}>{c}</Chip>)}</div>
        <div className="flex items-end gap-2"><div className="flex-1"><Input label="Trả lời" hideLabel placeholder="Trả lời đơn vị" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></div><Button small look="plain" disabled={!text.trim()} busy={act.busy && '…'} onClick={() => act.run(() => call('reply_request', { p_request: r.id, p_body: text }), () => setText(''))}>Gửi</Button></div></>}
      {live && edit && <div className="flex gap-2"><Button small look="plain" className="flex-1" onClick={() => (r.kind === 'tip' ? void act.run(() => call('resolve_request', { p_request: r.id, p_accept: false }), 'Đã đóng tin') : setAct2('no'))}>{r.kind === 'tip' ? 'Bỏ qua' : 'Không đồng ý'}</Button><Button small className="flex-1" disabled={r.kind === 'locked' && r.want_refund === null} onClick={() => (r.kind === 'tip' ? void act.run(() => call('resolve_request', { p_request: r.id, p_accept: true }), 'Đã ghi nhận') : setAct2('yes'))}>{r.kind === 'tip' ? 'Đã xử lý' : 'Đồng ý'}</Button></div>}
      {act2 && <Resolve r={r} yes={act2 === 'yes'} onClose={() => setAct2(null)} />}
    </Card>
  );
}
function Resolve({ r, yes, onClose }: { r: Req; yes: boolean; onClose: () => void }) {
  const act = useAct(), [reply, setReply] = useState(''), move = yes && (r.kind === 'change' || (r.kind === 'locked' && !r.want_refund)), money = yes && (r.kind === 'cancel' || (r.kind === 'locked' && !!r.want_refund));
  const [slot, setSlot] = useState(r.want_session && r.want_cart ? { session_id: r.want_session, cart: r.want_cart } : null), [refund, setRefund] = useState(String(r.refund_offer ?? 0));
  const send = () => act.run(() => call('resolve_request', { p_request: r.id, p_accept: yes, p_reply: reply || null, p_refund: money && !(r.kind === 'locked') ? Number(refund) || 0 : null, p_session: move ? slot?.session_id : null, p_cart: move ? slot?.cart : null }), (x) => { toast(x === 'waiting_head' ? 'Đã đồng ý, chờ Trưởng BQL xác nhận' : 'Đã trả lời đơn vị'); onClose(); });
  return (
    <Sheet title={yes ? 'Đồng ý yêu cầu' : 'Không đồng ý'} onClose={onClose} footer={<Button wide disabled={(!yes && !reply.trim()) || (move && !slot)} busy={act.busy && 'Đang lưu…'} onClick={() => void send()}>{yes ? 'Đồng ý và làm luôn' : 'Trả lời đơn vị'}</Button>}>
      <div className="space-y-4">{move && r.week_id && <SlotPicker weekId={r.week_id} value={slot} onPick={setSlot} />}{money && r.kind !== 'locked' && <Input label="Hoàn phí" inputMode="numeric" className="num" value={vnd(Number(refund) || 0)} onChange={(e) => setRefund(e.target.value.replace(/\D/g, ''))} hint={r.refund_offer ? 'Báo trước đủ giờ, đề xuất hoàn đủ' : 'Báo trễ, đề xuất 0đ. BQL sửa được.'} />}{money && r.kind === 'locked' && <p>Hoàn đủ lệ phí của lượt này.</p>}<Area label={yes ? 'Nhắn đơn vị (không bắt buộc)' : 'Lý do'} value={reply} maxLength={1000} onChange={(e) => setReply(e.target.value)} /></div>
    </Sheet>
  );
}
