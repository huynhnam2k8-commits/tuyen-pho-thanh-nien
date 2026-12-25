import { QueryClientProvider } from '@tanstack/react-query';
import { CalendarPlus, House, Menu, ReceiptText, Store, WifiOff, type LucideIcon } from 'lucide-react';
import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, MemoryRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router';
import { now } from '../data/clock';
import { AppError } from '../data/errors';
import { call, DEMO } from '../data/repository';
import type { Me } from '../data/types';
import { hm } from '../domain/time';
import { CartPage, GuestHome } from '../features/khach/Guest';
import { CartSymbol } from '../ui/Cart';
import { Button, Empty, LinkButton, Screen, Skeleton, Toasts } from '../ui/kit';
import { qc, useMe, useOnline } from './query';

const BASE = import.meta.env.BASE_URL;
type Pick<M> = (m: M) => ComponentType;
const page = <M,>(load: () => Promise<M>, pick: Pick<M>) => { const C = lazy(() => load().then((m) => ({ default: pick(m) }))); return <C />; };
const unit = (pick: Pick<typeof import('../features/unit')>) => page(() => import('../features/unit'), pick);
const bql = (pick: Pick<typeof import('../features/bql')>) => page(() => import('../features/bql'), pick);
const info = (pick: Pick<typeof import('../features/khach/Docs')>) => page(() => import('../features/khach/Docs'), pick);

const routes = (
  <Route element={<Root />}>
    <Route index element={<Front />} />
    <Route path="xe/:n" element={<CartPage />} />
    <Route path="noi-quy" element={info((m) => m.Rules)} /><Route path="quy-trinh" element={info((m) => m.Process)} /><Route path="quyen-rieng-tu" element={info((m) => m.Privacy)} />
    <Route path="dang-nhap" element={page(() => import('../features/tai-khoan/Login'), (m) => m.Component)} /><Route path="kich-hoat" element={page(() => import('../features/tai-khoan/Activate'), (m) => m.Component)} /><Route path="xin-mo-tai-khoan" element={page(() => import('../features/tai-khoan/AskAccount'), (m) => m.Component)} />
    {import.meta.env.MODE === 'demo' && <Route path="m" element={page(() => import('./DemoBuyer'), (m) => m.Component)} />}
    <Route element={<Need kind="unit" />}>
      <Route path="dang-ky" element={unit((m) => m.PickCarts)} /><Route path="dang-ky/:id/mat-hang" element={unit((m) => m.Items)} /><Route path="dang-ky/:id/dong-phi" element={unit((m) => m.Pay)} /><Route path="dang-ky/:id/minh-chung" element={unit((m) => m.Proof)} /><Route path="dang-ky/:id/xong" element={unit((m) => m.Sent)} />
      <Route path="don" element={unit((m) => m.Orders)} /><Route path="don/yeu-cau" element={unit((m) => m.Requests)} /><Route path="don/:id" element={unit((m) => m.OrderDetail)} />
      <Route path="buoi-ban" element={unit((m) => m.Sessions)} /><Route path="buoi-ban/:id" element={unit((m) => m.Session)} />
      <Route path="them" element={unit((m) => m.UnitMore)} /><Route path="them/thong-bao" element={unit((m) => m.Notices)} /><Route path="them/don-vi" element={unit((m) => m.UnitInfo)} /><Route path="them/chap-hanh" element={unit((m) => m.Compliance)} /><Route path="them/mat-khau" element={unit((m) => m.Password)} />
    </Route>
    <Route path="bql" element={<Need kind="staff" />}>
      <Route index element={bql((m) => m.Today)} /><Route path="so-do" element={bql((m) => m.WeekBoard)} /><Route path="minh-chung" element={bql((m) => m.Review)} /><Route path="yeu-cau" element={bql((m) => m.StaffRequests)} /><Route path="them" element={bql((m) => m.StaffMore)} />
      <Route path="hoan-phi" element={bql((m) => m.Refunds)} /><Route path="bao-cao" element={bql((m) => m.Reports)} /><Route path="truc" element={bql((m) => m.Duty)} /><Route path="phan-cong" element={bql((m) => m.Shifts)} /><Route path="xe" element={bql((m) => m.Carts)} /><Route path="nguoi-mua" element={bql((m) => m.BuyersAdmin)} />
      <Route path="don-vi" element={bql((m) => m.Units)} /><Route path="thong-bao" element={bql((m) => m.StaffNotices)} /><Route path="thong-ke" element={bql((m) => m.Statistics)} /><Route path="nhat-ky" element={bql((m) => m.Audit)} /><Route path="thiet-lap" element={bql((m) => m.Settings)} /><Route path="mat-khau" element={bql((m) => m.StaffPassword)} />
    </Route>
    <Route path="*" element={<Screen title="Không có trang này" back="/"><Empty title="Đường dẫn này không còn dùng" action={<LinkButton to="/">Về trang chính</LinkButton>} /></Screen>} />
  </Route>
);

