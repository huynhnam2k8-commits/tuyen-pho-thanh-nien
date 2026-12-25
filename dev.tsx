import './src/ui/theme.css';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { Bell, CalendarPlus, House, Menu, ReceiptText, Store } from 'lucide-react';
import { CartSymbol } from './src/ui/Cart';
import { StreetMap } from './src/ui/StreetMap';
import { Badge, Button, Card, Chip, Countdown, IconButton, Screen, Toasts } from './src/ui/kit';
const stalls = [
  { cart: 1, side: 'A', pos: 1, state: 'confirmed', title: 'Chi hội SV Cồn Ấu', note: 'Đã xác nhận' },
  { cart: 2, side: 'A', pos: 2, state: 'free', title: 'Xe trống', note: '25.000đ', selected: true },
  { cart: 3, side: 'A', pos: 3, state: 'held', title: 'Đang giữ tạm', note: <Countdown prefix="còn " to={new Date(Date.now() + 750000).toISOString()} /> },
  { cart: 4, side: 'B', pos: 1, state: 'taken', title: 'CLB Guitar Phù Sa', note: 'Chờ duyệt', mine: true },
  { cart: 5, side: 'B', pos: 2, state: 'free', title: 'Xe trống', note: '25.000đ' },
  { cart: 6, side: 'B', pos: 3, state: 'broken', title: 'Đang sửa', note: 'tới T4 30/12' },
] as any;
const Tab = ({ i: I, t, on }: any) => <a className={`flex flex-1 flex-col items-center gap-0.5 py-1.5 text-note font-semibold ${on ? 'text-blue' : 'text-ink-2'}`}><I size={24} />{t}</a>;
function Page() {
  return (
    <div className="flex h-dvh flex-col"><CartSymbol /><div className="min-h-0 flex-1">
      <Screen title="Đăng ký tuần 79" sub="Đang nhận đăng ký, đóng lúc 17h00" right={<IconButton icon={Bell} label="Thông báo" />}
        footer={<div className="flex items-center gap-3"><button className="min-w-0 flex-1 text-left"><b className="block truncate text-sm">Xe số 2, sáng Thứ Hai 28/12</b><span className="num text-lg font-extrabold">25.000đ</span></button><Button>Giữ xe</Button></div>}>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4">{['T2 28/12', 'T3 29/12', 'T4 30/12', 'T5 31/12', 'T6 01/01'].map((d, i) => <Chip key={d} on={i === 0}>{d}<span className="block text-note font-normal">còn {8 - i} xe</span></Chip>)}</div>
        <div className="grid grid-cols-2 gap-2"><Chip tone="morning">Buổi sáng<span className="block text-note font-normal">7h00 đến 11h00, còn 2/6 xe</span></Chip><Chip tone="afternoon">Buổi chiều<span className="block text-note font-normal">13h00 đến 17h00, còn 6/6</span></Chip></div>
        <StreetMap stalls={stalls} onPick={() => {}} />
      </Screen></div>
      <nav className="flex shrink-0 border-t border-line bg-card lg:hidden"><Tab i={House} t="Trang chủ" /><Tab i={CalendarPlus} t="Đăng ký" on /><Tab i={ReceiptText} t="Đơn của tôi" /><Tab i={Store} t="Buổi bán" /><Tab i={Menu} t="Thêm" /></nav>
      <Toasts />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <Page /> }])} />);
void Badge; void Card;
