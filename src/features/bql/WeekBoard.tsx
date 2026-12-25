import { ArrowRight, Lock, LockOpen, Megaphone, Plus, Shuffle, Sunrise, Sunset, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { Load, refresh, showError, UNSURE, useAct, useMe, useRpc, useWeekMap } from '../../app/query';
import { now } from '../../data/clock';
import { AppError } from '../../data/errors';
import { call } from '../../data/repository';
import type { CartPlace, MapSession, Order, SlotRow, WeekMap } from '../../data/types';
import { proposeAssignment, type Placement } from '../../domain/arrange';
import { vnd } from '../../domain/money';
import { plain, shortUnit } from '../../domain/text';
import { dayShort, dm, dow, hmDay, partName, partWord } from '../../domain/time';
import { weekPhase } from '../../domain/week';
import { Area, Badge, Button, Card, Chip, Choice, Empty, H2, Input, LinkButton, Note, Screen, Select, Sheet, toast } from '../../ui/kit';
import { StreetMap } from '../../ui/StreetMap';
import { ItemList } from '../../ui/ItemList';
import { OrderBadge, slotText } from '../chung/chung';
import { stallsOf, freeCarts } from '../dang-ky/ChonCho';
import { useCan, useParam } from './Shell';
import { useWeekPick } from './WeekPick';

const name = (s: MapSession, cart: number) => `Xe số ${cart}, ${partWord(s.part)} ${dow(s.date)} ${dm(s.date)}`;
type Target = { i: number; cart: number };
type Tab = 'so-do' | 'hang-cho' | 'thiet-bi' | 'thay-doi';

export function Component() {
  const pick = useWeekPick(), w = pick.week, map = useWeekMap(w?.id), { data: me } = useMe(), can = useCan(), act = useAct();
  const [tab, setTab] = useState<Tab>((useParam('tab') as Tab) ?? 'so-do'), [i, setI] = useState(0), [open, setOpen] = useState<Target | null>(null), [moving, setMoving] = useState<SlotRow | null>(null), [drop, setDrop] = useState<{ from: SlotRow; to: Target } | null>(null), [lock, setLock] = useState<MapSession | null>(null), [add, setAdd] = useState<Target | null>(null);
  const carts = me?.carts ?? [], edit = can('map'), changes = useRpc('get_changes', { p_week: w?.id ?? '' }, { enabled: !!w && can('map', 'head', 'fee') }), waiting = changes.data?.filter((c) => c.status === 'waiting').length ?? 0;
  useEffect(() => { setI(0); }, [w?.id]);
  const phase = w && weekPhase(w, now());
  const tap = (k: number, cart: number) => { if (moving) { if (!map.data?.sessions[k].locked) setDrop({ from: moving, to: { i: k, cart } }); setMoving(null); return; } const d = map.data!, r = d.slots.find((x) => x[0] === k && x[1] === cart); if (r) { if (r[6] && can('fee', 'map', 'head')) setOpen({ i: k, cart }); } else if (edit && !d.sessions[k].locked && !d.sessions[k].out.includes(cart)) setAdd({ i: k, cart }); };
  return (
    <Screen wide title="Sơ đồ tuần" right={edit && w && phase === 'review' && !w.published ? <Button small icon={Megaphone} busy={act.busy && 'Đang công bố…'} onClick={() => act.run(() => call('publish_week', { p_week: w.id }), 'Đã công bố')}>Công bố ngay</Button> : undefined}>
      {pick.bar}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">{([['so-do', 'Sơ đồ'], ...(edit ? [['hang-cho', 'Hàng chờ và xếp tự động'], ['thiet-bi', 'Bếp và điện']] : []), ['thay-doi', `Thay đổi sau công bố${waiting ? ` (${waiting} chờ)` : ''}`]] as [Tab, string][]).map(([k, t]) => <Chip key={k} on={tab === k} onClick={() => setTab(k)}>{t}</Chip>)}</div>
      {moving && <div className="sticky top-0 z-10"><Note tone="wait">Đang chuyển <b>{moving[3]}</b>. Bấm chỗ muốn chuyển tới. <button type="button" className="font-semibold underline" onClick={() => setMoving(null)}>Thôi</button></Note></div>}
      {w && tab === 'so-do' && <Load q={map} tall rows={1}>{(d) => <>
        <div className="lg:hidden">
          <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4">{d.sessions.map((s, k) => <Chip key={s.id} on={k === i} tone={s.part === 'S' ? 'morning' : 'afternoon'} onClick={() => setI(k)}>{dayShort(s.date)} {partWord(s.part)}<span className="block text-note font-normal">{s.locked ? 'khóa' : `${6 - freeCarts(d, k, carts).length}/6`}{s.waiting > 0 && `, chờ ${s.waiting}`}</span></Chip>)}</div>
          <StreetMap flipped={me?.flipped} stalls={stallsOf(d, i, carts).map((x) => ({ ...x, disabled: false }))} onPick={(c) => tap(i, c)} />
          {edit && <SessionTools s={d.sessions[i]} onLock={setLock} />}
        </div>
        <Grid d={d} carts={carts} edit={edit} moving={moving} onTap={tap} onDrop={(from, to) => setDrop({ from, to })} onLock={setLock} />
        <p className="text-sm text-ink-2">{edit ? 'Máy tính: kéo thả để chuyển hoặc hoán đổi. Điện thoại: bấm xe rồi chọn Chuyển tới. Bấm xe trống để thêm đơn vị.' : 'Bấm vào xe để xem đơn.'}</p>
      </>}</Load>}
      {w && tab === 'hang-cho' && <Load q={map}>{(d) => <Waitlist d={d} carts={carts} />}</Load>}
      {w && tab === 'thiet-bi' && <Equipment weekId={w.id} d={map.data} />}
      {tab === 'thay-doi' && <Load q={changes}>{(rows) => <Changes rows={rows} />}</Load>}

      {open && map.data && <SlotSheet d={map.data} at={open} edit={edit} onMove={(r) => { setOpen(null); setMoving(r); setTab('so-do'); }} onClose={() => setOpen(null)} />}
      {drop && map.data && <MoveSheet d={map.data} from={drop.from} to={drop.to} onClose={() => setDrop(null)} />}
      {lock && map.data && <LockSheet s={lock} d={map.data} onClose={() => setLock(null)} />}
      {add && map.data && <AddSheet s={map.data.sessions[add.i]} cart={add.cart} week={map.data.week.id} onClose={() => setAdd(null)} />}
    </Screen>
  );
}
function SessionTools({ s, onLock }: { s: MapSession; onLock: (s: MapSession) => void }) {
  const act = useAct();
  if (Date.parse(s.starts_at) < now()) return null;
  return <div className="mt-2">{s.locked ? <Button small look="plain" icon={LockOpen} busy={act.busy && '…'} onClick={() => act.run(() => call('unlock_session', { p_session: s.id }), 'Đã mở lại buổi')}>Mở lại buổi này</Button> : <Button small look="plain" icon={Lock} onClick={() => onLock(s)}>Khóa buổi này</Button>}</div>;
}
/** Máy tính: lưới ngày × buổi × 6 xe, kéo thả được */
function Grid({ d, carts, edit, moving, onTap, onDrop, onLock }: { d: WeekMap; carts: CartPlace[]; edit: boolean; moving: SlotRow | null; onTap: (i: number, c: number) => void; onDrop: (from: SlotRow, to: Target) => void; onLock: (s: MapSession) => void }) {
  const [over, setOver] = useState('');
  const act = useAct();
  return (
    <div className="hidden overflow-x-auto rounded-card border border-line bg-card lg:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead><tr><th className="w-40 p-2 text-left font-semibold">Buổi</th>{carts.map((c) => <th key={c.id} className="p-2 font-semibold">Xe {c.id}</th>)}</tr></thead>
        <tbody>{d.sessions.map((s, i) => { const Icon = s.part === 'S' ? Sunrise : Sunset; return (
          <tr key={s.id} className={s.part === 'S' ? 'border-t-2 border-line' : ''}>
            <th className={`p-2 text-left align-top font-semibold ${s.part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}><span className="flex items-center gap-1.5"><Icon size={16} aria-hidden />{dayShort(s.date)}</span><span className="font-normal">{partName(s.part)}</span>{s.waiting > 0 && <span className="block text-note font-normal">Hàng chờ {s.waiting}</span>}{edit && Date.parse(s.starts_at) > now() && <button type="button" className="mt-1 block min-h-8 text-note text-blue-deep underline" disabled={act.busy} onClick={() => (s.locked ? void act.run(() => call('unlock_session', { p_session: s.id }), 'Đã mở lại buổi') : onLock(s))}>{s.locked ? 'Mở lại' : 'Khóa buổi'}</button>}</th>
            {carts.map((c) => {
              const r = d.slots.find((x) => x[0] === i && x[1] === c.id), out = s.out.includes(c.id), key = `${i}|${c.id}`, drag = edit && !!r && r[2] !== 'h' && !!r[7];
              const ends: { onDragOver?: (e: DragEvent) => void; onDragLeave?: () => void; onDrop?: (e: DragEvent) => void } = edit && !s.locked && !out ? { onDragOver: (e) => { e.preventDefault(); setOver(key); }, onDragLeave: () => setOver(''), onDrop: (e) => { e.preventDefault(); setOver(''); const from = d.slots.find((x) => x[7] === e.dataTransfer.getData('text/plain')); if (from && from !== r) onDrop(from, { i, cart: c.id }); } } : {};
              return <td key={c.id} className="p-1 align-top" {...ends}>
                <button type="button" draggable={drag} onDragStart={(e) => e.dataTransfer.setData('text/plain', r![7]!)} onClick={() => onTap(i, c.id)} aria-label={`${name(s, c.id)}, ${s.locked ?? (out ? 'đang sửa' : r ? r[3] ?? 'đang giữ tạm' : 'trống')}`}
                  className={`flex min-h-16 w-full flex-col rounded-xl border-2 p-1.5 text-left ${over === key || (moving && !r && !s.locked && !out) ? 'border-blue' : r && r[2] !== 'h' ? 'border-cart-on' : 'border-transparent'} ${s.locked || out ? 'bg-[repeating-linear-gradient(-45deg,var(--mute)_0_6px,transparent_6px_14px)]' : r && r[2] !== 'h' ? 'bg-ok' : 'bg-sky'} ${drag ? 'cursor-grab' : ''}`}>
                  <span className="line-clamp-2 leading-tight font-semibold">{s.locked ? 'Khóa buổi' : r ? (r[3] ? shortUnit(r[3]) : 'Đang giữ tạm') : out ? 'Đang sửa' : <span className="font-normal text-ink-2">Trống</span>}</span>
                  {r && !s.locked && <span className="mt-auto text-note">{r[2] === 'h' ? 'giữ tạm' : r[2] === 'c' ? 'đã xác nhận' : r[8] === 'awaiting_payment' ? 'chờ đóng phí' : r[8] === 'needs_fix' ? 'cần bổ sung' : 'chờ duyệt'}</span>}
                </button></td>;
            })}
          </tr>); })}</tbody>
      </table>
    </div>
  );
}
function SlotSheet({ d, at, edit, onMove, onClose }: { d: WeekMap; at: Target; edit: boolean; onMove: (r: SlotRow) => void; onClose: () => void }) {
  const r = d.slots.find((x) => x[0] === at.i && x[1] === at.cart), s = d.sessions[at.i], can = useCan(), act = useAct();
  const q = useRpc('get_order', { p_order: r?.[6] ?? '' }, { enabled: !!r?.[6] });
  const [cancel, setCancel] = useState(false), [refund, setRefund] = useState(''), [why, setWhy] = useState('');
  if (!r) return null;
  const movable = edit && r[2] !== 'h' && Date.parse(s.starts_at) > now(), b = q.data?.bookings.find((x) => x.id === r[7]);
  return (
    <Sheet title={name(s, at.cart)} onClose={onClose} footer={movable ? (cancel ? <Button wide look="danger" disabled={!why.trim()} busy={act.busy && 'Đang hủy…'} onClick={() => act.run(() => call('cancel_booking', { p_booking: r[7], p_refund: Number(refund.replace(/\D/g, '')) || 0, p_reason: why }), (x) => { toast(x === 'waiting' ? 'Đã gửi Trưởng BQL xác nhận' : 'Đã hủy lượt'); onClose(); })}>Hủy lượt này</Button> : <div className="flex gap-2"><Button look="plain" className="flex-1" onClick={() => { setCancel(true); setRefund(String(b?.refund_offer ?? 0)); }}>Hủy chỗ</Button><Button className="flex-1" icon={ArrowRight} onClick={() => onMove(r)}>Chuyển tới</Button></div>) : undefined}>
      <Load q={q}>{(o) => <OrderFacts o={o} />}</Load>
      {cancel && <div className="mt-4 space-y-3"><Area label="Lý do hủy" value={why} onChange={(e) => setWhy(e.target.value)} /><Input label="Hoàn phí" inputMode="numeric" className="num" value={vnd(Number(refund.replace(/\D/g, '')) || 0)} onChange={(e) => setRefund(e.target.value.replace(/\D/g, ''))} hint={d.week.published ? 'Đã công bố nên chờ Trưởng BQL xác nhận mới áp dụng' : undefined} /></div>}
      {can('fee') && q.data?.status === 'submitted' && <LinkButton wide look="plain" className="mt-3" to="/bql/minh-chung">Mở phần duyệt minh chứng</LinkButton>}
    </Sheet>
  );
}
export function OrderFacts({ o }: { o: Order }) {
  return <div className="space-y-3"><div className="flex flex-wrap items-center gap-2"><b className="flex-1 text-lg font-semibold">{o.unit.name}</b><OrderBadge o={o} /></div><p className="num text-sm">Đơn {o.code}, {vnd(o.amount)}, nội dung {o.transfer_text}</p><p className="text-sm">Phụ trách: {o.unit.contact_name ?? 'chưa ghi'}, {o.unit.contact_phone ?? 'chưa có số'}</p>{o.bookings.length > 1 && <p className="text-sm">Cả đơn: {o.bookings.map(slotText).join('; ')}</p>}<ItemList items={o.bookings[0]?.items ?? []} /></div>;
}
function MoveSheet({ d, from, to, onClose }: { d: WeekMap; from: SlotRow; to: Target; onClose: () => void }) {
  const act = useAct(), other = d.slots.find((x) => x[0] === to.i && x[1] === to.cart), a = d.sessions[from[0]], b = d.sessions[to.i], [why, setWhy] = useState('');
  if (other && (other[2] === 'h' || !other[7])) return <Sheet title="Chưa chuyển được" onClose={onClose}><p>Xe này đang có đơn vị giữ tạm.</p></Sheet>;
  const done = (x: string) => { toast(x === 'waiting' ? 'Đã gửi Trưởng BQL xác nhận, sơ đồ công khai chưa đổi' : 'Đã đổi chỗ và báo đơn vị'); onClose(); };
  const run = () => act.run(() => (other ? call('swap_bookings', { p_booking: from[7], p_other: other[7], p_reason: why }) : call('move_booking', { p_booking: from[7], p_session: b.id, p_cart: to.cart, p_reason: why })), done);
  const row = (n: string | null, x: string, y: string) => <div className="rounded-btn border border-line p-3"><b className="font-semibold">{n}</b><p className="flex flex-wrap items-center gap-2 text-sm"><span className="line-through">{x}</span><ArrowRight size={16} aria-hidden /><b>{y}</b></p></div>;
  return <Sheet title={other ? 'Hoán đổi hai đơn vị' : 'Chuyển chỗ'} onClose={onClose} footer={<Button wide icon={other ? Shuffle : undefined} busy={act.busy && 'Đang lưu…'} onClick={() => void run()}>{d.week.published ? 'Gửi Trưởng BQL xác nhận' : 'Xác nhận đổi'}</Button>}><div className="space-y-3">{row(from[3], name(a, from[1]), name(b, to.cart))}{other && row(other[3], name(b, to.cart), name(a, from[1]))}<Area label="Lý do (đơn vị không thấy)" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} />{d.week.published && <Note tone="wait">Danh sách đã công bố. Thay đổi chờ Trưởng BQL xác nhận rồi mới hiện ra ngoài.</Note>}</div></Sheet>;
}
function LockSheet({ s, d, onClose }: { s: MapSession; d: WeekMap; onClose: () => void }) {
  const act = useAct(), i = d.sessions.indexOf(s), hit = d.slots.filter((r) => r[0] === i), [why, setWhy] = useState(''), [mode, setMode] = useState<'ask' | 'refund'>('ask');
  return <Sheet title={`Khóa ${partWord(s.part)} ${dow(s.date)} ${dm(s.date)}`} onClose={onClose} footer={<Button wide look="danger" disabled={!why.trim()} busy={act.busy && 'Đang khóa…'} onClick={() => act.run(() => call('lock_session', { p_session: s.id, p_reason: why, p_mode: mode }), (n) => { toast(n ? `Đã khóa và báo ${n} đơn vị` : 'Đã khóa buổi'); onClose(); })}>Khóa buổi{hit.length ? `, báo ${hit.length} đơn vị` : ''}</Button>}>
    <div className="space-y-4"><Input label="Lý do" placeholder="Hội nghị" value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} hint="Đơn vị và khách đều thấy lý do này" />{hit.length > 0 ? <><div><p className="mb-1 text-sm font-semibold">Đơn vị bị ảnh hưởng</p><ul className="text-sm">{hit.map((r) => <li key={r[1]}>Xe {r[1]}: {r[3] ?? 'đang giữ tạm'}</li>)}</ul></div><Choice label="Xử lý thế nào?" value={mode} options={[['ask', 'Để từng đơn vị chọn hoàn phí hoặc đổi buổi'], ['refund', 'Hoàn phí hết']]} onChange={setMode} /></> : <p className="text-ink-2">Buổi này chưa có đơn vị nào.</p>}</div></Sheet>;
}
function AddSheet({ s, cart, week, onClose }: { s: MapSession; cart: number; week: string; onClose: () => void }) {
  const q = useRpc('get_units'), act = useAct(), [find, setFind] = useState(''), [unit, setUnit] = useState(''), [why, setWhy] = useState('');
  const rows = q.data?.filter((u) => u.status === 'active' && plain(u.name + u.code).includes(plain(find))) ?? [];
  return <Sheet title={`Thêm đơn vị vào ${name(s, cart)}`} onClose={onClose} footer={<Button wide icon={Plus} disabled={!unit || !why.trim()} busy={act.busy && 'Đang thêm…'} onClick={() => act.run(() => call('add_booking', { p_week: week, p_unit: unit, p_session: s.id, p_cart: cart, p_reason: why }), () => { toast('Đã thêm, đơn vị được báo đóng phí'); onClose(); })}>Thêm, chờ đơn vị đóng phí</Button>}>
    <div className="space-y-3"><Input label="Tìm đơn vị" type="search" value={find} onChange={(e) => setFind(e.target.value)} /><div className="max-h-56 overflow-y-auto">{rows.slice(0, 30).map((u) => <button key={u.id} type="button" aria-pressed={unit === u.id} onClick={() => setUnit(u.id)} className={`block min-h-11 w-full rounded-xl px-3 py-2 text-left ${unit === u.id ? 'bg-wait font-semibold' : ''}`}>{u.name} {u.banned && <Badge tone="bad">Đang bị cấm</Badge>}</button>)}</div><Input label="Lý do" value={why} onChange={(e) => setWhy(e.target.value)} /></div></Sheet>;
}

/** Hàng chờ: xếp tự động ra bản đề xuất, BQL sửa rồi áp dụng trọn một giao dịch */
function Waitlist({ d, carts }: { d: WeekMap; carts: CartPlace[] }) {
  const q = useRpc('get_waitlist', { p_week: d.week.id }), act = useAct();
  const [plan, setPlan] = useState<Placement[] | null>(null);
  const propose = () => {
    const blocked = new Set<string>();
    d.sessions.forEach((s, i) => carts.forEach((c) => { if (!freeCarts(d, i, carts).includes(c.id)) blocked.add(`${s.id}|${c.id}`); }));
    const future = d.sessions.filter((s) => Date.parse(s.starts_at) > now()).map((s) => s.id);
    setPlan(proposeAssignment({
      sessions: future, carts: carts.map((c) => c.id), blocked, lockedSessions: new Set(d.sessions.filter((s) => s.locked).map((s) => s.id)), existing: d.slots.filter((r) => r[9] && r[9] !== UNSURE).map((r) => ({ unitId: r[9]!, sessionId: d.sessions[r[0]].id })),
      wishes: q.data!.wishes.map((w) => ({ id: w.id, unitId: w.unit_id, sessionId: w.session_id, preferredCarts: w.preferred, flexible: w.flexible, seq: w.seq })), maxPerSession: d.week.max_per_session, maxPerWeek: d.week.max_per_week, order: q.data!.order,
    }));
  };
  const WHY = { SESSION_FULL: 'Buổi đã kín', WEEK_FULL: 'Cả tuần đã kín', LIMIT: 'Đơn vị đủ giới hạn', SESSION_LOCKED: 'Buổi bị khóa', '': '' };
  const apply = async () => {
    const rows = plan!.filter((p) => p.slot).map((p) => ({ wish_id: p.wishId, session_id: p.slot!.sessionId, cart_id: p.slot!.cartId }));
    try { const n = await call('apply_assignment', { p_week: d.week.id, p_placements: rows }); toast(`Đã xếp ${n} đơn vị, chờ đóng phí`); setPlan(null); void refresh(); }
    catch (e) { showError(e); if (e instanceof AppError && e.code === 'ASSIGN_CONFLICT') { await refresh('get_week_map', 'get_waitlist'); setPlan(null); } }
  };
  const free = d.sessions.flatMap((s, i) => (s.locked || Date.parse(s.starts_at) <= now() ? [] : freeCarts(d, i, carts).map((c) => ({ s, c }))));
  return <Load q={q}>{({ wishes, order }) => (!wishes.length ? <Empty title="Hàng chờ trống">Đơn vị vào hàng chờ khi buổi họ muốn đã kín xe.</Empty> : (
    <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0">
      <section><H2>Theo thứ tự đăng ký</H2><Card className="divide-y divide-line py-1">{wishes.map((w, k) => { const s = d.sessions.find((x) => x.id === w.session_id)!; return <div key={w.id} className="py-2.5"><b className="font-semibold">{k + 1}. {w.unit}</b><p className="text-sm text-ink-2">{partName(s.part)} {dow(s.date)} {dm(s.date)}{w.flexible ? ', nhận buổi khác' : ', chỉ buổi này'}. Vào lúc {hmDay(w.at)}</p></div>; })}</Card></section>
      <section><H2>Bản đề xuất</H2>{!plan ? <Card className="space-y-3"><p>{order === 'balanced' ? 'Ưu tiên đơn vị có ít buổi hơn, bằng nhau thì ai đăng ký trước.' : 'Ai đăng ký trước xếp trước.'} Không đụng tới chỗ đã nộp minh chứng, không xếp vào buổi khóa hay xe đang sửa. Đang còn {free.length} chỗ trống.</p>{weekPhase(d.week, now()) === 'open' && <Note>Đăng ký còn đang mở. Nên xếp sau giờ đóng và sau khi loại đơn chưa hợp lệ.</Note>}<Button wide icon={Wand2} onClick={propose}>Xếp tự động</Button></Card> : <div className="space-y-3">
        <Card className="divide-y divide-line py-1">{plan.map((p) => { const w = wishes.find((x) => x.id === p.wishId)!, s = d.sessions.find((x) => x.id === p.slot?.sessionId), moved = s && s.id !== w.session_id; return <div key={p.wishId} className="space-y-1 py-2.5"><b className="font-semibold">{w.unit}</b>{moved && <Badge tone="warn">Đổi buổi</Badge>}
          <Select label="Xếp vào" hideLabel value={p.slot ? `${p.slot.sessionId}|${p.slot.cartId}` : ''} onChange={(e) => { const [sessionId, c] = e.target.value.split('|'); setPlan((x) => x!.map((y) => (y.wishId === p.wishId ? { ...y, slot: sessionId ? { sessionId, cartId: Number(c) } : null, reason: '' } : y))); }}><option value="">{p.reason ? `Chưa có chỗ: ${WHY[p.reason]}` : 'Để lại hàng chờ'}</option>{free.filter(({ s: x, c }) => `${x.id}|${c}` === `${p.slot?.sessionId}|${p.slot?.cartId}` || !plan.some((y) => y.slot?.sessionId === x.id && y.slot.cartId === c)).map(({ s: x, c }) => <option key={x.id + c} value={`${x.id}|${c}`}>{name(x, c)}</option>)}</Select></div>; })}</Card>
        <div className="flex gap-2"><Button look="plain" className="flex-1" onClick={() => setPlan(null)}>Bỏ bản này</Button><Button className="flex-1" disabled={!plan.some((p) => p.slot)} busy={act.busy && '…'} onClick={() => void apply()}>Áp dụng {plan.filter((p) => p.slot).length} chỗ</Button></div>
        <p className="text-sm text-ink-2">Đơn vị được xếp có {d.week.waitlist_pay_hours} giờ kể từ lúc công bố để đóng phí. Quá hạn thì xe sang đơn vị kế tiếp.</p></div>}</section>
    </div>))}</Load>;
}

function Equipment({ d }: { weekId: string; d?: WeekMap }) {
  const ids = useMemo(() => [...new Set((d?.slots ?? []).filter((r) => r[6] && r[2] !== 'h').map((r) => r[6]!))], [d]);
  return ids.length ? <div className="grid gap-3 lg:grid-cols-2">{ids.map((id) => <EquipCard key={id} id={id} />)}<p className="text-sm text-ink-2 lg:col-span-2">Chỉ hiện đơn có khai bếp hoặc đồ điện. Trả lời trước giờ công bố, chưa trả lời thì đơn vị thấy “Chưa được mang theo”.</p></div> : <Empty title="Chưa có đơn nào" />;
}
function EquipCard({ id }: { id: string }) {
  const q = useRpc('get_order', { p_order: id }, { staleTime: 30_000 }), act = useAct(), [place, setPlace] = useState<Record<string, string>>({}), o = q.data, list = o?.equipment.filter((e) => e.kind !== 'speaker') ?? [];
  if (!o || !list.length) return null;
  return <Card className="space-y-3 p-3"><div><b className="font-semibold">{o.unit.name}</b><p className="text-sm text-ink-2">{o.bookings.filter((b) => b.active).map(slotText).join('; ')}</p></div>{list.map((e) => <div key={e.id} className="space-y-2 border-t border-line pt-2"><p className="flex items-center gap-2"><span className="flex-1">{e.quantity} {e.label.toLowerCase()}{e.watts ? `, ${e.watts}W` : ''}. {e.fire_plan === 'extinguisher' ? 'Có bình chữa cháy' : e.fire_plan === 'near_point' ? 'Xin đứng gần điểm PCCC' : 'Chưa ghi phương án chữa cháy'}</span><Badge tone={e.decision === 'waiting' ? 'warn' : e.decision === 'allowed' ? 'ok' : 'bad'}>{e.decision === 'waiting' ? 'Chờ trả lời' : e.decision === 'allowed' ? 'Được dùng' : 'Không được dùng'}</Badge></p>
    <Input label="Chỗ lấy điện, hoặc lý do không cho" value={place[e.id] ?? e.power_point ?? ''} onChange={(x) => setPlace((p) => ({ ...p, [e.id]: x.target.value }))} /><div className="flex gap-2"><Button small look="plain" className="flex-1" busy={act.busy && '…'} onClick={() => act.run(() => call('decide_equipment', { p_item: e.id, p_allowed: false, p_power_point: place[e.id] ?? e.power_point ?? '' }), 'Đã trả lời')}>Không được dùng</Button><Button small className="flex-1" busy={act.busy && '…'} onClick={() => act.run(() => call('decide_equipment', { p_item: e.id, p_allowed: true, p_power_point: place[e.id] ?? e.power_point ?? '' }), 'Đã trả lời')}>Được dùng</Button></div></div>)}</Card>;
}
function Changes({ rows }: { rows: import('../../data/types').Change[] }) {
  const can = useCan(), act = useAct(), [note, setNote] = useState<Record<string, string>>({});
  if (!rows.length) return <Empty title="Chưa có thay đổi nào">Đổi chỗ, hoán đổi hay hủy sau khi công bố đều hiện ở đây.</Empty>;
  const what = (c: (typeof rows)[0]) => (c.kind === 'move' ? <>Chuyển <b>{c.unit}</b>{c.from && <> từ {c.from}</>} sang <b>{c.to}</b></> : c.kind === 'swap' ? <>Hoán đổi <b>{c.unit}</b>{c.from && ` (${c.from})`} và <b>{c.other_unit}</b>{c.to && ` (${c.to})`}</> : <>Hủy lượt của <b>{c.unit}</b>{c.from && ` (${c.from})`}, hoàn {vnd(c.refund ?? 0)}</>);
  return <div className="grid gap-3 lg:grid-cols-2">{rows.map((c) => <Card key={c.id} className="space-y-2 p-3"><div className="flex items-start gap-2"><p className="flex-1">{what(c)}</p><Badge tone={c.status === 'waiting' ? 'warn' : c.status === 'applied' ? 'ok' : 'mute'}>{c.status === 'waiting' ? 'Chờ Trưởng BQL' : c.status === 'applied' ? 'Đã áp dụng' : 'Không đồng ý'}</Badge></div><p className="text-sm text-ink-2">{c.reason && `${c.reason}. `}{c.by} đề nghị {hmDay(c.at)}</p>
    {c.status === 'waiting' && can('head') && <><Input label="Ghi chú (không bắt buộc)" value={note[c.id] ?? ''} onChange={(e) => setNote((n) => ({ ...n, [c.id]: e.target.value }))} /><div className="flex gap-2"><Button small look="plain" className="flex-1" busy={act.busy && '…'} onClick={() => act.run(() => call('decide_change', { p_change: c.id, p_apply: false, p_note: note[c.id] }), 'Đã từ chối thay đổi')}>Không đồng ý</Button><Button small className="flex-1" busy={act.busy && '…'} onClick={() => act.run(() => call('decide_change', { p_change: c.id, p_apply: true, p_note: note[c.id] }), 'Đã áp dụng và báo đơn vị')}>Xác nhận</Button></div></>}</Card>)}</div>;
}