// Đợi trang hiện xong mới tải sẵn cho lần sau, để lần đầu trên 4G không phải giành mạng
const UpdateBar = lazy(() => new Promise((r) => setTimeout(r, 3000)).then(() => import('./UpdateBar')));
const DemoBar = import.meta.env.MODE === 'demo' ? lazy(() => import('./DemoBar')) : null;
const MfaGate = lazy(() => import('../features/tai-khoan/Mfa').then((m) => ({ default: m.MfaGate })));

class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (!this.state.bad) return this.props.children;
    return <div className="p-4"><Empty title="Trang này vừa gặp trục trặc" action={<Button onClick={() => location.reload()}>Tải lại</Button>}>Phần bạn đã gửi vẫn còn. Nếu vẫn lỗi, bạn chụp màn hình gửi BQL.</Empty></div>;
  }
}
const screens = <Guard><Routes>{routes}</Routes></Guard>;
export const App = () => <QueryClientProvider client={qc}><CartSymbol />{DEMO ? <MemoryRouter><DemoGo />{screens}</MemoryRouter> : <BrowserRouter basename={BASE.replace(/\/$/, '') || '/'}>{screens}</BrowserRouter>}<Toasts /></QueryClientProvider>;
/** Bản xem thử không có thanh địa chỉ: thanh công cụ và bài chụp màn hình chuyển trang qua hàm này */
function DemoGo() { const go = useNavigate(); useEffect(() => { Object.assign(window, { tptnGo: go }); }, [go]); return null; }

function Root() {
  const { data: me } = useMe();
  return (
    <div className="flex h-full flex-col">
      {DemoBar && <Suspense><DemoBar /></Suspense>}
      {!DEMO && me?.test && <p className="bg-coral px-3 py-1 text-center text-note font-semibold">Dữ liệu mẫu, không chuyển tiền thật</p>}
      {!DEMO && import.meta.env.PROD && <Suspense><UpdateBar /></Suspense>}
      <Offline />
      {me && <Urgent me={me} />}
      <div className="min-h-0 flex-1"><Suspense fallback={<div className="p-4"><Skeleton rows={4} /></div>}><Outlet /></Suspense></div>
    </div>
  );
}
function Offline() {
  const on = useOnline(), [since, setSince] = useState('');
  useEffect(() => { if (!on) setSince(hm(now())); }, [on]);
  return on ? null : <p role="status" className="flex items-center justify-center gap-2 bg-afternoon px-3 py-1.5 text-sm font-semibold"><WifiOff size={16} aria-hidden />Mất mạng, đang hiện dữ liệu lúc {since}</p>;
}
/** Thông báo khẩn nằm trên cùng cho tới khi bấm Đã đọc */
function Urgent({ me }: { me: Me }) {
  const n = me.urgent[0];
  if (!n) return null;
  const read = () => { qc.setQueryData<Me>(['me'], (d) => d && { ...d, urgent: d.urgent.slice(1), unread: Math.max(0, d.unread - 1) }); void call('mark_read', { p_ids: [n.id] }); };
  return <div role="alert" className="flex items-center gap-2 bg-red px-3 py-1.5 text-white"><div className="min-w-0 flex-1 text-sm"><b className="font-extrabold">{n.title}</b>{n.body && <span className="line-clamp-2">{n.body}</span>}</div>{n.link && <NavLink to={n.link} onClick={read} className="min-h-11 content-center px-2 text-sm font-semibold underline">Xem</NavLink>}<button type="button" onClick={read} className="min-h-11 rounded-xl border border-white px-2.5 text-sm font-semibold">Đã đọc</button></div>;
}

