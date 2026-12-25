import { ChevronRight, MessageSquareText } from 'lucide-react';
import { Link } from 'react-router';
import { Load, useAct, useRpc } from '../../app/query';
import { call } from '../../data/repository';
import type { Order } from '../../data/types';
import { vnd } from '../../domain/money';
import { dm, dow, partWord } from '../../domain/time';
import { Button, Card, Empty, H2, LinkButton, Screen } from '../../ui/kit';
import { OrderBadge, slotText } from '../chung/chung';

export function Component() {
  const q = useRpc('get_my_orders', undefined, { refetchInterval: 60_000 }), act = useAct();
  return (
    <Screen title="Đơn của tôi" right={<LinkButton small look="text" icon={MessageSquareText} to="/don/yeu-cau">Yêu cầu</LinkButton>}>
      <Load q={q} rows={4}>{({ orders, wishes }) => {
        const weeks = [...new Set(orders.map((o) => o.week.week_no))];
        return <>
          {wishes.length > 0 && <section><H2>Đang trong hàng chờ</H2><Card className="divide-y divide-line py-1">{wishes.map((w) => <div key={w.id} className="flex items-center gap-2 py-2"><div className="flex-1"><p className="font-semibold">{partWord(w.part) === 'sáng' ? 'Sáng' : 'Chiều'} {dow(w.date)} {dm(w.date)}</p><p className="text-sm text-ink-2">{w.ahead ? `Trước bạn còn ${w.ahead} đơn vị` : 'Bạn đứng đầu'}{w.flexible && ', nhận buổi khác nếu kín'}</p></div><Button small look="plain" onClick={() => act.run(() => call('leave_waitlist', { p_wish: w.id }), 'Đã rời hàng chờ')}>Rời</Button></div>)}</Card></section>}
          {!orders.length && !wishes.length && <Empty title="Chưa có đơn nào" action={<LinkButton to="/dang-ky">Mở trang Đăng ký</LinkButton>}>Đăng ký mở lúc 13h00 thứ Sáu hằng tuần.</Empty>}
          {weeks.map((n) => <section key={n}><H2>Tuần {n}</H2><ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">{orders.filter((o) => o.week.week_no === n).map((o) => <li key={o.id}><OrderCard o={o} /></li>)}</ul></section>)}
        </>;
      }}</Load>
    </Screen>
  );
}
export function OrderCard({ o }: { o: Order }) {
  return (
    <Link to={`/don/${o.id}`} className="flex h-full items-center gap-2 rounded-card border border-line bg-card p-3.5">
      <div className="min-w-0 flex-1 space-y-1.5"><div>{o.bookings.map((b) => <p key={b.id} className={`font-semibold ${!b.active && o.status !== 'expired' && o.status !== 'rejected' && o.status !== 'cancelled' ? 'line-through' : ''}`}>{slotText(b)}</p>)}</div>
        <div className="flex flex-wrap items-center gap-2"><OrderBadge o={o} /><span className="num text-sm text-ink-2">{vnd(o.amount)}, đơn {o.code}</span></div></div>
      <ChevronRight size={20} aria-hidden className="shrink-0 text-ink-2" />
    </Link>
  );
}
