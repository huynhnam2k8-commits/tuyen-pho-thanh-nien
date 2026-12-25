import { CalendarDays, MapPin, Sunrise, Sunset, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Load, refresh, UNSURE, useAct, useMe, usePhase, useRpc, useWeekMap } from '../../app/query';
import { now } from '../../data/clock';
import { AppError, errorText } from '../../data/errors';
import { call } from '../../data/repository';
import type { CartPlace, MapSession, WeekMap } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayShort, dm, dow, hm, hmDay, partName, partWord } from '../../domain/time';
import { shortUnit } from '../../domain/text';
import { bookingWeek, PHASE_NAME, sellingWeek, weekPhase } from '../../domain/week';
import { Button, Card, Chip, Countdown, Empty, LinkButton, Note, Screen, Sheet, Tick, toast } from '../../ui/kit';
import { StreetMap, type Stall } from '../../ui/StreetMap';
import { RemoveX } from '../chung/chung';
import { Steps } from './Steps';

type Picks = Record<string, number[]>;
const slotName = (s: MapSession, cart: number) => `Xe số ${cart}, ${partWord(s.part)} ${dow(s.date)} ${dm(s.date)}`;
export const freeCarts = (m: WeekMap, i: number, carts: CartPlace[]) => carts.filter((c) => c.active && !m.sessions[i].out.includes(c.id) && !m.slots.some((r) => r[0] === i && r[1] === c.id)).map((c) => c.id);

/** Dữ liệu một buổi thành sáu chiếc xe trên sơ đồ */
export function stallsOf(m: WeekMap, i: number, carts: CartPlace[], pick: number[] = []): Stall[] {
  const s = m.sessions[i];
  return carts.map((c): Stall => {
    const base = { cart: c.id, side: c.side, pos: c.pos };
    const r = m.slots.find((x) => x[0] === i && x[1] === c.id);
    if (s.locked) return { ...base, state: 'locked', title: 'Khóa buổi', note: s.locked, disabled: true };
    if (s.out.includes(c.id) || !c.active) return { ...base, state: 'broken', title: 'Đang sửa', disabled: true };
    if (r?.[2] === 'h' && !r[4]) return { ...base, state: 'held', title: 'Đang giữ tạm', note: r[5] ? <Countdown prefix="còn " to={r[5]} onEnd={() => void refresh('get_week_map')} /> : 'chờ gửi đơn', spoken: '' };
    if (r?.[4]) return { ...base, mine: true, selected: r[2] === 'h' && pick.includes(c.id), state: r[2] === 'h' ? 'held' : r[2] === 'c' ? 'confirmed' : 'taken', alert: r[8] === 'needs_fix' || r[8] === 'awaiting_payment', title: 'Của bạn', note: r[2] === 'h' ? 'Đang giữ tạm' : r[8] === 'approved' ? 'Đã xác nhận' : r[8] === 'needs_fix' ? 'Cần bổ sung' : r[8] === 'awaiting_payment' ? 'Chờ đóng phí' : 'Chờ duyệt' };
    if (r) return { ...base, state: r[2] === 'c' ? 'confirmed' : 'taken', title: r[3] ? shortUnit(r[3]) : 'Đã có đơn vị', note: r[2] === 'c' ? 'Đã xác nhận' : 'Đã đăng ký' };
    return { ...base, state: 'free', selected: pick.includes(c.id), title: 'Xe trống', note: vnd(m.week.fee) };
  });
}

export function Component() {
  const weeks = useRpc('get_weeks', undefined, { refetchInterval: 120_000 });
  const [params, setParams] = useSearchParams();
  const list = weeks.data?.weeks ?? [];
  const t = now(), booking = bookingWeek(list, t), selling = sellingWeek(list, t);
  const extra = selling && weekPhase(selling, t) === 'extra' ? selling : undefined;
  const week = list.find((w) => w.id === params.get('tuan')) ?? (booking && weekPhase(booking, t) === 'open' ? booking : extra ?? booking);
  const phase = usePhase(week);
  return (
    <Picker key={week?.id} week={week} loading={weeks} phase={phase} tabs={extra && booking && extra !== booking ? [booking, extra].map((w) => (
      <Chip key={w.id} on={w === week} onClick={() => setParams({ tuan: w.id }, { replace: true })}>Tuần {w.week_no}, {w === extra ? 'bổ sung' : PHASE_NAME[weekPhase(w, t)]}</Chip>)) : null} />
  );
}

