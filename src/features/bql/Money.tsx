import { useState } from 'react';
import { Load, useAct, useRpc } from '../../app/query';
import { usePhotoSlot, useUploading } from '../../data/photo';
import { call } from '../../data/repository';
import type { Refund } from '../../data/types';
import { vnd } from '../../domain/money';
import { hmDay } from '../../domain/time';
import { Area, Badge, Button, Chip, Empty, Input, Note, Rows, Screen, Sheet } from '../../ui/kit';
import { PhotoField, PhotoView, REASONS, REFUND_NAME } from '../chung/chung';
import { useCan } from './Shell';

export function Refunds() {
  const q = useRpc('get_refunds'), [done, setDone] = useState(false), [open, setOpen] = useState<Refund | null>(null);
  return (
    <Screen wide title="Hoàn phí" sub={q.data ? `Còn phải hoàn ${vnd(q.data.left)}` : undefined}>
      <Note tone="wait">Tiền hoàn chuyển bên ngoài web, về đúng tài khoản đã chuyển tới theo sao kê. Web không hỏi và không lưu số tài khoản của đơn vị.</Note>
      <div className="flex gap-2"><Chip on={!done} onClick={() => setDone(false)}>Đang chờ</Chip><Chip on={done} onClick={() => setDone(true)}>Đã xong</Chip></div>
      <Load q={q}>{({ rows }) => { const list = rows.filter((r) => ['checking', 'pending'].includes(r.status) !== done); return list.length ? <div className="grid gap-3 lg:grid-cols-2">{list.map((r) => <button key={r.id} type="button" onClick={() => setOpen(r)} className="rounded-card border border-line bg-card p-3.5 text-left"><span className="flex items-center gap-2"><b className="flex-1 font-semibold">{r.unit}</b><b className="num text-lg font-extrabold">{vnd(r.amount)}</b></span><span className="block text-sm">{REASONS[r.reason] ?? r.reason}{r.slot && `, ${r.slot}`}</span><span className="mt-1 flex items-center gap-2"><Badge tone={REFUND_NAME[r.status][1]}>{REFUND_NAME[r.status][0]}</Badge><span className="num text-note text-ink-2">Đơn {r.code}, {hmDay(r.at)}</span></span></button>)}</div> : <Empty title={done ? 'Chưa hoàn khoản nào' : 'Không có khoản nào chờ hoàn'} />; }}</Load>
      {open && <RefundSheet r={open} onClose={() => setOpen(null)} />}
    </Screen>
  );
}
function RefundSheet({ r, onClose }: { r: Refund; onClose: () => void }) {
  const act = useAct(), can = useCan(), [amount, setAmount] = useState(String(r.amount)), [note, setNote] = useState(r.note ?? ''), [photo, setPhoto] = useState<string>(), up = useUploading();
  const slot = usePhotoSlot({ key: 'hoan-' + r.id, bucket: 'minh-chung', folder: 'bql/hoan-phi', maxSide: 1600, onReady: (p) => setPhoto(p.path) }), n = Number(amount) || 0;
  return (
    <Sheet title={`Hoàn phí ${r.unit}`} onClose={onClose} footer={r.status === 'checking' ? <Button wide busy={act.busy && 'Đang lưu…'} disabled={n === 0 && !note.trim()} onClick={() => act.run(() => call('decide_refund', { p_refund: r.id, p_amount: n, p_note: note || null }), onClose)}>{n ? `Đồng ý hoàn ${vnd(n)}` : 'Không hoàn'}</Button> : r.status === 'pending' && can('fee') ? <div className="flex gap-2"><Button look="plain" className="flex-1" disabled={n === r.amount || act.busy} onClick={() => act.run(() => call('decide_refund', { p_refund: r.id, p_amount: n, p_note: note || null }), onClose)}>Sửa số tiền</Button><Button className="flex-1" disabled={n !== r.amount} busy={up || (act.busy && 'Đang lưu…')} onClick={() => act.run(() => call('mark_refund_done', { p_refund: r.id, p_evidence: photo }), onClose)}>Đã hoàn</Button></div> : undefined}>
      <div className="space-y-4"><Rows items={[['Lý do', REASONS[r.reason] ?? r.reason], ['Tiền của đơn', vnd(r.paid)], ['Thực nhận', r.received === null ? 'chưa đối chiếu' : vnd(r.received)], ['Nội dung đã chuyển', r.transfer_text], ['Người phụ trách', `${r.contact_name ?? 'chưa ghi'} ${r.contact_phone ?? ''}`]]} />
        {['checking', 'pending'].includes(r.status) ? <><Input label="Số tiền hoàn" inputMode="numeric" className="num" value={vnd(n)} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /><Area label="Ghi chú cho đơn vị" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />{r.status === 'pending' && <PhotoField slot={slot} label="Ảnh đã chuyển hoàn (không bắt buộc)" />}{r.status === 'checking' && <Note>Đối chiếu sao kê xem tiền đã về chưa rồi mới chốt số tiền.</Note>}</> : <>{r.note && <p>{r.note}</p>}{r.done_at && <p>Đã hoàn lúc {hmDay(r.done_at)}</p>}{r.evidence_path && <PhotoView bucket="minh-chung" path={r.evidence_path} alt="Ảnh đã hoàn" />}</>}</div>
    </Sheet>
  );
}
