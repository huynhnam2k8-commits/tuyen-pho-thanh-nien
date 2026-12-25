import { Plus, Printer, QrCode, Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import site from '../../../site.json';
import { Load, qc, showError, useAct, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { AppError } from '../../data/errors';
import { usePhotoSlot } from '../../data/photo';
import { call } from '../../data/repository';
import type { AffectedSlot, CartPlace, CartsAdmin, Damage } from '../../data/types';
import { vnd } from '../../domain/money';
import { fromLocalInput, hmDay, toLocalInput } from '../../domain/time';
import { Area, Badge, Button, Card, Choice, Empty, H2, Input, LinkButton, Note, Rows, Screen, Select, Sheet, Tick, toast } from '../../ui/kit';
import { StreetMap } from '../../ui/StreetMap';
import { PhotoField, Photos, PhotoView } from '../chung/chung';
import { Qr } from '../dang-ky/qr';
import { useCan } from './Shell';

export function Carts() {
  const q = useRpc('get_carts', undefined, { refetchInterval: 60_000 }), can = useCan(), [open, setOpen] = useState<Damage | null>(null), [out, setOut] = useState<number | null>(null), [print, setPrint] = useState(false), [report, setReport] = useState(false), act = useAct();
  return (
    <Screen wide title="Xe và hư hỏng" right={<Button small look="text" icon={QrCode} onClick={() => setPrint(true)}>In mã dán xe</Button>}>
      <Load q={q} rows={4}>{(d) => <div className="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <div className="space-y-5"><Places d={d} />
          <section><H2 right={can('map') && <Button small look="text" icon={Plus} onClick={() => setOut(1)}>Báo sửa xe</Button>}>Xe đang sửa, sắp sửa</H2>{d.outages.length ? <Card className="divide-y divide-line py-1">{d.outages.map((o) => <div key={o.id} className="flex items-center gap-2 py-2"><div className="flex-1"><b className="font-semibold">Xe số {o.cart}: {o.reason}</b><p className="num text-sm text-ink-2">{hmDay(o.starts_at)} đến {hmDay(o.ends_at)}</p></div>{can('map') && <Button small look="plain" busy={act.busy && '…'} onClick={() => act.run(() => call('end_cart_outage', { p_outage: o.id }), 'Xe dùng lại được')}>Dùng lại</Button>}</div>)}</Card> : <p className="text-ink-2">Cả 6 xe đang dùng được.</p>}</section></div>
        <section><H2 right={<Button small look="text" icon={Plus} onClick={() => setReport(true)}>Ghi chỗ hỏng</Button>}>Hồ sơ hỏng</H2>{d.damages.length ? <div className="space-y-2">{d.damages.map((x) => <button key={x.id} type="button" onClick={() => setOpen(x)} className="block w-full rounded-card border border-line bg-card p-3 text-left"><span className="flex items-center gap-2"><b className="flex-1 font-semibold">{x.cart_id ? `Xe số ${x.cart_id}` : 'Cơ sở vật chất'}: {x.part}</b><Badge tone={x.status === 'new' ? 'bad' : x.status === 'repairing' ? 'warn' : 'ok'}>{x.status === 'new' ? 'Mới báo' : x.status === 'repairing' ? 'Đang sửa' : 'Xong'}</Badge></span><span className="text-sm text-ink-2">{[x.unit, hmDay(x.created_at)].filter(Boolean).join(', ')}</span></button>)}</div> : <Empty title="Chưa có chỗ hỏng nào" />}</section>
        {open && <DamageSheet d={d.damages.find((x) => x.id === open.id)!} onOut={(c) => { setOpen(null); setOut(c); }} onClose={() => setOpen(null)} />}
        {out !== null && <OutageSheet cart={out} onClose={() => setOut(null)} />}
        {report && <NewDamage onClose={() => setReport(false)} />}
      </div>}</Load>
      {print && <Stickers onClose={() => setPrint(false)} />}
    </Screen>
  );
}
/** Gán xe số mấy đứng chỗ nào: bấm hai xe để đổi chỗ, hoặc kéo thả trên máy tính */
function Places({ d }: { d: CartsAdmin }) {
  const [places, setPlaces] = useState<CartPlace[]>(d.carts), [flip, setFlip] = useState(d.flipped), [first, setFirst] = useState<number | null>(null), act = useAct(), can = useCan();
  const dirty = JSON.stringify(places) !== JSON.stringify(d.carts) || flip !== d.flipped;
  const swap = (a: number, b: number) => setPlaces((p) => { const x = p.find((c) => c.id === a)!, y = p.find((c) => c.id === b)!; return p.map((c) => (c.id === a ? { ...c, side: y.side, pos: y.pos } : c.id === b ? { ...c, side: x.side, pos: x.pos } : c)); });
  return <section><H2>Xe số mấy đứng chỗ nào</H2><StreetMap flipped={flip} compact stalls={places.map((c) => ({ cart: c.id, side: c.side, pos: c.pos, state: 'free' as const, title: `Xe số ${c.id}`, selected: first === c.id }))} onPick={can('map') ? (c) => { if (first === null) setFirst(c); else { if (first !== c) swap(first, c); setFirst(null); } } : undefined} />
    {can('map') && <div className="mt-2 flex flex-wrap items-center gap-2"><p className="w-full text-sm text-ink-2">Bấm hai xe để đổi chỗ cho nhau. Phải khớp số dán thật trên xe.</p><Button small look="plain" onClick={() => setFlip(!flip)}>Đổi chiều nhìn</Button><Button small disabled={!dirty} busy={act.busy && 'Đang lưu…'} onClick={() => act.run(() => call('set_cart_places', { p_places: places.map((c) => ({ id: c.id, side: c.side, position: c.pos })), p_flipped: flip }), () => { toast('Đã lưu sơ đồ'); void qc.invalidateQueries({ queryKey: ['me'] }); })}>Lưu sơ đồ</Button></div>}</section>;
}
function OutageSheet({ cart, onClose }: { cart: number; onClose: () => void }) {
  const [f, setF] = useState({ cart, from: toLocalInput(now()), to: toLocalInput(now() + 2 * 864e5), why: '' }), [hit, setHit] = useState<AffectedSlot[] | null>(null), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setHit(null); try { await call('set_cart_outage', { p_cart: f.cart, p_from: fromLocalInput(f.from), p_to: fromLocalInput(f.to), p_reason: f.why }); void qc.invalidateQueries(); toast('Đã ghi, sơ đồ hiện xe đang sửa'); onClose(); } catch (e) { if (e instanceof AppError && e.code === 'CART_HAS_BOOKINGS') setHit(e.detail.rows); else showError(e); } finally { setBusy(false); } };
  return <Sheet title="Xe đang sửa" onClose={onClose} footer={<Button wide disabled={!f.why.trim()} busy={busy && 'Đang lưu…'} onClick={() => void save()}>Ngưng dùng xe trong khoảng này</Button>}><div className="space-y-4"><Select label="Xe" value={f.cart} onChange={(e) => setF({ ...f, cart: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Xe số {n}</option>)}</Select><Input label="Từ" type="datetime-local" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /><Input label="Đến" type="datetime-local" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /><Input label="Lý do" value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} />{hit && <Hit rows={hit} />}</div></Sheet>;
}
const Hit = ({ rows }: { rows: AffectedSlot[] }) => <Note tone="bad"><b>Chuyển các đơn vị này sang chỗ khác hoặc hoàn phí trước:</b><ul className="mt-1">{rows.map((r) => <li key={r.booking_id}>{r.slot}: {r.unit}</li>)}</ul><LinkButton small look="plain" className="mt-2" to="/bql/so-do">Mở Sơ đồ tuần</LinkButton></Note>;
function DamageSheet({ d, onOut, onClose }: { d: Damage; onOut: (cart: number) => void; onClose: () => void }) {
  const act = useAct(), can = useCan(), edit = can('map'), [usable, setUsable] = useState<'y' | 'n' | null>(d.usable === null ? null : d.usable ? 'y' : 'n'), [cost, setCost] = useState(d.actual_cost === null ? '' : String(d.actual_cost)), [fix, setFix] = useState(d.resolution ?? ''), [hit, setHit] = useState<AffectedSlot[] | null>(null);
  const save = (status: string) => act.run(() => call('update_damage', { p_id: d.id, p_status: status, p_usable: usable === null ? null : usable === 'y', p_cost: cost === '' ? null : Number(cost), p_resolution: fix || null }), (rows) => { toast('Đã lưu'); if (usable === 'n' && status !== 'done') setHit(rows); else onClose(); });
  return (
    <Sheet title={`${d.cart_id ? `Xe số ${d.cart_id}` : 'Cơ sở vật chất'}: ${d.part}`} onClose={onClose} footer={edit && d.status !== 'done' ? <div className="flex gap-2"><Button look="plain" className="flex-1" busy={act.busy && '…'} disabled={d.cart_id !== null && usable === null} onClick={() => void save('repairing')}>Lưu, đang sửa</Button><Button className="flex-1" busy={act.busy && '…'} onClick={() => void save('done')}>Đã xong</Button></div> : undefined}>
      <div className="space-y-4"><p>{d.description}</p><Photos paths={d.photo_paths} alt="Ảnh chỗ hỏng" /><Rows items={[['Người báo', d.unit ?? 'BQL'], ['Lúc', hmDay(d.created_at)], ...(d.slot ? [['Buổi bán', d.slot] as [string, string]] : [])]} />
        {d.before && <div><p className="mb-1 text-sm font-semibold">Lúc nhận xe</p><div className="flex items-center gap-3">{d.before.photo_path && <PhotoView path={d.before.photo_path} alt="Ảnh lúc nhận xe" />}<p className="text-sm">{d.before.condition === 'damaged' ? `Đã có chỗ hư: ${d.before.note ?? ''}` : 'Đơn vị ghi xe bình thường'}</p></div></div>}
        {d.unit_reply && <Note tone="wait">Đơn vị giải thích: {d.unit_reply}</Note>}
        {edit && d.status !== 'done' ? <>{d.cart_id && <Choice label="Xe còn dùng được không?" value={usable} options={[['y', 'Vẫn dùng được'], ['n', 'Ngưng dùng xe']]} onChange={setUsable} />}<Input label="Chi phí sửa thực tế" inputMode="numeric" className="num" value={cost === '' ? '' : vnd(Number(cost))} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} hint="Tiền bồi thường trao đổi bên ngoài web" /><Area label="Cách khắc phục" rows={2} value={fix} onChange={(e) => setFix(e.target.value)} /></> : <Rows items={[['Chi phí thực tế', d.actual_cost === null ? 'chưa ghi' : vnd(d.actual_cost)], ['Cách khắc phục', d.resolution ?? 'chưa ghi']]} />}
        {hit && (hit.length ? <Hit rows={hit} /> : <Note tone="ok">Không có lượt nào sắp tới dùng xe này.</Note>)}{hit && d.cart_id && <Button wide icon={Wrench} onClick={() => onOut(d.cart_id!)}>Đặt khoảng ngưng dùng xe</Button>}
        <p className="text-note text-ink-2">Web không tự kết luận ai có lỗi.</p></div>
    </Sheet>
  );
}
function NewDamage({ onClose }: { onClose: () => void }) {
  const act = useAct(), [f, setF] = useState({ cart: '1', part: '', text: '' }), [photo, setPhoto] = useState<string>(), [id] = useState(() => crypto.randomUUID()), slot = usePhotoSlot({ key: 'hong-bql', bucket: 'hinh', folder: 'bql/hong', onReady: (p) => setPhoto(p.path) });
  return <Sheet title="Ghi chỗ hỏng" onClose={onClose} footer={<Button wide disabled={!f.part.trim()} busy={act.busy && 'Đang lưu…'} onClick={() => act.run(() => call('report_damage', { p_id: id, p_booking: null, p_cart: f.cart ? Number(f.cart) : null, p_part: f.part, p_description: f.text, p_photos: photo ? [photo] : [] }), () => { slot.clear(); onClose(); })}>Lưu</Button>}><div className="space-y-4"><Select label="Hỏng gì" value={f.cart} onChange={(e) => setF({ ...f, cart: e.target.value })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Xe số {n}</option>)}<option value="">Cơ sở vật chất</option></Select><Input label="Bộ phận" value={f.part} maxLength={80} onChange={(e) => setF({ ...f, part: e.target.value })} /><PhotoField slot={slot} camera label="Chụp chỗ hỏng" /><Area label="Mô tả" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></div></Sheet>;
}
/** Sáu mã khổ A6. Mã in ra chứa nguyên địa chỉ web nên phải chốt địa chỉ rồi mới in. */
function Stickers({ onClose }: { onClose: () => void }) {
  const [ok, setOk] = useState(false), base = site.origin + site.base;
  useEffect(() => { document.body.classList.add('printing'); return () => document.body.classList.remove('printing'); }, []);
  return createPortal(
    <div className="fixed inset-0 z-50 overflow-auto bg-mute p-4 print:static print:bg-card print:p-0"><style>{'@page { size: A6 portrait; margin: 0 }'}</style>
      <Card className="mx-auto mb-4 max-w-xl space-y-2 print:hidden"><p className="text-lg font-semibold">In 6 mã dán xe, khổ A6</p><p>Mã chứa địa chỉ <b className="[overflow-wrap:anywhere]">{base}</b>. Đổi tên kho, tên tài khoản GitHub hay dời web thì phải in lại.</p><Tick checked={ok} onChange={(e) => setOk(e.target.checked)}>Địa chỉ này đã chốt</Tick><div className="flex gap-2"><Button icon={Printer} disabled={!ok} onClick={() => print()}>In</Button><Button look="plain" onClick={onClose}>Đóng</Button></div></Card>
      <div className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-2 lg:grid-cols-3 print:block">{[1, 2, 3, 4, 5, 6].map((n) => { const url = `${base}xe/${n}/`; return <article key={n} className="flex aspect-[105/148] flex-col items-center justify-between overflow-hidden bg-card text-center print:h-[148mm] print:w-[105mm] print:break-after-page"><header className="awning w-full py-2 [print-color-adjust:exact]"><p className="text-sm font-semibold">Tuyến phố Thanh niên</p><p className="text-hero leading-tight font-extrabold">Xe số {n}</p></header><Qr text={url} label={`Mã xem gian hàng xe số ${n}`} className="mt-4 w-[62%]" /><div className="p-3"><p className="font-semibold">Quét để xem buổi này bán gì, giá bao nhiêu</p><p className="mt-1 text-note [overflow-wrap:anywhere]">{url.replace('https://', '')}</p></div></article>; })}</div></div>, document.body);
}
