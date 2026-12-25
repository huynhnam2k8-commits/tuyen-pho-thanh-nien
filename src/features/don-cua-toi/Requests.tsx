import { useState } from 'react';
import { Load, useAct, useRpc } from '../../app/query';
import { call } from '../../data/repository';
import type { Req } from '../../data/types';
import { hmDay } from '../../domain/time';
import { Area, Badge, Button, Card, Empty, Input, Note, Screen, Sheet, type Tone } from '../../ui/kit';
import { SlotPicker } from './OrderDetail';

export const KIND: Record<Req['kind'], string> = { change: 'Xin đổi chỗ', cancel: 'Xin hủy buổi', supplement: 'Bổ sung', other: 'Hỏi BQL', complaint: 'Phản ánh kết quả', locked: 'Buổi bị khóa', tip: 'Khách báo tin' };
export const REQ_STATUS: Record<Req['status'], [string, Tone]> = { open: ['Chờ BQL', 'wait'], waiting_unit: ['Chờ đơn vị chọn', 'warn'], waiting_head: ['Chờ Trưởng BQL xác nhận', 'wait'], accepted: ['Đã đồng ý', 'ok'], declined: ['Không đồng ý', 'bad'], closed: ['Đã đóng', 'mute'] };

export function Component() {
  const q = useRpc('get_my_requests', undefined, { refetchInterval: 30_000 });
  const [ask, setAsk] = useState(false);
  return (
    <Screen title="Yêu cầu" back="/don" footer={<Button wide onClick={() => setAsk(true)}>Nhắn BQL</Button>}>
      <Load q={q}>{(rows) => (rows.length ? <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">{rows.map((r) => <Thread key={r.id} r={r} />)}</div> : <Empty title="Chưa có yêu cầu nào">Muốn đổi chỗ hoặc hủy buổi, mở đơn rồi bấm Xin đổi chỗ hay Xin hủy buổi.</Empty>)}</Load>
      {ask && <AskBql onClose={() => setAsk(false)} />}
    </Screen>
  );
}
export function Messages({ r }: { r: Req }) {
  return <>{r.reason && <p className="[overflow-wrap:anywhere]">{r.kind === 'locked' ? <Note tone="bad">{r.reason}</Note> : r.reason}</p>}{r.messages.map((m, i) => <div key={i} className={`max-w-[88%] rounded-btn px-3 py-2 text-sm ${m.from_staff ? 'bg-wait' : 'ml-auto bg-morning'}`}><p className="text-note font-semibold">{m.author}, {hmDay(m.at)}</p><p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.body}</p></div>)}</>;
}
function Thread({ r }: { r: Req }) {
  const act = useAct();
  const [text, setText] = useState(''), [pick, setPick] = useState(false), [slot, setSlot] = useState<{ session_id: string; cart: number } | null>(null);
  const orders = useRpc('get_my_orders', undefined, { enabled: pick });
  const week = orders.data?.orders.find((o) => o.id === r.order_id)?.week.id;
  const send = (body: string, extra = {}) => act.run(() => call('reply_request', { p_request: r.id, p_body: body, ...extra }), () => { setText(''); setPick(false); });
  const live = ['open', 'waiting_unit', 'waiting_head'].includes(r.status);
  return (
    <Card className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2"><b className="font-semibold">{KIND[r.kind]}</b><Badge tone={REQ_STATUS[r.status][1]}>{REQ_STATUS[r.status][0]}</Badge></div>
      {(r.slot || r.want) && <p className="text-sm text-ink-2">{r.slot}{r.want && <> sang <b className="font-semibold text-ink">{r.want}</b></>}</p>}
      <Messages r={r} />
      {r.kind === 'locked' && r.status === 'waiting_unit' && <div className="grid grid-cols-2 gap-2"><Button small busy={act.busy && 'Đang gửi…'} onClick={() => void send('Đơn vị xin hoàn phí.', { p_want_refund: true })}>Xin hoàn phí</Button><Button small look="plain" onClick={() => setPick(true)}>Đổi sang buổi khác</Button></div>}
      {live && r.status !== 'waiting_unit' && <div className="flex items-end gap-2"><div className="flex-1"><Input label="Nhắn thêm" hideLabel placeholder="Nhắn thêm cho BQL" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></div><Button small disabled={!text.trim()} busy={act.busy && '…'} onClick={() => void send(text)}>Gửi</Button></div>}
      {pick && <Sheet title="Chọn buổi thay thế" onClose={() => setPick(false)} footer={<Button wide disabled={!slot} busy={act.busy && 'Đang gửi…'} onClick={() => void send('Đơn vị xin đổi sang buổi khác.', { p_want_refund: false, p_want_session: slot!.session_id, p_want_cart: slot!.cart })}>Gửi BQL</Button>}>{week && <SlotPicker weekId={week} value={slot} onPick={setSlot} />}</Sheet>}
    </Card>
  );
}
function AskBql({ onClose }: { onClose: () => void }) {
  const act = useAct();
  const [text, setText] = useState(''), [id] = useState(() => crypto.randomUUID());
  return <Sheet title="Nhắn BQL" onClose={onClose} footer={<Button wide disabled={text.trim().length < 3} busy={act.busy && 'Đang gửi…'} onClick={() => act.run(() => call('create_request', { p_id: id, p_kind: 'other', p_order: null, p_booking: null, p_reason: text }), onClose)}>Gửi</Button>}><Area label="Nội dung" rows={5} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /></Sheet>;
}
