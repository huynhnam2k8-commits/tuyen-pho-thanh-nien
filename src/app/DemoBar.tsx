import { Clock, FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { setServerNow } from '../data/clock';
import { backend, call } from '../data/repository';
import { hmDay } from '../domain/time';
import { Button, Chip, Sheet, useTick } from '../ui/kit';
import { qc, useMe } from './query';

const WHO: [string, string | null][] = [['Khách', null], ['Đơn vị Sông Hậu', 'songhau@don-vi.huynhnam2k8-commits.github.io'], ['Đơn vị Cồn Ấu', 'conau@don-vi.huynhnam2k8-commits.github.io'], ['BQL: Thu phí', 'thuphi@mau.vn'], ['BQL: Sơ đồ', 'sodo@mau.vn'], ['BQL: Trực', 'truc@mau.vn'], ['Trưởng BQL', 'truong@mau.vn'], ['Quản trị', 'quantri@mau.vn']];
const WHEN: [string, string][] = [['Thứ Sáu 25/12 13h20, đang đăng ký tuần 79', '2026-12-25T13:20:00+07:00'], ['Thứ Sáu 25/12 20h, BQL đang duyệt', '2026-12-25T20:00:00+07:00'], ['Thứ Bảy 26/12 8h15, vừa công bố', '2026-12-26T08:15:00+07:00'], ['Thứ Hai 28/12 6h40, nhận xe', '2026-12-28T06:40:00+07:00'], ['Thứ Hai 28/12 9h, đang bán', '2026-12-28T09:00:00+07:00'], ['Thứ Hai 28/12 11h05, dọn và báo cáo', '2026-12-28T11:05:00+07:00'], ['Thứ Hai 28/12 17h10, mở đăng ký bổ sung', '2026-12-28T17:10:00+07:00'], ['Thứ Sáu 1/1 12h59, sắp mở tuần 80', '2027-01-01T12:59:00+07:00']];
const PUBLISH = Date.parse('2026-12-26T07:00:00+07:00');   // từ đây đơn mẫu coi như BQL đã duyệt

/** Dải chỉ có ở bản xem thử: đổi vai và dời giờ để đi hết một tuần mà không phải chờ */
export default function DemoBar() {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), go = useNavigate(), { data: me } = useMe(), t = useTick(1000);
  const ctl = async () => { await backend(); return (await import('../data/mock/backend')).demo!; };
  const settle = async () => { setServerNow((await call('get_public_today')).server_now); await qc.resetQueries(); setBusy(false); };
  const be = async (email: string | null) => { setBusy(true); await (await ctl()).become(email); await settle(); setOpen(false); void go('/'); };
  const at = async (iso: string) => { setBusy(true); await (await ctl()).setClock(iso, Date.parse(iso) > PUBLISH); await settle(); };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-9 w-full items-center justify-center gap-2 bg-coral px-3 py-1 text-note font-semibold"><FlaskConical size={16} aria-hidden /><span className="truncate">Dữ liệu mẫu, không chuyển tiền thật. {hmDay(t)}, {me?.name ?? 'Khách'}</span><u className="shrink-0">Đổi vai, dời giờ</u></button>
      {open && <Sheet title="Bản xem thử" onClose={() => setOpen(false)}>
        <div className="space-y-4"><p className="text-sm text-ink-2">Bản này chạy đúng cơ sở dữ liệu và luật thật ngay trong trình duyệt, với đơn vị và tên người bịa. Tải lại trang là về ban đầu.</p>
          <div><p className="mb-2 font-semibold">Xem dưới vai</p><div className="flex flex-wrap gap-2">{WHO.map(([n, e]) => <Chip key={n} disabled={busy} on={me ? me.name === n.replace(/^BQL: |^Đơn vị /, '') || (e?.startsWith('songhau') && me.unit?.code === 'SONGHAU') || (e?.startsWith('conau') && me.unit?.code === 'CONAU') : !e} onClick={() => void be(e)}>{n}</Chip>)}</div></div>
          <div><p className="mb-2 flex items-center gap-2 font-semibold"><Clock size={18} aria-hidden />Dời giờ máy chủ tới</p><div className="flex flex-col gap-2">{WHEN.map(([n, iso]) => <Button key={n} small look="plain" className="justify-start" disabled={busy} onClick={() => void at(iso)}>{n}</Button>)}</div></div></div>
      </Sheet>}
    </>
  );
}
