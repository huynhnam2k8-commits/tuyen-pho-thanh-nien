import { Check, QrCode, RefreshCw, UserPlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { refresh, showError, useAct, useOnline, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { AppError } from '../../data/errors';
import { call, DEMO } from '../../data/repository';
import type { MyBookingFull } from '../../data/types';
import { hm } from '../../domain/time';
import site from '../../../site.json';
import { Badge, Button, copyText, Input, LinkButton, Note, Sheet, toast } from '../../ui/kit';
import { Qr } from '../dang-ky/qr';

interface Waiting { p_booking: string; p_name: string; p_code: string; p_class: string; p_idem: string }
const box = { get: (): Waiting[] => { try { return JSON.parse(localStorage.getItem('tptn-phieu') ?? '[]'); } catch { return []; } }, set: (x: Waiting[]) => { try { if (x.length) localStorage.setItem('tptn-phieu', JSON.stringify(x)); else localStorage.removeItem('tptn-phieu'); } catch { /* chỉ mất phần chờ gửi */ } } };

export function Buyers({ b }: { b: MyBookingFull }) {
  const act = useAct(), online = useOnline();
  const live = now() >= Date.parse(b.starts_at) && now() < Date.parse(b.ends_at) && !b.suspended_at, until = now() < Date.parse(b.report_until);
  const [qr, setQr] = useState(false), [hand, setHand] = useState(false), [queue, setQueue] = useState(box.get);
  const school = b.places.school_form_url;
  // Phiếu người mua không dùng kết nối tức thời: hỏi lại mỗi 3 giây khi đang mở chặng này
  const q = useRpc('list_session_buyers', { p_booking: b.id }, { enabled: !school, refetchInterval: live ? 3000 : 30_000, staleTime: 0 });
  // Phiếu gõ lúc mất mạng: có mạng thì tự gửi, gửi xong xóa khỏi máy
  const sending = useRef(false);
  useEffect(() => {
    if (!online || !queue.length || sending.current) return;
    sending.current = true;
    void (async () => { const left: Waiting[] = []; for (const x of queue) try { await call('add_buyer_manual', { ...x }); } catch (e) { if (e instanceof AppError && e.code === 'NETWORK') left.push(x); else showError(e); } box.set(left); setQueue(left); sending.current = false; void refresh('list_session_buyers'); })();
  }, [online, queue]);

  if (school) return <><p>Buổi này ghi người mua bằng biểu mẫu của Nhà trường. Đưa mã cho người mua quét sau mỗi lần bán.</p><Qr text={school} label="Mã biểu mẫu của Nhà trường" className="mx-auto w-full max-w-72" /><Button wide look="plain" onClick={() => void copyText(school, 'Đã chép liên kết')}>Chép liên kết</Button></>;
  const rows = q.data?.rows ?? [], pending = rows.filter((r) => r.status === 'pending'), done = rows.filter((r) => r.status !== 'pending');
  const decide = (id: string, sold: boolean) => call('confirm_buyer', { p_record: id, p_sold: sold }).then(() => refresh('list_session_buyers')).catch(showError);
  return (
    <>
      <div className="flex items-baseline justify-between"><p>Đã ghi <b className="num text-title font-extrabold">{q.data?.confirmed ?? b.buyers}</b> người mua</p>{pending.length > 0 && <Badge tone="warn">{pending.length} phiếu chờ bạn xác nhận</Badge>}</div>
      {!live && <Note tone="mute">{now() < Date.parse(b.starts_at) ? `Ghi người mua mở lúc ${hm(b.starts_at)}.` : b.suspended_at ? 'Gian hàng đang tạm dừng nên không ghi người mua.' : until ? `Đã hết giờ bán. Phiếu còn chờ xác nhận được tới ${hm(b.report_until)}.` : 'Đã quá hạn báo cáo nên tên người mua được ẩn, chỉ còn con số.'}</Note>}
      {(live || (until && !b.suspended_at && now() >= Date.parse(b.starts_at))) && <div className="flex gap-2"><Button className="flex-[2]" icon={QrCode} disabled={!live} onClick={() => setQr(true)}>Ghi người mua</Button><Button className="flex-1 px-2" look="plain" icon={UserPlus} onClick={() => setHand(true)}>Gõ giúp</Button></div>}
      {queue.length > 0 && <Note>{queue.length} phiếu gõ lúc mất mạng đang nằm trong máy, có mạng sẽ tự gửi.</Note>}
      <ul className="space-y-2" aria-live="polite">{pending.map((r) => <li key={r.id} className="flex items-center gap-2 rounded-btn bg-morning p-2 pl-3"><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{r.name}</b><span className="num text-sm">{r.code}, {r.class}</span></span><Button small look="plain" onClick={() => void decide(r.id, false)} aria-label={`Bỏ qua ${r.name}`}><X size={18} aria-hidden /></Button><Button small icon={Check} onClick={() => void decide(r.id, true)}>Đã bán</Button></li>)}</ul>
      {done.length > 0 && <details><summary className="min-h-11 py-2 text-sm font-semibold">Phiếu đã xử lý ({done.length})</summary><ul className="divide-y divide-line text-sm">{done.slice(0, 50).map((r) => <li key={r.id} className="flex justify-between gap-2 py-1.5"><span className={r.status === 'confirmed' ? '' : 'text-ink-2 line-through'}>{r.name}, <span className="num">{r.code}</span></span><span className="text-ink-2">{r.status === 'confirmed' ? hm(r.at) : r.status === 'void' ? 'không tính' : 'bỏ qua'}{r.source === 'manual' && ', gõ tay'}</span></li>)}</ul></details>}
      {qr && <QrSheet b={b} n={pending.length} rows={pending} decide={decide} onClose={() => setQr(false)} />}
      {hand && <HandSheet b={b} busy={act.busy} onClose={() => setHand(false)} onSend={(x) => {
        const add = () => { const next = [...box.get(), x]; box.set(next); setQueue(next); toast('Đang mất mạng, phiếu nằm tạm trong máy'); };
        if (!online) return void add();
        void call('add_buyer_manual', { ...x }).then(() => { toast('Đã ghi'); void refresh('list_session_buyers'); }).catch((e) => (e instanceof AppError && e.code === 'NETWORK' ? add() : showError(e)));
      }} />}
    </>
  );
}
function QrSheet({ b, rows, decide, onClose }: { b: MyBookingFull; n: number; rows: { id: string; name: string; code: string; class: string }[]; decide: (id: string, sold: boolean) => void; onClose: () => void }) {
  const link = useRpc('get_buyer_link', { p_booking: b.id }, { staleTime: 300_000 }), act = useAct();
  // Giữ màn hình sáng trong lúc đưa mã cho khách
  useEffect(() => { let lock: WakeLockSentinel | undefined; void navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {}); return () => { void lock?.release(); }; }, []);
  const url = link.data ? `${DEMO ? site.origin + site.base : new URL(import.meta.env.BASE_URL, location.origin).href}m/#${link.data.token}` : '';
  return (
    <Sheet title="Khách quét mã này" onClose={onClose}>
      <div className="space-y-3 text-center">
        {url ? <Qr text={url} label="Mã ghi người mua của buổi này" className="mx-auto w-full max-w-80" /> : <div className="skeleton mx-auto aspect-square w-full max-w-80" />}
        <p className="font-semibold">Mở camera, quét mã, điền họ tên, MSSV, lớp</p><p className="text-sm text-ink-2">Mua mà không điền thì không được tính. Không điền vẫn mua bình thường.</p>
        {rows.slice(0, 3).map((r) => <div key={r.id} className="flex items-center gap-2 rounded-btn bg-morning p-2 pl-3 text-left"><span className="min-w-0 flex-1"><b className="block truncate font-semibold">{r.name}</b><span className="num text-sm">{r.code}, {r.class}</span></span><Button small look="plain" onClick={() => decide(r.id, false)} aria-label={`Bỏ qua ${r.name}`}><X size={18} aria-hidden /></Button><Button small icon={Check} onClick={() => decide(r.id, true)}>Đã bán</Button></div>)}
        <Button look="plain" small wide icon={RefreshCw} busy={act.busy && 'Đang đổi…'} onClick={() => act.run(() => call('rotate_buyer_link', { p_booking: b.id }), 'Đã đổi, mã cũ không dùng được nữa')}>Mã bị chụp gửi đi? Đổi mã</Button>
        {DEMO && link.data && <LinkButton small wide to={`/m#${link.data.token}`}>Bản xem thử: mở trang của người mua</LinkButton>}
      </div>
    </Sheet>
  );
}
function HandSheet({ b, busy, onSend, onClose }: { b: MyBookingFull; busy: boolean; onSend: (x: Waiting) => void; onClose: () => void }) {
  const [name, setName] = useState(''), [code, setCode] = useState(''), [cls, setCls] = useState(''), [tried, setTried] = useState(false);
  const okCode = new RegExp(b.places.student_code_pattern).test(code.replace(/\s/g, ''));
  const send = () => { setTried(true); if (name.trim().length < 2 || !okCode || !cls.trim()) return; onSend({ p_booking: b.id, p_name: name, p_code: code, p_class: cls, p_idem: crypto.randomUUID() }); setName(''); setCode(''); setTried(false); };
  return (
    <Sheet title="Gõ giúp người mua" onClose={onClose} footer={<Button wide busy={busy && 'Đang ghi…'} onClick={send}>Ghi phiếu</Button>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Input label="Họ tên" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" error={tried && name.trim().length < 2 && 'Ghi họ tên'} />
        <Input label="MSSV" value={code} inputMode="numeric" maxLength={14} className="num" onChange={(e) => setCode(e.target.value)} autoComplete="off" error={tried && !okCode && 'MSSV chưa đúng'} />
        <Input label="Lớp hoặc khóa" value={cls} maxLength={30} onChange={(e) => setCls(e.target.value)} autoComplete="off" error={tried && !cls.trim() && 'Ghi lớp hoặc khóa'} />
        <p className="text-sm text-ink-2">Phiếu ghi rõ là gõ tay. Hỏi người mua trước khi ghi, họ không bắt buộc phải cho.</p><button type="submit" hidden />
      </form>
    </Sheet>
  );
}