const TABS: [string, string, LucideIcon][] = [['/', 'Trang chủ', House], ['/dang-ky', 'Đăng ký', CalendarPlus], ['/don', 'Đơn của tôi', ReceiptText], ['/buoi-ban', 'Buổi bán', Store], ['/them', 'Thêm', Menu]];
export function Tabs({ items, dots = {} }: { items: [string, string, LucideIcon][]; dots?: Record<string, boolean | number> }) {
  return (
    <nav aria-label="Mục chính" className="flex shrink-0 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
      {items.map(([to, text, Icon]) => <NavLink key={to} to={to} end={to === '/' || to === '/bql'} className={({ isActive }) => `relative flex min-h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[12.5px] leading-4 font-semibold tracking-tight ${isActive ? 'text-blue' : 'text-ink-2'}`}><Icon size={24} aria-hidden />{!!dots[to] && <span className="absolute top-1.5 left-1/2 ml-2 size-2.5 rounded-full bg-red"><span className="sr-only">có việc cần làm</span></span>}<span className="max-w-full truncate">{text}</span></NavLink>)}
    </nav>
  );
}
export function Rail({ items, dots = {}, title }: { items: [string, string, LucideIcon][]; dots?: Record<string, boolean | number>; title: string }) {
  return (
    <nav aria-label="Mục chính" className="hidden w-60 shrink-0 flex-col overflow-y-auto border-r border-line bg-card p-3 lg:flex print:hidden">
      <p className="px-3 pt-1 pb-3 leading-tight font-extrabold">Tuyến phố<br />Thanh niên<span className="block text-note font-normal text-ink-2">{title}</span></p>
      {items.map(([to, text, Icon]) => <NavLink key={to} to={to} end={to === '/' || to === '/bql'} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold ${isActive ? 'bg-wait text-wait-ink' : 'text-ink active:bg-sky'}`}><Icon size={20} aria-hidden /><span className="flex-1">{text}</span>{dots[to] ? <span className="num min-w-5 rounded-full bg-red px-1 text-center text-note leading-5 font-extrabold text-white">{dots[to] === true ? '!' : dots[to]}</span> : null}</NavLink>)}
    </nav>
  );
}
function UnitShell({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const home = qc.getQueryData<{ sessions: { ends_at: string; report: { submitted_at: string | null } | null }[] }>(['get_home', {}]);
  // Trang chủ hiện xong thì tải sẵn các màn còn lại, để lúc 13h00 thứ Sáu chỉ còn lệnh giữ xe
  useEffect(() => { const t = setTimeout(() => void import('../features/unit').catch(() => {}), 1500); return () => clearTimeout(t); }, []);
  const due = !!home?.sessions.some((b) => Date.parse(b.ends_at) <= now() && !b.report?.submitted_at);
  return <div className="flex h-full"><Rail items={TABS} dots={{ '/buoi-ban': due }} title={me?.unit?.name ?? ''} /><div className="flex min-w-0 flex-1 flex-col"><div className="min-h-0 flex-1">{children}</div><Tabs items={TABS} dots={{ '/buoi-ban': due }} /></div></div>;
}
const UnitHome = lazy(() => import('../features/trang-chu/UnitHome').then((m) => ({ default: m.Component })));
const StaffShell = lazy(() => import('../features/bql').then((m) => ({ default: m.StaffShell })));

function Paused() {
  const c = (() => { try { return JSON.parse(localStorage.getItem('tptn-lien-he') ?? 'null'); } catch { return null; } })();
  return <Screen title="Tuyến phố Thanh niên"><Empty title="Web đang tạm nghỉ" action={<Button look="plain" onClick={() => location.reload()}>Thử lại</Button>}>Bạn liên hệ BQL{c?.phone ? ` qua số ${c.phone}` : ''} để mở lại nhé.</Empty></Screen>;
}
function Front() {
  const me = useMe();
  if (me.isPending) return <div className="p-4"><Skeleton rows={4} /></div>;
  if (me.error instanceof AppError && me.error.code === 'PAUSED') return <Paused />;
  if (me.data?.kind === 'unit') return <UnitShell><Suspense fallback={<div className="p-4"><Skeleton rows={4} /></div>}><UnitHome /></Suspense></UnitShell>;
  if (me.data?.kind === 'staff') return <Navigate to="/bql" replace />;
  return <GuestHome />;
}
/** Chặn quyền theo loại tài khoản. Máy chủ vẫn kiểm lại ở từng hàm. */
function Need({ kind }: { kind: 'unit' | 'staff' }) {
  const me = useMe(), at = useLocation();
  if (me.isPending) return <div className="p-4"><Skeleton rows={4} /></div>;
  if (me.error instanceof AppError && me.error.code === 'PAUSED') return <Paused />;
  if (!me.data) return <Navigate to="/dang-nhap" replace state={{ from: at.pathname }} />;
  if (me.data.kind !== kind) return <Navigate to="/" replace />;
  if (me.data.mfa === 'needed') return <MfaGate onDone={() => {}} />;
  return kind === 'unit' ? <UnitShell><Outlet /></UnitShell> : <StaffShell><Outlet /></StaffShell>;
}
