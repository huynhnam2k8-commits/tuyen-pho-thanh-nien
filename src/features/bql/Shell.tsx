import { Banknote, BarChart3, Bell, CalendarClock, ClipboardCheck, FileClock, House, KeyRound, LogOut, Map as MapIcon, Menu, MessageSquareText, ReceiptText, Settings as Cog, ShieldCheck, Siren, UsersRound, UserRoundSearch, Wrench, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Rail, Tabs } from '../../app/App';
import { useMe, useRpc } from '../../app/query';
import type { Role } from '../../data/types';
import { hmDay } from '../../domain/time';
import { Badge, Button, Card, H2, Screen } from '../../ui/kit';
import { ROLE_NAME } from '../chung/chung';
import { MfaGate } from '../tai-khoan/Mfa';
import { LogoutSheet, Notices, Password, Row } from '../them/More';

type Item = [string, string, LucideIcon, Role[] | null];
// Mục nào vai trò không có quyền thì không hiện
const ALL: Item[] = [
  ['/bql', 'Hôm nay', House, null], ['/bql/so-do', 'Sơ đồ tuần', MapIcon, null], ['/bql/minh-chung', 'Minh chứng', ReceiptText, ['fee']], ['/bql/yeu-cau', 'Yêu cầu', MessageSquareText, null], ['/bql/hoan-phi', 'Hoàn phí', Banknote, ['fee', 'head']],
  ['/bql/bao-cao', 'Báo cáo cuối buổi', ClipboardCheck, ['duty', 'map', 'head']], ['/bql/truc', 'Trực và vi phạm', Siren, ['duty', 'map', 'head']], ['/bql/phan-cong', 'Bảng phân công', CalendarClock, null], ['/bql/xe', 'Xe và hư hỏng', Wrench, ['duty', 'map', 'head']], ['/bql/nguoi-mua', 'Người mua', UserRoundSearch, ['admin']],
  ['/bql/don-vi', 'Đơn vị', UsersRound, ['fee', 'map', 'head']], ['/bql/thong-bao', 'Thông báo', Bell, null], ['/bql/thong-ke', 'Thống kê', BarChart3, ['fee', 'map', 'head']], ['/bql/nhat-ky', 'Nhật ký', FileClock, ['admin']], ['/bql/thiet-lap', 'Thiết lập', Cog, ['map', 'fee', 'head']],
];
export const useCan = () => { const { data: me } = useMe(); return (...rs: Role[]) => !!me && (rs.some((r) => me.roles.includes(r)) || (me.roles.includes('admin') && !(rs.length === 1 && rs[0] === 'head'))); };
const useItems = () => { const can = useCan(); return ALL.filter((i) => !i[3] || can(...i[3])); };

export function StaffShell({ children }: { children: ReactNode }) {
  const items = useItems(), { data: me } = useMe(), can = useCan();
  const q = useRpc('get_staff_today', undefined, { refetchInterval: 60_000 }), d = q.data;
  const dots: Record<string, number> = d ? { '/bql/minh-chung': d.to_review ?? 0, '/bql/yeu-cau': d.requests ?? 0, '/bql/hoan-phi': d.refunds ?? 0, '/bql/bao-cao': d.missing_reports ?? 0, '/bql/xe': d.damages ?? 0, '/bql/don-vi': d.units_pending ?? 0, '/bql/so-do': can('head') ? d.changes ?? 0 : 0, '/bql/thong-bao': me?.unread ?? 0 } : {};
  const phone: [string, string, LucideIcon][] = [['/bql', 'Hôm nay', House], ['/bql/so-do', 'Sơ đồ', MapIcon], can('fee') ? ['/bql/minh-chung', 'Minh chứng', ReceiptText] : ['/bql/truc', 'Trực', Siren], ['/bql/yeu-cau', 'Yêu cầu', MessageSquareText], ['/bql/them', 'Thêm', Menu]];
  return <div className="flex h-full"><Rail items={items.map(([a, b, c]) => [a, b, c])} dots={dots} title={me?.roles.map((r) => ROLE_NAME[r]).join(', ') || 'Chưa có vai trò'} /><div className="flex min-w-0 flex-1 flex-col"><div className="min-h-0 flex-1">{children}</div><Tabs items={phone} dots={dots} /></div></div>;
}
export function StaffMore() {
  const items = useItems(), { data: me } = useMe(), [out, setOut] = useState(false), [mfa, setMfa] = useState(false);
  if (mfa) return <MfaGate onDone={() => setMfa(false)} onSkip={() => setMfa(false)} />;
  return (
    <Screen title="Thêm">
      <Card className="flex flex-wrap items-center gap-2"><b className="flex-1 font-semibold">{me?.name}</b>{me?.roles.map((r) => <Badge key={r} tone="wait">{ROLE_NAME[r]}</Badge>)}</Card>
      <Card className="py-1">{items.filter((i) => !['/bql', '/bql/so-do', '/bql/yeu-cau'].includes(i[0])).map(([to, text, Icon]) => <Row key={to} to={to} icon={Icon} n={to === '/bql/thong-bao' ? me?.unread : undefined}>{text}</Row>)}<Row to="/bql/mat-khau" icon={KeyRound}>Đổi mật khẩu</Row></Card>
      {me?.mfa === 'optional' && <Button wide look="plain" icon={ShieldCheck} onClick={() => setMfa(true)}>Bật xác thực hai lớp</Button>}
      <Button wide look="plain" icon={LogOut} onClick={() => setOut(true)}>Đăng xuất</Button>
      {out && <LogoutSheet onClose={() => setOut(false)} />}
    </Screen>
  );
}
export const StaffNotices = () => <Notices back="/bql/them" top={<Unread />} />;
/** Tin khẩn đã gửi mà còn đơn vị chưa bấm Đã đọc, để BQL biết cần gọi ai */
function Unread() {
  const q = useRpc('get_unread_urgent', undefined, { refetchInterval: 60_000 });
  return q.data?.length ? <section className="mx-auto max-w-2xl"><H2>Tin khẩn còn đơn vị chưa đọc</H2><Card className="divide-y divide-line py-1">{q.data.map((x) => <div key={x.title + x.at} className="py-2.5"><p className="font-semibold">{x.title}</p><p className="num text-sm text-ink-2">Gửi {hmDay(x.at)}. {x.unread.length}/{x.total} đơn vị chưa đọc: {x.unread.join(', ')}</p></div>)}</Card></section> : null;
}
export const StaffPassword = () => <Password back="/bql/them" />;
export const useParam = (k: string) => new URLSearchParams(useLocation().search).get(k);
