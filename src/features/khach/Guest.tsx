import { BookOpenText, Megaphone, ScrollText, ShieldCheck, Sunrise, Sunset, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Load, refresh, useAct, useMe, useRpc } from '../../app/query';
import { Logo } from '../../app/Logo';
import { canReach } from '../../data/lien-he';
import { call } from '../../data/repository';
import type { Contact, PublicSession, PublicToday } from '../../data/types';
import { vnd } from '../../domain/money';
import { shortUnit } from '../../domain/text';
import { dayLong, dayShort, dm, dow, hm, hmDay, isoDay, partName, partWord } from '../../domain/time';
import { Area, Button, Card, Chip, ContactLinks, Countdown, Empty, H2, LinkButton, Note, Screen, Sheet, useTick } from '../../ui/kit';
import { StreetMap, placeName, type Stall } from '../../ui/StreetMap';
import { ItemList } from '../../ui/ItemList';

export function GuestHome() {
  const q = useRpc('get_public_today', undefined, { refetchInterval: 60_000 });
  return (
    <Screen head={
      <header className="awning z-10 shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-[1120px] items-center gap-2.5 px-4 py-3"><Logo size={52} /><div className="min-w-0 flex-1"><h1 className="text-[1.3125rem] leading-tight font-extrabold sm:text-title">Tuyến phố <br className="sm:hidden" />Thanh niên</h1><p className="text-note sm:text-sm">Trường Đại học Y Dược Cần Thơ</p></div><LinkButton small look="plain" to="/dang-nhap">Đăng nhập</LinkButton></div>
      </header>}>
      <div className="lop space-y-4"><Load q={q} tall rows={1}>{(d) => <Body d={d} />}</Load></div>
    </Screen>
  );
}
export const publicStalls = (d: PublicToday, s: PublicSession): Stall[] => d.carts.map((c): Stall => {
  const x = s.slots.find((y) => y.cart === c.id), base = { cart: c.id, side: c.side, pos: c.pos };
  if (s.locked) return { ...base, state: 'locked', title: 'Khóa buổi' };
  if (x) return { ...base, state: 'confirmed', title: shortUnit(x.unit), note: x.stopped ? 'Tạm dừng' : x.items?.length ? `${x.items.length} món` : '' };
  return s.out.includes(c.id) || !c.active ? { ...base, state: 'broken', title: 'Đang sửa' } : { ...base, state: 'free', title: 'Không có gian hàng' };
});
/** Khi nào đăng ký, giá bao nhiêu, bấm vào đâu. Luôn nằm trên sơ đồ, tự đổi đúng giờ mở và giờ đóng theo giờ máy chủ */
function Register({ r }: { r: NonNullable<PublicToday['registration']> }) {
  const t = useTick(), open = t >= Date.parse(r.open_at), over = t >= Date.parse(r.close_at);
  useEffect(() => { if (!over) return; const id = setTimeout(() => void refresh('get_public_today'), Math.random() * 3000); return () => clearTimeout(id); }, [over]);   // hỏi đợt kế, rải ra để máy chủ khỏi dồn
  if (over) return null;
  const shut = isoDay(r.open_at) === isoDay(r.close_at) ? hm(r.close_at) : hmDay(r.close_at);
  return (
    <section aria-label="Đăng ký xe" className={`rounded-card px-3 py-2.5 ${open ? 'bg-sun' : 'border border-line bg-card'}`}>
      <div className="flex items-center gap-3"><h2 className="min-w-0 flex-1 text-lg font-semibold">{open ? 'Đang nhận đăng ký' : 'Đăng ký xe'} tuần {r.week_no}</h2><LinkButton small look={open ? 'main' : 'plain'} to={open ? '/dang-ky' : '/quy-trinh'}>{open ? 'Đăng ký xe' : 'Xem cách đăng ký'}</LinkButton></div>
      <p className={`num mt-1 text-sm ${open ? '' : 'text-ink-2'}`}>{open ? <>Còn <Countdown to={r.close_at} />.</> : `Mở ${hmDay(r.open_at)}, đóng ${shut}.`}{!!r.fee && ` Lệ phí ${vnd(r.fee)} mỗi xe, mỗi buổi.`}</p>
    </section>
  );
}
function Body({ d }: { d: PublicToday }) {
  const live = d.now ?? d.next, isToday = live && live.date === isoDay(d.server_now);
  const [open, setOpen] = useState<number | null>(null), [day, setDay] = useState<string | null>(null);
  const days = [...new Set(d.week?.sessions.map((s) => s.date) ?? [])];
  return (
    <>
      {d.registration && <Register key={d.registration.week_no} r={d.registration} />}
      {live ? <section>
        <div className="mb-2 flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{d.now ? 'Hôm nay bán gì' : 'Buổi kế tiếp'}</h2>{d.now && <span className="rounded-full bg-coral px-2.5 py-1 text-note font-semibold">Đang bán</span>}</div>
        <p className="mb-2 flex items-center gap-1.5 text-sm">{live.part === 'S' ? <Sunrise size={18} aria-hidden /> : <Sunset size={18} aria-hidden />}<span className="num">{partName(live.part)} {dayShort(live.date)}, {hm(live.starts_at)} đến {hm(live.ends_at)}</span></p>
        <StreetMap stalls={publicStalls(d, live)} flipped={d.flipped} onPick={setOpen} />
        <p className="mt-2 text-center text-sm text-ink-2">{isToday || d.now ? 'Bấm vào xe để xem món và giá.' : 'Món và giá hiện vào đúng ngày bán.'}</p>
      </section> : <Card><Empty title="Hiện chưa có buổi bán nào">Bạn quay lại sau nhé.</Empty></Card>}
      {d.now && d.next && <Card className="flex items-center gap-3 p-3"><div className="flex-1"><p className="font-semibold">Buổi kế tiếp</p><p className="num text-sm text-ink-2">{partName(d.next.part)} {dow(d.next.date)} {dm(d.next.date)}, {d.next.slots.length} gian hàng</p></div><span className="num text-sm">sau <Countdown to={d.next.starts_at} /></span></Card>}
      {d.week && <section><H2>Lịch tuần {d.week.week_no}</H2><div className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">{days.map((x) => <Chip key={x} on={day === x} onClick={() => setDay(day === x ? null : x)}>{dayShort(x)}</Chip>)}</div>
        {day && <Card className="mt-2 divide-y divide-line py-1">{d.week.sessions.filter((s) => s.date === day).map((s) => <div key={s.id} className="py-2.5"><p className="font-semibold">{partName(s.part)}</p>{s.locked ? <p className="text-ink-2">Không bán: {s.locked}</p> : s.slots.length ? <ul>{s.slots.map((x) => <li key={x.cart}>Xe {x.cart}: {x.unit}</li>)}</ul> : <p className="text-ink-2">Chưa có gian hàng</p>}</div>)}</Card>}
        {d.week.changes.length > 0 && <details className="mt-2 text-sm"><summary className="min-h-11 py-2 font-semibold">Đã điều chỉnh ({d.week.changes.length})</summary><ul className="space-y-1">{d.week.changes.map((c, i) => <li key={i}>{hmDay(c.at)}: {c.kind === 'move' ? `đổi sang ${c.to}` : c.kind === 'swap' ? 'hai đơn vị đổi chỗ cho nhau' : 'hủy một lượt'}</li>)}</ul></details>}</section>}
      <section className="grid gap-2 sm:grid-cols-2">
        <Go to="/noi-quy" icon={ScrollText} title="Nội quy chung" sub="Có phần riêng cho người mua" /><Go to="/quy-trinh" icon={BookOpenText} title="Quy trình" sub="Đăng ký gian hàng, một buổi bán" /><Go to="/quyen-rieng-tu" icon={ShieldCheck} title="Quyền riêng tư" sub="Web lưu gì, ai xem, bao lâu" /><TellBql />
      </section>
      <ContactCard c={d.contact} />
      {open && live && <StallSheet d={d} s={live} cart={open} onClose={() => setOpen(null)} />}
    </>
  );
}
const Go = ({ to, icon: Icon, title, sub }: { to: string; icon: LucideIcon; title: string; sub: string }) => <Link to={to} className="flex min-h-16 items-center gap-3 rounded-card border border-line bg-card p-3.5"><Icon size={24} aria-hidden className="text-blue" /><span><b className="block font-semibold">{title}</b><span className="text-sm text-ink-2">{sub}</span></span></Link>;
export function ContactCard({ c }: { c: Contact }) {
  return <Card><H2>Liên hệ BQL</H2>{canReach(c) ? <>{c.name && <p>Phụ trách: <b>{c.name}</b></p>}<ContactLinks c={c} /></> : <p className="text-ink-2">Đang cập nhật</p>}</Card>;
}
function StallSheet({ d, s, cart, onClose }: { d: PublicToday; s: PublicSession; cart: number; onClose: () => void }) {
  const x = s.slots.find((y) => y.cart === cart), r = d.registration, t = useTick();
  // Xe không có đơn vị cũng phải trả lời, để người bấm khỏi tưởng web treo
  if (!x || s.locked) {
    const fixing = s.out.includes(cart) || !d.carts.find((c) => c.id === cart)?.active, buoi = `buổi ${partWord(s.part)} ${dayShort(s.date)}`;
    return (
      <Sheet title={`Xe số ${cart}`} onClose={onClose}>
        <p className="mb-4">{s.locked ? <>Buổi này không bán: {s.locked}.</> : fixing ? <><b className="font-semibold">Xe đang sửa</b>, {buoi} không nhận gian hàng.</> : <>Xe số {cart}, {buoi} chưa có gian hàng.</>}</p>
        <div className="space-y-2">{!s.locked && r && t >= Date.parse(r.open_at) && t < Date.parse(r.close_at) && <LinkButton wide to="/dang-ky">Đăng ký xe</LinkButton>}{d.now?.id === s.id && <TellBql cart={cart} />}</div>
      </Sheet>
    );
  }
  return <Sheet title={`Xe số ${cart}`} onClose={onClose}><p className="text-lg font-semibold">{x.unit}</p>{x.stopped && <div className="my-2"><Note>Gian hàng đang tạm dừng.</Note></div>}{x.items ? <ItemList items={x.items} /> : <p className="mt-2 text-ink-2">Món và giá hiện vào đúng ngày bán, {dow(s.date)} {dm(s.date)}.</p>}</Sheet>;
}
export function TellBql({ cart }: { cart?: number }) {
  const act = useAct();
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [id, setId] = useState(() => crypto.randomUUID());
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-16 w-full items-center gap-3 rounded-card border border-line bg-card p-3.5 text-left"><Megaphone size={24} aria-hidden className="text-blue" /><span><b className="block font-semibold">Báo cho BQL</b><span className="text-sm text-ink-2">Bán sai giờ, sai chỗ, xe hỏng…</span></span></button>
      {open && <Sheet title={cart ? `Báo tin về xe số ${cart}` : 'Báo cho BQL'} onClose={() => setOpen(false)} footer={<Button wide disabled={text.trim().length < 5} busy={act.busy && 'Đang gửi…'} onClick={() => act.run(() => call('report_to_bql', { p_id: id, p_cart: cart ?? null, p_body: text }), () => { setOpen(false); setText(''); setId(crypto.randomUUID()); })}>Gửi</Button>}><Area label="Chuyện gì đang xảy ra?" rows={4} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} hint="Không cần để lại tên. Muốn BQL gọi lại thì ghi cách liên hệ." /></Sheet>}
    </>
  );
}

