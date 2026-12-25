import { Bell, ChevronRight, Sunrise, Sunset } from 'lucide-react';
import { Link } from 'react-router';
import { Load, useMe, useRpc } from '../../app/query';
import { Logo } from '../../app/Logo';
import { now } from '../../data/clock';
import type { Home, Me } from '../../data/types';
import { nextTasks } from '../../domain/next-task';
import { dow, dm, hm, isoDay, partName } from '../../domain/time';
import { Badge, Card, Countdown, Empty, H2, LinkButton, Note, Screen, useTick } from '../../ui/kit';
import { Cart } from '../../ui/Cart';

export function Component() {
  const { data: me } = useMe();
  const q = useRpc('get_home', undefined, { refetchInterval: 60_000 });
  return (
    <Screen head={<HomeHead me={me!} />}>
      <div className="lop pt-1">{me?.unit?.status === 'locked' && <div className="mb-4"><Note tone="bad">Tài khoản đang bị khóa{me.unit.lock_reason ? `: ${me.unit.lock_reason}` : ''}. Đơn vị vẫn xem được đơn cũ.</Note></div>}
        <Load q={q} rows={3}>{(h) => <Body h={h} />}</Load></div>
    </Screen>
  );
}
export function HomeHead({ me }: { me: Me }) {
  return (
    <header className="awning z-10 shrink-0 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-[1120px] items-center gap-3 px-4 pt-3 pb-2"><Logo size={44} />
        <div className="min-w-0 flex-1"><p className="truncate text-note font-semibold">Tuyến phố Thanh niên</p><h1 className="truncate text-lg leading-tight font-extrabold">{me.unit?.name ?? me.name}</h1></div>
        <Bells n={me.unread} to={me.kind === 'unit' ? '/them/thong-bao' : '/bql/thong-bao'} /></div>
    </header>
  );
}
export const Bells = ({ n, to }: { n: number; to: string }) => <Link to={to} aria-label={n ? `Thông báo, ${n} chưa đọc` : 'Thông báo'} className="relative grid size-11 place-items-center rounded-full"><Bell size={24} aria-hidden />{n > 0 && <span className="num absolute top-0.5 right-0 min-w-5 rounded-full bg-red px-1 text-center text-note leading-5 font-extrabold text-white ring-2 ring-white">{n > 99 ? '99+' : n}</span>}</Link>;

function Body({ h }: { h: Home }) {
  useTick(20_000);
  const tasks = nextTasks(h, now()), coming = h.sessions.filter((b) => Date.parse(b.ends_at) > now());
  return (
    <div className="lop space-y-5 lg:grid lg:grid-cols-[1.2fr_1fr] lg:gap-6 lg:space-y-0">
      <section aria-label="Việc tiếp theo" className="lop space-y-3">
        {tasks.slice(0, 3).map((t, i) => (
          <div key={t.key} className={`rounded-card p-4 ${i === 0 ? 'bg-sun' : 'border border-line bg-card'}`}>
            {i === 0 && <p className="text-note font-semibold">Việc tiếp theo</p>}
            <p className={`${i === 0 ? 'text-lg' : ''} font-semibold`}>{t.text}{t.countdown && <>, {t.key === 'soon' ? 'mở sau' : 'còn'} <Countdown to={t.countdown} /></>}</p>
            {t.sub && <p className={`text-sm ${i === 0 ? '' : 'text-ink-2'}`}>{t.sub}</p>}
            <LinkButton to={t.to} look={i === 0 ? 'main' : 'plain'} small={i > 0} className="mt-3">{t.action}</LinkButton>
          </div>
        ))}
        {!tasks.length && <Card><Empty title="Chưa có việc gì cần làm">BQL mở đăng ký vào thứ Sáu hằng tuần.</Empty></Card>}
      </section>
      <div className="lop space-y-5">
        <section><H2>Lịch bán sắp tới</H2>
          {coming.length ? <ul className="space-y-2">{coming.map((b) => { const Icon = b.part === 'S' ? Sunrise : Sunset, live = Date.parse(b.starts_at) <= now(); return (
            <li key={b.id}><Link to={`/buoi-ban/${b.id}`} className={`flex items-center gap-3 rounded-card p-3 ${b.part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}><Cart n={b.cart} state="confirmed" className="h-14 shrink-0" /><span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 font-semibold"><Icon size={18} aria-hidden />{dow(b.date)} {dm(b.date)}</span><span className="num text-sm">{partName(b.part)}, {hm(b.starts_at)} đến {hm(b.ends_at)}</span></span>{live ? <span className="rounded-full bg-coral px-2.5 py-1 text-note font-semibold">Đang bán</span> : b.date === isoDay(now()) && <span className="rounded-full bg-coral px-2.5 py-1 text-note font-semibold">Hôm nay</span>}<ChevronRight size={20} aria-hidden /></Link></li>); })}</ul>
            : <p className="text-ink-2">Chưa có buổi nào. Buổi đã duyệt hiện ở đây sau giờ công bố.</p>}
        </section>
        <section><H2 right={<Link to="/them/thong-bao" className="text-sm font-semibold text-blue-deep">Xem hết</Link>}>Thông báo mới</H2>
          {h.notices.length ? <Card className="divide-y divide-line py-1">{h.notices.map((n) => <Link key={n.id} to={n.link ?? '/them/thong-bao'} className="block py-2.5"><span className={`flex items-start gap-2 ${n.read ? '' : 'font-semibold'}`}><span className="flex-1">{n.title}</span>{n.urgent && <Badge tone="bad">Khẩn</Badge>}</span>{n.body && <span className="line-clamp-2 text-sm text-ink-2">{n.body}</span>}</Link>)}</Card> : <p className="text-ink-2">Chưa có thông báo.</p>}
        </section>
      </div>
    </div>
  );
}
