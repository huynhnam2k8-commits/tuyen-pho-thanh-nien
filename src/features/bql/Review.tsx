import { ChevronLeft, ChevronRight, FileSpreadsheet, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Load, refresh, showError, useAct, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { call } from '../../data/repository';
import type { ReviewOrder } from '../../data/types';
import { vnd } from '../../domain/money';
import { matchStatement, parseStatement } from '../../domain/statement';
import { dm, fromLocalInput, hm, hmDay, toLocalInput } from '../../domain/time';
import { Area, Badge, Button, Card, Chip, Choice, copyText, Empty, H2, Input, Note, Screen, Select, Sheet, toast } from '../../ui/kit';
import { ItemList } from '../../ui/ItemList';
import { OrderBadge, REASONS, slotText, Zoomable } from '../chung/chung';

const WHY = ['short', 'wrong_text', 'blurry', 'not_receipt', 'reused', 'no_money', 'other'];

export function Component() {
  const [done, setDone] = useState(false), [bank, setBank] = useState(false);
  const q = useRpc('get_review_queue', { p_done: done }, { refetchInterval: 20_000 });
  return (
    <Screen wide title="Duyệt minh chứng" sub={q.data && !done ? `${q.data.orders.length} đơn đang chờ` : undefined} right={<Button small look="text" icon={FileSpreadsheet} onClick={() => setBank(true)}>Sao kê</Button>}>
      <div className="flex gap-2"><Chip on={!done} onClick={() => setDone(false)}>Đang chờ</Chip><Chip on={done} onClick={() => setDone(true)}>Đã xử lý 14 ngày qua</Chip></div>
      <Load q={q} tall rows={1}>{(d) => (d.orders.length ? (done ? <Done rows={d.orders} /> : <Stack key="cho" orders={d.orders} />) : <Empty title={done ? 'Chưa xử lý đơn nào' : 'Xong hết rồi'}>{!done && 'Không còn đơn nào chờ duyệt.'}</Empty>)}</Load>
      {bank && <BankSheet orders={q.data?.orders ?? []} onClose={() => setBank(false)} />}
    </Screen>
  );
}
function Done({ rows }: { rows: ReviewOrder[] }) {
  return <div className="grid gap-2 lg:grid-cols-2">{rows.map((o) => <Card key={o.id} className="p-3"><div className="flex flex-wrap items-center gap-2"><b className="flex-1 font-semibold">{o.unit.name}</b><OrderBadge o={o} /></div><p className="text-sm text-ink-2">{o.bookings.map(slotText).join('; ')}</p><p className="num text-sm">Đơn {o.code}, {vnd(o.amount)}{o.received !== null && `, thực nhận ${vnd(o.received)}`}{o.fix_reason && `. ${REASONS[o.fix_reason] ?? ''}`}</p></Card>)}</div>;
}

/** Thẻ xếp chồng: trên là biên lai, dưới là ba dòng cần so, bốn nút trong tầm ngón cái */
function Stack({ orders }: { orders: ReviewOrder[] }) {
  const [skipped, setSkipped] = useState<string[]>([]), [at, setAt] = useState(0), [ask, setAsk] = useState<'fix' | 'reject' | 'odd' | null>(null);
  const act = useAct();
  const list = useMemo(() => [...orders.filter((o) => !skipped.includes(o.id)), ...orders.filter((o) => skipped.includes(o.id))], [orders, skipped]);
  const o = list[Math.min(at, list.length - 1)], [got, setGot] = useState('');
  useEffect(() => { setGot(o ? String(o.amount) : ''); }, [o?.id]);
  const approve = (received = Number(got)) => { if (!o) return; if (received !== o.amount && ask !== 'odd') return setAsk('odd'); void act.run(() => call('review_order', { p_order: o.id, p_decision: 'approve', p_version: o.version, p_received: received }), () => { setAsk(null); toast(`Đã xác nhận ${o.unit.name}`); }); };
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => { if (ask || (e.target as HTMLElement).closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey) return; const k = e.key.toLowerCase(); if (k === 'd') approve(); else if (k === 'b') setAsk('fix'); else if (k === 'k') setAsk('reject'); else if (e.key === 'ArrowRight') setAt((x) => Math.min(list.length - 1, x + 1)); else if (e.key === 'ArrowLeft') setAt((x) => Math.max(0, x - 1)); else return; e.preventDefault(); };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  if (!o) return null;
  const p = o.proofs?.[0], r = o.record, warned = o.bookings.flatMap((b) => b.items).filter((i) => i.warned.length || i.needs_review);
  const flags = [o.same_image.length > 0 && `Ảnh này đã dùng cho đơn ${o.same_image.map((x) => `${x.code} của ${x.unit}`).join(', ')}`, o.late && 'Nộp sau giờ đóng đăng ký', o.returned_before > 0 && `Đơn vị từng bị trả minh chứng ${o.returned_before} lần`, warned.length > 0 && `Có món cần xem kỹ: ${warned.map((i) => i.name).join(', ')}`].filter(Boolean) as string[];
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
      <div>
        {p ? <Zoomable key={p.path} bucket="minh-chung" path={p.path} alt={`Biên lai của ${o.unit.name}`} className="h-[38dvh] lg:h-[calc(100dvh-230px)]" /> : <Note tone="bad">Đơn này không có ảnh.</Note>}
        <div className="flex items-center justify-between py-1"><Button small look="text" icon={ChevronLeft} disabled={at === 0} onClick={() => setAt(at - 1)}>Trước</Button><span className="num text-sm">{at + 1}/{list.length}{p && `, nộp ${hm(p.at)} ${dm(p.at)}`}</span><Button small look="text" disabled={at >= list.length - 1} onClick={() => setAt(at + 1)}>Sau<ChevronRight size={18} aria-hidden /></Button></div>
      </div>
      <div className="space-y-3 pb-24 lg:pb-0">
        <Card className="divide-y divide-line py-1">
          <div className="flex items-center justify-between py-2"><span className="text-ink-2">Số tiền phải đúng</span><b className="num text-title font-extrabold">{vnd(o.amount)}</b></div>
          <div className="py-2"><span className="block text-sm text-ink-2">Nội dung</span><button type="button" title="Bấm để chép" className="num min-h-8 text-left font-extrabold [overflow-wrap:anywhere]" onClick={() => void copyText(o.transfer_text)}>{o.transfer_text}</button></div>
          <div className="flex items-center justify-between gap-2 py-2"><span className="text-ink-2">Chuyển trong khoảng</span><span className="num text-right font-semibold">{o.origin === 'unit' && !o.published ? `${hm(o.week.open_at)} đến ${hm(o.week.close_at)} ngày ${dm(o.week.close_at)}` : `từ ${hmDay(o.created_at)}`}</span></div>
        </Card>
        {flags.map((f) => <Note key={f} icon={TriangleAlert}>{f}</Note>)}
        <Card className="space-y-2 p-3"><div className="flex items-center gap-2"><b className="flex-1 font-semibold">{o.unit.name}</b><span className="num text-sm text-ink-2">STT {o.queue_no}, đơn {o.code}</span></div>
          {o.bookings.filter((b) => b.active).map((b) => <p key={b.id}>{slotText(b)}</p>)}
          <ItemList items={o.bookings[0]?.items ?? []} />
          {o.equipment.length > 0 && <p className="text-sm">Thiết bị: {o.equipment.map((e) => `${e.quantity} ${e.label.toLowerCase()}`).join(', ')}</p>}
          <p className="text-sm text-ink-2">Học kỳ này: {r.reminders + r.minor} nhắc nhở, {r.repeat + r.serious} vi phạm, {r.late_reports} báo cáo trễ. Phụ trách: {o.unit.contact_name ?? 'chưa ghi'}, {o.unit.contact_phone ?? 'chưa có số'}</p></Card>
        <Input label="Số tiền thực nhận" inputMode="numeric" className="num" value={got ? vnd(Number(got)) : ''} onChange={(e) => setGot(e.target.value.replace(/\D/g, '').slice(0, 9))} hint={Number(got) > o.amount ? `Dư ${vnd(Number(got) - o.amount)}, tự tạo khoản chờ hoàn` : undefined} />
        <div className="fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-10 grid grid-cols-[1fr_1fr_1.4fr] gap-2 border-t border-line bg-card p-3 big:static big:grid-cols-1 lg:static lg:grid-cols-4 lg:border-0 lg:bg-transparent lg:p-0">
          <div className="hidden lg:contents"><Button look="plain" className="px-2 text-sm" onClick={() => setSkipped((s) => [...s.filter((x) => x !== o.id), o.id])}>Để sau</Button></div>
          <Button look="plain" className="px-1 text-sm" title="Phím K" onClick={() => setAsk('reject')}>Chưa hợp lệ</Button><Button look="plain" className="px-2 text-sm" title="Phím B" onClick={() => setAsk('fix')}>Trả lại</Button><Button className="px-2" title="Phím D" busy={act.busy && 'Đang lưu…'} onClick={() => approve()}>Đã xác nhận</Button>
        </div>
        <div className="lg:hidden"><Button look="text" wide small onClick={() => setSkipped((s) => [...s.filter((x) => x !== o.id), o.id])}>Để sau, xem đơn kế</Button></div>
        <p className="hidden text-sm text-ink-2 lg:block">Phím tắt: D xác nhận, B trả lại, K chưa hợp lệ, mũi tên chuyển đơn.</p>
      </div>
      {ask === 'odd' && <OddSheet o={o} got={Number(got)} busy={act.busy} onClose={() => setAsk(null)} onOk={(note) => void act.run(() => call('review_order', { p_order: o.id, p_decision: 'approve', p_version: o.version, p_received: Number(got), p_note: note }), () => setAsk(null))} />}
      {(ask === 'fix' || ask === 'reject') && <SendBack o={o} kind={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
function OddSheet({ o, got, busy, onOk, onClose }: { o: ReviewOrder; got: number; busy: boolean; onOk: (note: string) => void; onClose: () => void }) {
  const [note, setNote] = useState(''), less = got < o.amount;
  return <Sheet title={less ? 'Nhận thiếu tiền' : 'Chuyển dư'} onClose={onClose} footer={<Button wide disabled={less && !note.trim()} busy={busy && 'Đang lưu…'} onClick={() => onOk(note)}>Vẫn xác nhận đơn</Button>}><p>Đơn {vnd(o.amount)}, thực nhận {vnd(got)}. {less ? `Thiếu ${vnd(o.amount - got)}. Ghi lý do vẫn xác nhận.` : `Web tạo khoản chờ hoàn ${vnd(got - o.amount)}.`}</p>{less && <Area label="Lý do" value={note} onChange={(e) => setNote(e.target.value)} />}</Sheet>;
}
function SendBack({ o, kind, onClose }: { o: ReviewOrder; kind: 'fix' | 'reject'; onClose: () => void }) {
  const act = useAct(), limit = o.published ? Math.min(...o.bookings.filter((b) => b.active).map((b) => Date.parse(b.starts_at))) : Date.parse(o.week.review_by);
  const evening = Date.parse(toLocalInput(now()).slice(0, 10) + 'T22:00:00+07:00');
  const [why, setWhy] = useState(''), [note, setNote] = useState(''), [until, setUntil] = useState(toLocalInput(Math.min(limit, evening > now() + 18e5 ? evening : now() + 72e5))), [paid, setPaid] = useState<'y' | 'n' | null>(null), [back, setBack] = useState(String(o.amount));
  const send = () => act.run(() => call('review_order', { p_order: o.id, p_decision: kind, p_version: o.version, p_reason: why, p_note: note, p_fix_until: kind === 'fix' ? fromLocalInput(until) : null, p_received: kind === 'reject' && paid === 'y' ? o.amount : null, p_refund: kind === 'reject' && paid === 'y' ? Number(back) || 0 : 0 }), onClose);
  return (
    <Sheet title={kind === 'fix' ? 'Trả lại để bổ sung' : 'Chưa hợp lệ'} onClose={onClose} footer={<Button wide look={kind === 'reject' ? 'danger' : 'main'} disabled={!why || (why === 'other' && !note.trim()) || (kind === 'reject' && !paid)} busy={act.busy && 'Đang gửi…'} onClick={() => void send()}>{kind === 'fix' ? 'Trả lại cho đơn vị' : 'Báo đơn chưa hợp lệ và nhả xe'}</Button>}>
      <div className="space-y-4"><Select label="Lý do" value={why} onChange={(e) => setWhy(e.target.value)}><option value="">Chọn lý do</option>{WHY.map((k) => <option key={k} value={k}>{REASONS[k]}</option>)}</Select><Area label="Nhắn đơn vị" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        {kind === 'fix' ? <Input label="Hạn bổ sung" type="datetime-local" value={until} max={toLocalInput(limit)} onChange={(e) => setUntil(e.target.value)} hint={`Muộn nhất ${hmDay(limit)}`} />
          : <><Choice label="Tiền đã về tài khoản chưa?" value={paid} options={[['n', 'Chưa thấy tiền'], ['y', 'Đã về']]} onChange={setPaid} />{paid === 'y' && <Input label="Hoàn cho đơn vị bao nhiêu?" inputMode="numeric" className="num" value={vnd(Number(back))} onChange={(e) => setBack(e.target.value.replace(/\D/g, ''))} />}</>}</div>
    </Sheet>
  );
}

/** Đối soát ngay trong trình duyệt: sao kê không gửi lên máy chủ, không lưu lại */
function BankSheet({ orders, onClose }: { orders: ReviewOrder[]; onClose: () => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [off, setOff] = useState<string[]>([]);
  const r = useMemo(() => matchStatement(parseStatement(text), orders), [text, orders]);
  const byId = (id: string) => orders.find((o) => o.id === id)!, ok = r.matched.filter((m) => !off.includes(m.order.id));
  const run = async () => { setBusy(true); let n = 0; for (const m of ok) { const o = byId(m.order.id); try { await call('review_order', { p_order: o.id, p_decision: 'approve', p_version: o.version, p_received: o.amount }); n++; } catch (e) { showError(e); } } setBusy(false); void refresh(); toast(`Đã xác nhận ${n} đơn`); onClose(); };
  return (
    <Sheet title="Đối soát theo sao kê" onClose={onClose} footer={ok.length ? <Button wide busy={busy && 'Đang duyệt…'} onClick={() => void run()}>Xác nhận {ok.length} đơn khớp</Button> : undefined}>
      <div className="space-y-4"><p className="text-sm">Dán các dòng chép từ sao kê, hoặc chọn tệp CSV. Web so ngay trên máy này, không gửi sao kê đi đâu và không lưu lại.</p>
        <Area label="Các dòng sao kê" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-blue-deep underline"><input type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" onChange={(e) => void e.target.files?.[0]?.text().then(setText)} />Chọn tệp CSV</label>
        {text.trim() && <>
          <H2>Khớp số tiền và nội dung ({r.matched.length})</H2>{r.matched.map((m) => { const o = byId(m.order.id), on = !off.includes(o.id); return <label key={o.id} className="flex min-h-11 items-center gap-3 border-b border-line py-1.5"><input type="checkbox" checked={on} className="size-5 accent-[var(--blue)]" onChange={() => setOff((x) => (on ? [...x, o.id] : x.filter((y) => y !== o.id)))} /><span className="min-w-0 flex-1"><b className="font-semibold">{o.unit.name}</b><span className="num block text-sm text-ink-2">{o.transfer_text}, {vnd(o.amount)}</span></span>{o.same_image.length > 0 && <Badge tone="warn">Ảnh trùng</Badge>}</label>; })}
          {r.wrongAmount.length > 0 && <><H2>Đúng nội dung, sai số tiền ({r.wrongAmount.length})</H2>{r.wrongAmount.map((m) => <p key={m.order.id} className="text-sm">{byId(m.order.id).unit.name}: đơn {vnd(m.order.amount)}, sao kê có {m.line.amounts.map(vnd).join(' / ') || 'không đọc được số tiền'}</p>)}</>}
          {r.missing.length > 0 && <><H2>Chưa thấy trong sao kê ({r.missing.length})</H2>{r.missing.map((m) => <p key={m.id} className="text-sm">{byId(m.id).unit.name}, {m.transfer_text}</p>)}</>}
          {r.extra.length > 0 && <><H2>Dòng sao kê không khớp đơn nào ({r.extra.length})</H2>{r.extra.slice(0, 20).map((l, i) => <p key={i} className="text-note text-ink-2 [overflow-wrap:anywhere]">{l.raw}</p>)}</>}
        </>}</div>
    </Sheet>
  );
}