/** Trang mở từ mã QR dán trên xe. Chỉ xem, không có đường nào ghi người mua. */
export function CartPage() {
  const n = Number(useParams().n), q = useRpc('get_public_today', undefined, { refetchInterval: 60_000 }), { data: me } = useMe();
  if (!(n >= 1 && n <= 6)) return <Screen title="Xe gian hàng" back="/"><Empty title="Không có xe số này" /></Screen>;
  return (
    <Screen title={`Xe số ${n}`} back="/">
      <Load q={q}>{(d) => {
        const s = d.now ?? (d.next?.date === isoDay(d.server_now) ? d.next : null), x = s?.slots.find((y) => y.cart === n), c = d.carts.find((y) => y.id === n)!;
        return <>
          {s ? <p className="num text-sm">{partName(s.part)} {dayLong(s.date)}, {hm(s.starts_at)} đến {hm(s.ends_at)}{d.now ? '' : ', chưa tới giờ bán'}</p> : null}
          {x ? <Card><p className="text-title font-extrabold">{x.unit}</p><p className="mb-2 text-sm text-ink-2">Xe số {n}, {placeName(c.pos)}</p>{x.stopped && <Note>Gian hàng đang tạm dừng.</Note>}<ItemList items={x.items ?? []} /></Card>
            : <Card><Empty title={s ? `${partWord(s.part) === 'sáng' ? 'Sáng' : 'Chiều'} nay xe số ${n} không có đơn vị nào` : 'Hiện không phải giờ bán'}>Thấy có người đang bán ở xe này, bạn báo BQL giúp nhé.</Empty></Card>}
          <TellBql cart={n} />
          {me?.kind === 'unit' && <LinkButton wide to="/buoi-ban">Mở buổi bán của đơn vị</LinkButton>}
          <LinkButton wide look="plain" to="/">Xem cả tuyến phố</LinkButton>
        </>;
      }}</Load>
    </Screen>
  );
}
