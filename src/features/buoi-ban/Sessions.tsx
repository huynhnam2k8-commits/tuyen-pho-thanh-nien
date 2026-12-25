import { ChevronRight } from 'lucide-react';
import { Link, Navigate } from 'react-router';
import { Load, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import type { MyBooking } from '../../data/types';
import { dm, dow, hm, partName } from '../../domain/time';
import { Badge, Card, Empty, H2, LinkButton, Screen } from '../../ui/kit';
import { Cart } from '../../ui/Cart';

/** Đến giờ thì vào thẳng buổi đang diễn ra; ngày không bán thì hiện buổi kế tiếp và lịch sử báo cáo */
export function Component() {
  const q = useRpc('get_my_sessions', undefined, { refetchInterval: 60_000 });
  const live = q.data?.bookings.filter((b) => Date.parse(b.receive_from) <= now() && Date.parse(b.report_until) > now() && !b.report?.submitted_at) ?? [];
  if (live.length === 1) return <Navigate to={`/buoi-ban/${live[0].id}`} replace />;
  return (
    <Screen title="Buổi bán">
      <Load q={q}>{({ bookings }) => {
        const coming = bookings.filter((b) => Date.parse(b.report_until) > now() && !b.report?.submitted_at), past = bookings.filter((b) => !coming.includes(b)).reverse();
        return <>
          <section><H2>{live.length > 1 ? 'Hôm nay' : 'Buổi kế tiếp'}</H2>{coming.length ? <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">{coming.map((b) => <li key={b.id}><Item b={b} /></li>)}</ul> : <Card><Empty title="Chưa có buổi bán nào">Lượt đã duyệt hiện ở đây sau giờ công bố thứ Bảy.</Empty></Card>}</section>
          <LinkButton wide look="plain" to="/quy-trinh#buoi-ban">Đọc quy trình một buổi bán</LinkButton>
          {past.length > 0 && <section><H2>Lịch sử báo cáo</H2><ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">{past.map((b) => <li key={b.id}><Item b={b} /></li>)}</ul></section>}
        </>;
      }}</Load>
    </Screen>
  );
}
function Item({ b }: { b: MyBooking }) {
  const over = Date.parse(b.ends_at) <= now(), r = b.report;
  return (
    <Link to={`/buoi-ban/${b.id}`} className={`flex items-center gap-3 rounded-card p-3 ${b.part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}><Cart n={b.cart} state="confirmed" className="h-14 shrink-0" />
      <span className="min-w-0 flex-1"><b className="block font-semibold">{dow(b.date)} {dm(b.date)}</b><span className="num text-sm">{partName(b.part)}, {hm(b.starts_at)} đến {hm(b.ends_at)}</span></span>
      {over && <Badge tone={!r?.submitted_at ? 'bad' : r.review === 'bad' ? 'bad' : r.is_late ? 'warn' : 'ok'}>{!r?.submitted_at ? 'Chưa báo cáo' : r.review === 'bad' ? 'Chưa đạt' : r.is_late ? 'Nộp trễ' : r.review === 'ok' ? 'Đạt' : 'Đã nộp'}</Badge>}<ChevronRight size={20} aria-hidden /></Link>
  );
}
