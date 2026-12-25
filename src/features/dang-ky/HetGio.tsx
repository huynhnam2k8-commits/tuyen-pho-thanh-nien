import { TimerOff } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Load, refresh, showError, useAct, useMe, useWeekMap } from '../../app/query';
import { AppError } from '../../data/errors';
import { usePhotoSlot, type Photo } from '../../data/photo';
import { call } from '../../data/repository';
import type { Order } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayShort, partWord } from '../../domain/time';
import { Button, Card, Chip, Note, Screen, toast } from '../../ui/kit';
import { StreetMap } from '../../ui/StreetMap';
import { PhotoField, slotText } from '../chung/chung';
import { freeCarts, stallsOf } from './ChonCho';

/** Hết giờ giữ: không xóa gì cả. Đã chuyển tiền thì lấy lại xe, đổi xe, hoặc xin hoàn; tiền không bao giờ mất dấu. */
export function OutOfTime({ order: o }: { order: Order }) {
  const go = useNavigate(), act = useAct();
  const [paid, setPaid] = useState(false), [lost, setLost] = useState<{ photo: Photo; closed: boolean } | null>(null);
  const idem = useRef(crypto.randomUUID());
  const slots = o.bookings.filter((b) => b.released === 'expired' || b.active);
  const send = (photo: Photo) => call('attach_proof', { p_order: o.id, p_path: photo.path, p_sha256: photo.sha256, p_idem: idem.current }).then(() => { toast('Lấy lại được đúng xe cũ, bạn đi tiếp nhé'); return refresh(); }).catch((e) => {
    if (e instanceof AppError && ['SLOT_LOST', 'CLOSED', 'LIMIT_SESSION', 'OTHER_DRAFT_OPEN'].includes(e.code)) { if (e.code === 'OTHER_DRAFT_OPEN') showError(e); setLost({ photo, closed: e.code === 'CLOSED' }); } else showError(e);
  });
  const slot = usePhotoSlot({ key: 'don-' + o.id, bucket: 'minh-chung', folder: `${o.unit.id}/${o.id}`, maxSide: 1600, onReady: (p) => void send(p) });
  const claim = (choice: 'refund' | 'switch', picks?: { session_id: string; cart_id: number }[]) => act.run(() => call('claim_paid_expired', { p_order: o.id, p_path: lost!.photo.path, p_sha256: lost!.photo.sha256, p_idem: idem.current, p_choice: choice, p_slots: picks }),
    () => { if (choice === 'refund') { toast('Đã gửi BQL xét hoàn phí'); void go(`/don/${o.id}`, { replace: true }); } else { toast('Đã đổi xe, nhớ bấm Gửi đăng ký'); void go(`/dang-ky/${o.id}/minh-chung`, { replace: true }); } });
  return (
    <Screen title="Hết giờ giữ xe" back="/">
      <Card className="text-center"><TimerOff size={40} className="mx-auto text-ink-2" aria-hidden /><p className="mt-2 text-lg font-semibold">Đơn {o.code} đã hết giờ giữ</p><p className="text-ink-2">{slots.map(slotText).join('; ')}</p></Card>
      {o.refunds.length > 0 ? <Note tone="wait">BQL đang xét hoàn {vnd(o.refunds[0].amount)} cho đơn này.</Note>
        : lost ? <Lost o={o} n={slots.length} closed={lost.closed} busy={act.busy} onRefund={() => void claim('refund')} onSwitch={(p) => void claim('switch', p)} />
        : paid ? <PhotoField slot={slot} big label="Chọn ảnh biên lai" hint="Web thử lấy lại đúng các xe cũ cho bạn" />
        : <div className="space-y-2"><Button wide onClick={() => setPaid(true)}>Tôi đã chuyển tiền rồi</Button><Button wide look="plain" onClick={() => void go('/dang-ky')}>Chưa chuyển, chọn lại xe</Button></div>}
    </Screen>
  );
}
function Lost({ o, n, closed, busy, onRefund, onSwitch }: { o: Order; n: number; closed: boolean; busy: boolean; onRefund: () => void; onSwitch: (p: { session_id: string; cart_id: number }[]) => void }) {
  const { data: me } = useMe();
  const map = useWeekMap(o.week.id), carts = me?.carts ?? [];
  const [i, setI] = useState(0), [picks, setPicks] = useState<Record<string, number>>({});
  const list = Object.entries(picks).map(([session_id, cart_id]) => ({ session_id, cart_id }));
  return (
    <div className="space-y-4">
      <Note>{closed ? 'Đăng ký đã đóng nên không lấy lại xe được.' : 'Xe cũ đã có đơn vị khác. Chọn xe khác với chính biên lai này, hoặc xin hoàn phí.'}</Note>
      {!closed && <Load q={map} tall rows={1}>{(d) => <>
        <p className="font-semibold">Chọn đúng {n} lượt ({list.length}/{n})</p>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4">{d.sessions.map((s, k) => <Chip key={s.id} on={k === i} disabled={!s.closes_at} tone={s.part === 'S' ? 'morning' : 'afternoon'} onClick={() => setI(k)}>{dayShort(s.date)} {partWord(s.part)}<span className="block text-note font-normal">còn {freeCarts(d, k, carts).length}</span></Chip>)}</div>
        <StreetMap flipped={me?.flipped} stalls={stallsOf(d, i, carts, picks[d.sessions[i].id] ? [picks[d.sessions[i].id]] : [])} onPick={(c) => { const sid = d.sessions[i].id; if (!freeCarts(d, i, carts).includes(c)) return; setPicks((p) => { const { [sid]: cur, ...rest } = p; if (cur === c) return rest; return Object.keys(rest).length < n ? { ...rest, [sid]: c } : p; }); }} />
        <Button wide disabled={list.length !== n} busy={busy && 'Đang đổi…'} onClick={() => onSwitch(list)}>Đổi sang {n} lượt này</Button>
      </>}</Load>}
      <Button wide look="plain" busy={busy && 'Đang gửi…'} onClick={onRefund}>Xin hoàn {vnd(o.amount)}</Button>
    </div>
  );
}