function Picker({ week, loading, phase, tabs }: { week: ReturnType<typeof bookingWeek>; loading: ReturnType<typeof useRpc<'get_weeks'>>; phase: ReturnType<typeof usePhase>; tabs: React.ReactNode }) {
  const go = useNavigate();
  const { data: me } = useMe();
  const map = useWeekMap(week?.id), m = map.data;
  const [i, setI] = useState(0), [picks, setPicks] = useState<Picks>({}), [cart, setCart] = useState(false), [whole, setWhole] = useState(false), [wait, setWait] = useState(false), [flexible, setFlexible] = useState(false), [other, setOther] = useState<Stall | null>(null);
  const act = useAct();
  const carts = me?.carts ?? [];
  const w = m?.week ?? week;
  const open = phase === 'open' || phase === 'extra';
  const mineHeld = useMemo(() => m?.slots.filter((r) => r[4] && r[8] === 'draft') ?? [], [m]);
  const draftId = mineHeld[0]?.[6] ?? undefined;

  // Đơn đang giữ dở thì hiện sẵn các chỗ đã giữ
  const loaded = useRef('');
  useEffect(() => {
    if (!m || !draftId || loaded.current === draftId) return;
    loaded.current = draftId;
    setPicks(Object.fromEntries(m.sessions.map((s, k) => [s.id, mineHeld.filter((r) => r[0] === k).map((r) => r[1])]).filter(([, v]) => (v as number[]).length)));
  }, [m, draftId, mineHeld]);
  // Buổi đầu tiên còn chỗ
  const first = useRef(false);
  useEffect(() => { if (m && carts.length && !first.current) { first.current = true; const k = m.sessions.findIndex((s, x) => s.closes_at && freeCarts(m, x, carts).length > 0); if (k > 0) setI(k); } }, [m, carts]);
  // Xe đang chọn mà đơn vị khác vừa giữ thì bỏ chọn và báo
  useEffect(() => {
    if (!m) return;
    const lost: string[] = [], next: Picks = {};
    for (const [sid, cs] of Object.entries(picks)) {
      const k = m.sessions.findIndex((s) => s.id === sid);
      const keep = cs.filter((c) => { const r = m.slots.find((x) => x[0] === k && x[1] === c); if (r && !r[4] && r[9] !== UNSURE) { lost.push(slotName(m.sessions[k], c)); return false; } return true; });
      if (keep.length) next[sid] = keep;
    }
    if (lost.length) { setPicks(next); toast(`${lost.join('; ')} vừa có đơn vị khác giữ trước.`, { bad: true }); }
  }, [m, picks]);

  if (!week) return <Screen title="Đăng ký"><Load q={loading}>{() => <Empty title="Chưa có tuần nào mở đăng ký" action={<LinkButton look="plain" to="/">Về trang chủ</LinkButton>}>BQL mở vào 13h00 thứ Sáu hằng tuần.</Empty>}</Load></Screen>;

  const s = m?.sessions[i];
  const chosen = m ? m.sessions.flatMap((x) => (picks[x.id] ?? []).map((c) => ({ s: x, cart: c }))) : [];
  const free = m && s ? freeCarts(m, i, carts) : [];
  const days = m ? [...new Set(m.sessions.map((x) => x.date))] : [];
  const full = !!m && !!s && open && !s.locked && !!s.closes_at && free.length === 0 && !m.slots.some((r) => r[0] === i && r[4]);
  const go2 = (date: string, part = s?.part ?? 'S') => { const k = m!.sessions.findIndex((x) => x.date === date && x.part === part); if (k >= 0) setI(k); };

  const tap = (c: number) => {
    if (!m || !s) return;
    const r = m.slots.find((x) => x[0] === i && x[1] === c);
    if (r && r[4] && r[8] !== 'draft') return void go(`/don/${r[6]}`);
    if (r && !r[4]) return setOther(stallsOf(m, i, carts).find((x) => x.cart === c)!);
    if (!open || !s.closes_at) return void toast(phase === 'upcoming' ? `Đăng ký mở lúc ${hmDay(w!.open_at)}` : 'Buổi này đã hết giờ nhận đăng ký', { bad: true });
    setPicks((p) => {
      const cur = p[s.id] ?? [], on = cur.includes(c);
      const next = on ? cur.filter((x) => x !== c) : [...cur, c].slice(-w!.max_per_session);
      if (w!.max_slots === 1) return on ? {} : { [s.id]: [c] };
      if (!on && chosen.length - cur.length + next.length > w!.max_slots) { toast(`Mỗi đơn tối đa ${w!.max_slots} lượt. Gửi đơn này rồi đăng ký thêm đơn mới.`, { bad: true }); return p; }
      const { [s.id]: _, ...rest } = p;
      return next.length ? { ...rest, [s.id]: next } : rest;
    });
  };
  const hold = async () => {
    const slots = chosen.map((x) => ({ session_id: x.s.id, cart_id: x.cart }));
    const r = await act.run(() => call('hold_slots', { p_week: week.id, p_slots: slots }));
    if (!r) return;
    if (r.failed.length) {
      const fresh = (await map.refetch()).data;
      for (const f of r.failed) {
        const k = m!.sessions.findIndex((x) => x.id === f.session_id), left = fresh ? freeCarts(fresh, k, carts) : [];
        toast(`Xe số ${f.cart_id} ${partWord(m!.sessions[k].part)} ${dow(m!.sessions[k].date)} vừa có đơn vị khác giữ trước. ${left.length ? `Còn trống: xe ${left.join(', ')}.` : 'Buổi này đã kín.'}`, { bad: true });
      }
      loaded.current = r.order_id ?? '';
      setPicks((p) => Object.fromEntries(Object.entries(p).map(([sid, cs]) => [sid, cs.filter((c) => !r.failed.some((f) => f.session_id === sid && f.cart_id === c))]).filter(([, cs]) => (cs as number[]).length)));
      return;
    }
    void go(`/dang-ky/${r.order_id}/mat-hang`);
  };
  const joinWait = () => act.run(() => call('join_waitlist', { p_session: s!.id, p_preferred: [], p_flexible: flexible }), (r) => { setWait(false); toast(r.ahead ? `Đã vào hàng chờ, trước bạn còn ${r.ahead} đơn vị` : 'Đã vào hàng chờ, bạn đứng đầu'); });

  const sub = phase === 'open' ? `Đang nhận đăng ký, đóng lúc ${hm(w!.close_at)}` : phase === 'extra' ? `Đăng ký bổ sung, đóng trước mỗi buổi ${w!.extra_lead_hours} giờ` : phase === 'upcoming' ? `Mở lúc ${hmDay(w!.open_at)}` : phase === 'review' ? `Đã đóng. Công bố lúc ${hmDay(w!.publish_at)}` : PHASE_NAME[phase ?? 'done'];
  const locked = me?.unit?.status === 'locked' && errorText(new AppError('UNIT_LOCKED', { reason: me.unit.lock_reason }));
  const hasProof = !!draftId && mineHeld.length > 0 && mineHeld[0][5] === w!.close_at;

  return (
    <Screen title={`Đăng ký tuần ${w!.week_no}`} sub={sub}
      right={<Button small look="text" icon={CalendarDays} onClick={() => setWhole((x) => !x)}>{whole ? 'Từng buổi' : 'Cả tuần'}</Button>}
      footer={!open || locked ? undefined : hasProof ? <div className="flex items-center gap-3"><p className="flex-1 text-sm">Đơn trước đã có biên lai nhưng chưa gửi.</p><LinkButton to={`/dang-ky/${draftId}/minh-chung`}>Gửi đơn</LinkButton></div>
        : full ? (s!.my_wish ? <div className="flex items-center gap-3"><p className="flex-1 text-sm"><b>Đơn vị đang trong hàng chờ buổi này.</b> BQL xếp sau giờ đóng.</p><Button look="plain" busy={act.busy && 'Đang bỏ…'} onClick={() => act.run(() => call('leave_waitlist', { p_wish: s!.my_wish! }), 'Đã rời hàng chờ')}>Rời</Button></div> : w!.waitlist ? <Button wide icon={Users} onClick={() => setWait(true)}>Vào hàng chờ buổi này</Button> : undefined)
        : <div className="flex items-center gap-3">
            <button type="button" className="min-h-11 min-w-0 flex-1 text-left" disabled={!chosen.length} onClick={() => setCart(true)} aria-label={chosen.length ? `Xem ${chosen.length} lượt đang chọn` : undefined}>
              {chosen.length ? <><span className="block truncate text-sm font-semibold underline decoration-line underline-offset-4">{chosen.length === 1 ? slotName(chosen[0].s, chosen[0].cart) : `${chosen.length} lượt, bấm để xem`}</span><span className="num text-lg leading-tight font-extrabold">{vnd(chosen.length * w!.fee)}</span></> : <span className="text-sm text-ink-2">Bấm vào xe trống để chọn. Đổi ngày, đổi buổi để chọn thêm.</span>}
            </button>
            <Button disabled={!chosen.length} busy={act.busy && 'Đang giữ xe…'} onClick={() => void hold()}>{draftId ? 'Đi tiếp' : 'Giữ xe'}</Button>
          </div>}>
      <div className="yen -mx-4 -mt-4 border-b border-line bg-card"><Steps at={chosen.length ? 3 : s ? 2 : 1} /></div>
      {tabs && <div className="flex gap-2 overflow-x-auto">{tabs}</div>}
      {locked && <Note tone="bad">{locked}</Note>}
      {phase === 'upcoming' && <div className="rounded-btn bg-sun px-4 py-2.5 text-center font-semibold">Mở sau <b className="text-lg font-extrabold"><Countdown to={w!.open_at} /></b><p className="text-sm font-normal">Trang tự mở đúng giờ, bạn không cần tải lại.</p></div>}
      {!map.live && open && <p className="flex items-center gap-2 text-sm text-ink-2"><span className="size-2.5 rounded-full bg-sun" aria-hidden />Đang kết nối lại, sơ đồ cập nhật mỗi 10 giây</p>}
      <Load q={map} rows={1} tall>{(d) => (
        <div className="space-y-3 lg:space-y-4">
          <div role="group" aria-label="Ngày bán" className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
            {days.map((x) => { const n = d.sessions.reduce((a, y, k) => a + (y.date === x && !y.locked ? freeCarts(d, k, carts).length : 0), 0); return <Chip key={x} on={!whole && s?.date === x} className="snap-start text-center" onClick={() => { setWhole(false); go2(x); }}>{dayShort(x)}<span className="block text-note font-normal">{n ? `còn ${n} xe` : 'hết xe'}</span></Chip>; })}
          </div>
          {whole ? <WholeWeek d={d} carts={carts} onOpen={(k) => { setI(k); setWhole(false); }} picks={picks} /> : s && <>
            <div className="grid grid-cols-2 gap-2">
              {(['S', 'C'] as const).map((p) => { const k = d.sessions.findIndex((x) => x.date === s.date && x.part === p), y = d.sessions[k]; if (!y) return null; const Icon = p === 'S' ? Sunrise : Sunset; return (
                <Chip key={p} on={k === i} tone={p === 'S' ? 'morning' : 'afternoon'} className={`px-2 text-center ${y.locked ? 'opacity-55' : ''}`} onClick={() => setI(k)}><span className="flex items-center justify-center gap-1.5"><Icon size={18} aria-hidden />{partName(p)}</span><span className="num block text-note font-normal">{hm(y.starts_at)} đến {hm(y.ends_at)}</span><span className="block text-note font-normal">{y.locked ? `${y.locked}, không bán` : `còn ${freeCarts(d, k, carts).length}/6 xe`}</span></Chip>); })}
            </div>
            {s.locked && <Note tone="mute">{s.locked}, buổi này không bán.</Note>}
            {!s.closes_at && phase === 'extra' && !s.locked && <Note tone="mute">Buổi này đã hết giờ nhận đăng ký bổ sung.</Note>}
            <StreetMap stalls={stallsOf(d, i, carts, picks[s.id])} onPick={tap} flipped={me?.flipped} compact />
          </>}
        </div>
      )}</Load>

      {cart && <Sheet title={`${chosen.length} lượt đang chọn`} onClose={() => setCart(false)} footer={<Button wide busy={act.busy && 'Đang giữ xe…'} disabled={!chosen.length} onClick={() => { setCart(false); void hold(); }}>Giữ xe, {vnd(chosen.length * w!.fee)}</Button>}>
        <ul className="divide-y divide-line">{chosen.map((x) => <li key={x.s.id + x.cart} className="flex items-center gap-2 py-1"><span className="flex-1">{slotName(x.s, x.cart)}</span><RemoveX label={`Bỏ ${slotName(x.s, x.cart)}`} onClick={() => setPicks((p) => { const left = p[x.s.id].filter((c) => c !== x.cart); const { [x.s.id]: _, ...rest } = p; return left.length ? { ...rest, [x.s.id]: left } : rest; })} /></li>)}</ul>
      </Sheet>}
      {wait && s && <Sheet title={`Hàng chờ ${partWord(s.part)} ${dow(s.date)} ${dm(s.date)}`} onClose={() => setWait(false)} footer={<Button wide busy={act.busy && 'Đang vào…'} onClick={() => void joinWait()}>Vào hàng chờ</Button>}>
        <p>Buổi này đã kín xe. Vào hàng chờ chưa phải đóng phí. Sau giờ đóng đăng ký, BQL xếp theo thứ tự; được xếp thì đơn vị có {w!.waitlist_pay_hours} giờ kể từ lúc công bố để đóng phí.</p>
        <Tick checked={flexible} onChange={(e) => setFlexible(e.target.checked)}>Nhận buổi khác nếu buổi này hết xe</Tick>
      </Sheet>}
      {other && s && <Sheet title={`Xe số ${other.cart}`} onClose={() => setOther(null)}><p className="font-semibold">{other.title}</p><p className="text-ink-2">{partName(s.part)} {dow(s.date)} {dm(s.date)}</p></Sheet>}
    </Screen>
  );
}

/** Lưới cả tuần: mỗi buổi 6 chấm, nhìn một cái biết buổi nào còn chỗ */
export function WholeWeek({ d, carts, onOpen, picks = {} }: { d: WeekMap; carts: CartPlace[]; onOpen: (k: number) => void; picks?: Picks }) {
  return (
    <Card className="grid grid-cols-[auto_1fr_1fr] items-center gap-2 p-3">
      <span /><b className="flex items-center justify-center gap-1 text-sm font-semibold"><Sunrise size={16} aria-hidden />Sáng</b><b className="flex items-center justify-center gap-1 text-sm font-semibold"><Sunset size={16} aria-hidden />Chiều</b>
      {d.sessions.map((s, k) => {
        const free = freeCarts(d, k, carts).length;
        return [k % 2 === 0 && <span key={s.date} className="num pr-1 text-sm font-semibold">{dayShort(s.date)}</span>,
          <button key={s.id} type="button" onClick={() => onOpen(k)} aria-label={`${partName(s.part)} ${dow(s.date)} ${dm(s.date)}, ${s.locked ?? `còn ${free} xe`}`} className={`min-h-16 rounded-xl p-2 ${s.part === 'S' ? 'bg-morning' : 'bg-afternoon'} ${picks[s.id]?.length ? 'outline-3 outline-blue' : ''}`}>
            {s.locked ? <span className="text-note">{s.locked}</span> : <><span className="mx-auto grid w-14 grid-cols-3 gap-1.5" aria-hidden>{carts.map((c) => { const on = d.slots.some((r) => r[0] === k && r[1] === c.id && r[2] !== 'h'); return <i key={c.id} className={`size-3.5 rounded-full border ${on ? 'border-cart-on bg-cart-on' : 'border-cart-off bg-card'}`} />; })}</span><span className="text-note">{free ? `còn ${free}` : 'kín'}</span></>}
          </button>];
      })}
      <p className="col-span-3 flex items-center gap-2 text-note text-ink-2"><MapPin size={14} aria-hidden />Chấm đầy là xe đã đăng ký, chấm rỗng là xe trống. Bấm ô để mở buổi.</p>
    </Card>
  );
}
