import { Check, ChevronDown, Printer, TriangleAlert, Wrench } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { Load, refresh, useAct, useMe, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { usePhotoSlot, useUploading } from '../../data/photo';
import { call } from '../../data/repository';
import type { MyBookingFull } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayLong, hm, partName } from '../../domain/time';
import { Area, Badge, Button, Card, Choice, Countdown, H2, Input, Note, Screen, Sheet, Tick, useTick } from '../../ui/kit';
import { StreetMap, placeName } from '../../ui/StreetMap';
import { ItemList } from '../../ui/ItemList';
import { PhotoField, PhotoView } from '../chung/chung';
import { Buyers } from './Buyers';
import { PriceBoard } from './PriceBoard';

type Stage = 1 | 2 | 3 | 4;
const stageOf = (b: MyBookingFull, t: number): Stage => (t >= Date.parse(b.ends_at) || b.suspended_at ? 4 : t >= Date.parse(b.starts_at) ? 3 : b.handover?.received_at ? 2 : 1);

export function Component() {
  const { id = '' } = useParams();
  const q = useRpc('get_my_booking', { p_booking: id }, { refetchInterval: 20_000 });
  const b = q.data;
  return (
    <Screen title={b ? `Xe số ${b.cart}, ${partName(b.part).toLowerCase()}` : 'Buổi bán'} sub={b ? `${dayLong(b.date)}, ${placeName(b.pos)}` : undefined} back="/buoi-ban">
      <Load q={q} rows={4}>{(x) => <Body b={x} />}</Load>
    </Screen>
  );
}
function Body({ b }: { b: MyBookingFull }) {
  const t = useTick(5000), stage = stageOf(b, t);
  const [broken, setBroken] = useState(false), [open, setOpen] = useState<Stage | null>(null);
  useEffect(() => { setOpen(null); }, [stage]);
  const at = open ?? stage, early = t < Date.parse(b.receive_from);
  const next = stage === 1 || stage === 2 ? (early ? { to: b.receive_from, text: 'Kho giao xe sau' } : { to: b.starts_at, text: 'Tới giờ bán sau' }) : stage === 3 ? { to: b.ends_at, text: 'Hết giờ bán sau' } : t < Date.parse(b.report_until) ? { to: b.report_until, text: 'Nhận báo cáo thêm' } : null;
  const box = (n: Stage, title: string, done: boolean, when: string, body: ReactNode) => (
    <section className={`rounded-card border bg-card ${n === at ? 'border-blue border-2' : 'border-line'}`}>
      <button type="button" aria-expanded={n === at} onClick={() => setOpen(n === at ? null : n)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"><span className={`num grid size-8 shrink-0 place-items-center rounded-full font-extrabold ${done ? 'bg-ok text-ok-ink' : n === stage ? 'bg-blue text-white' : 'bg-mute text-mute-ink'}`}>{done ? <Check size={18} strokeWidth={3} aria-label="xong" /> : n}</span><span className="flex-1"><b className="font-semibold">{title}</b><span className="num block text-note text-ink-2">{when}</span></span><ChevronDown size={20} aria-hidden className={`transition-transform ${n === at ? 'rotate-180' : ''}`} /></button>
      {n === at && <div className="space-y-4 px-4 pb-4">{body}</div>}
    </section>
  );
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex items-center gap-3 rounded-card bg-sun p-3.5"><div className="flex-1">{next ? <><p className="text-sm">{next.text}</p><p className="text-title leading-tight font-extrabold"><Countdown to={next.to} onEnd={() => void refresh('get_my_booking')} /></p></> : <p className="font-semibold">Buổi bán đã xong</p>}</div><Button small look="plain" icon={Wrench} onClick={() => setBroken(true)}>Báo hỏng xe</Button></div>
      {b.suspended_at && <Note tone="bad"><b>Gian hàng đang tạm dừng: {b.suspended_reason}.</b> Ngưng bán, dọn chỗ, trả xe và nộp báo cáo. Đọc chi tiết ở Hồ sơ chấp hành.</Note>}
      {b.locked && <Note tone="bad">Buổi này bị khóa: {b.locked}.</Note>}
      {b.damages.map((d) => <Damage key={d.id} d={d} />)}
      {box(1, 'Nhận xe', !!b.handover?.received_at, `Từ ${hm(b.receive_from)}`, <Receive b={b} early={early} />)}
      {box(2, 'Bày hàng', !!b.handover?.ready_at, `Trước ${hm(b.starts_at)}`, <Setup b={b} />)}
      {box(3, 'Bán hàng', t >= Date.parse(b.ends_at), `${hm(b.starts_at)} đến ${hm(b.ends_at)}, đã ghi ${b.buyers} người mua`, <Buyers b={b} />)}
      {box(4, 'Dọn và trả xe', !!b.report?.submitted_at && b.report.review !== 'bad', `Báo cáo trước ${hm(b.report_until)}`, <Finish b={b} />)}
      {broken && <BrokenSheet b={b} onClose={() => setBroken(false)} />}
    </div>
  );
}

function Receive({ b, early }: { b: MyBookingFull; early: boolean }) {
  const act = useAct(), { data: me } = useMe();
  const [cond, setCond] = useState<'ok' | 'damaged' | null>(b.handover?.condition ?? null), [note, setNote] = useState(b.handover?.note ?? ''), [photo, setPhoto] = useState<string>(), [seen, setSeen] = useState<number | null>(null), [scan, setScan] = useState(false), up = useUploading();
  const slot = usePhotoSlot({ key: 'nhan-' + b.id, bucket: 'hinh', folder: `${me!.unit!.id}/${b.id}`, onReady: (p) => setPhoto(p.path) });
  const wrong = seen !== null && seen !== b.cart;
  return (
    <>
      <p className="text-lg">{b.places.depot ? `Đến kho (${b.places.depot}) lấy` : 'Đến kho lấy'} <b className="text-title font-extrabold">xe số {b.cart}</b></p>
      <StreetMap compact flipped={me?.flipped} stalls={(me?.carts ?? []).map((c) => ({ cart: c.id, side: c.side, pos: c.pos, state: c.id === b.cart ? 'confirmed' : 'free', title: c.id === b.cart ? 'Đặt ở đây' : '', mine: c.id === b.cart }))} />
      <p className="text-sm text-ink-2">Đẩy nhẹ tay. Không tự đổi xe, không đổi chỗ, không lấn lối đi chung.</p>
      {b.handover?.received_at ? <Note tone="ok">Đã nhận xe lúc {hm(b.handover.received_at)}{b.handover.condition === 'damaged' && ', có ghi chỗ hư'}.</Note> : early ? <Note tone="mute">Kho giao xe từ {hm(b.receive_from)}.</Note> : <>
        <div><p className="mb-1.5 text-sm font-semibold">Số dán trên xe bạn đang lấy</p><div className="flex gap-1.5">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" aria-pressed={seen === n} onClick={() => setSeen(n)} className={`num min-h-12 flex-1 rounded-xl border-[1.5px] text-lg font-extrabold ${seen === n ? (n === b.cart ? 'border-blue bg-blue text-white' : 'border-red bg-red text-white') : 'border-line'}`}>{n}</button>)}</div>
          {'BarcodeDetector' in window && <Button small look="text" onClick={() => setScan(true)}>Quét mã QR dán trên xe</Button>}</div>
        {wrong && <Note tone="bad"><b>Đây là xe số {seen}, của bạn là xe số {b.cart}.</b> Trả lại chỗ cũ và lấy đúng xe nhé.</Note>}
        <Choice label="Xe có hư chỗ nào không?" value={cond} options={[['ok', 'Bình thường'], ['damaged', 'Có hư']]} onChange={setCond} />
        {cond === 'damaged' && <><PhotoField slot={slot} camera label="Chụp chỗ hư" /><Input label="Hư chỗ nào" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} hint="Ghi trước khi dùng thì sau này không phải đền phần hư có sẵn" /></>}
        <Button wide disabled={seen !== b.cart || !cond || (cond === 'damaged' && !photo)} busy={up || (act.busy && 'Đang lưu…')} onClick={() => act.run(() => call('receive_cart', { p_booking: b.id, p_cart_seen: seen, p_condition: cond, p_photo: photo, p_note: note }), 'Đã ghi nhận xe')}>Đã nhận xe số {b.cart}</Button>
      </>}
      {scan && <ScanSheet onClose={() => setScan(false)} onCart={(n) => { setSeen(n); setScan(false); }} />}
    </>
  );
}
/** Quét mã dán trên xe bằng bộ đọc mã có sẵn của trình duyệt. Máy không có thì chọn số bằng tay. */
function ScanSheet({ onClose, onCart }: { onClose: () => void; onCart: (n: number) => void }) {
  const [err, setErr] = useState('');
  useEffect(() => {
    let stream: MediaStream | undefined, timer = 0, dead = false;
    const video = document.getElementById('quet-xe') as HTMLVideoElement;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(async (s) => {
      if (dead) return s.getTracks().forEach((x) => x.stop());
      stream = s; video.srcObject = s; await video.play();
      const d = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
      timer = window.setInterval(() => void d.detect(video).then((r: { rawValue: string }[]) => { const n = Number(r[0]?.rawValue.match(/\/xe\/([1-6])\/?$/)?.[1]); if (n) onCart(n); }).catch(() => {}), 250);
    }).catch(() => setErr('Máy chưa cho dùng camera. Bạn chọn số trên xe bằng tay nhé.'));
    return () => { dead = true; clearInterval(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  return <Sheet title="Quét mã trên xe" onClose={onClose}>{err ? <Note>{err}</Note> : <video id="quet-xe" muted playsInline className="aspect-square w-full rounded-card bg-mute object-cover" />}</Sheet>;
}

function Setup({ b }: { b: MyBookingFull }) {
  const act = useAct();
  const food = b.items.some((i) => i.is_food), fire = b.equipment.some((e) => e.kind !== 'speaker');
  const list = [...b.places.checklist, ...(food ? b.places.checklist_food : []), ...(fire ? b.places.checklist_fire : [])];
  const [done, setDone] = useState<string[]>(b.handover?.checklist ?? []), [board, setBoard] = useState(false);
  const flip = (x: string) => { const next = done.includes(x) ? done.filter((y) => y !== x) : [...done, x]; setDone(next); void call('save_checklist', { p_booking: b.id, p_done: next }).catch(() => {}); };
  return (
    <>
      <div>{list.map((x) => <Tick key={x} checked={done.includes(x)} onChange={() => flip(x)}>{x}{x.startsWith('Dây điện') && b.places.power ? ` (${b.places.power})` : ''}</Tick>)}</div>
      {b.equipment.map((e, i) => e.kind !== 'speaker' && <Note key={i} tone={e.decision === 'allowed' ? 'ok' : 'bad'}>{e.label}: {e.decision === 'allowed' ? `được dùng${e.power_point ? `, lấy điện ở ${e.power_point}` : ''}` : 'không được dùng'}</Note>)}
      <div><H2>Bán đúng món, đúng giá này</H2><ItemList items={b.items.map(({ name, price, unit_label }) => ({ name, price, unit_label }))} /></div>
      <Button wide look="plain" icon={Printer} onClick={() => setBoard(true)}>Bảng giá để in hoặc mở toàn màn hình</Button>
      <p className="text-sm text-ink-2">Chuẩn bị sẵn mã QR của quỹ đơn vị để người mua chuyển khoản. Mã này khác mã đóng lệ phí cho BQL. Web không hỏi và không lưu.</p>
      {b.handover?.ready_at ? <Note tone="ok">Đã sẵn sàng lúc {hm(b.handover.ready_at)}.</Note> : <Button wide busy={act.busy && 'Đang lưu…'} onClick={() => act.run(() => call('save_checklist', { p_booking: b.id, p_done: done, p_ready: true }), 'Chúc đơn vị bán đắt hàng')}>Sẵn sàng bán</Button>}
      {board && <PriceBoard b={b} onClose={() => setBoard(false)} />}
    </>
  );
}

function Finish({ b }: { b: MyBookingFull }) {
  const act = useAct(), { data: me } = useMe(), folder = `${me!.unit!.id}/${b.id}`;
  const redo = b.report?.review === 'bad', sent = !!b.report?.submitted_at && !redo;
  const [clean, setClean] = useState<string>(), [cart, setCart] = useState<string>(), [cond, setCond] = useState<'ok' | 'damaged' | null>(null), [util, setUtil] = useState<'ok' | 'issue' | 'unused' | null>(null), [ok, setOk] = useState(false), [note, setNote] = useState(''), [tried, setTried] = useState(false), [broken, setBroken] = useState(false), up = useUploading();
  const s1 = usePhotoSlot({ key: 'sach-' + b.id, bucket: 'hinh', folder, onReady: (p) => setClean(p.path) }), s2 = usePhotoSlot({ key: 'tra-' + b.id, bucket: 'hinh', folder, onReady: (p) => setCart(p.path) });
  if (sent) return <><Note tone={b.report!.is_late ? 'warn' : 'ok'}>Đã nộp báo cáo lúc {hm(b.report!.submitted_at!)}{b.report!.is_late && ', nộp trễ'}. {b.report!.review === 'ok' ? 'BQL đã xem: đạt.' : 'Chờ BQL xem.'}</Note><div className="flex gap-3"><PhotoView path={b.report!.clean_photo_path} alt="Mặt bằng đã dọn" className="size-28" /><PhotoView path={b.report!.cart_photo_path} alt="Xe đã trả" className="size-28" /></div></>;
  const early = now() < Date.parse(b.ends_at) && !b.suspended_at;
  const send = () => { setTried(true); if (!clean || !cart || !cond || !util || !ok || (util === 'issue' && !note.trim())) return; void act.run(() => call('submit_report', { p_booking: b.id, p_clean_photo: clean, p_cart_photo: cart, p_condition: cond, p_utilities: util, p_confirmed: ok, p_note: note }), () => cond === 'damaged' && setBroken(true)); };
  return (
    <>
      {redo && <Note tone="bad"><b>Báo cáo chưa đạt:</b> {b.report!.review_note}. Quay lại làm rồi chụp gửi lại.</Note>}
      {early ? <Note tone="mute">Phần này dùng khi ngưng bán. Bán hết sớm thì nộp báo cáo sớm cũng được.</Note> : !redo && <p className="font-semibold">Hết giờ bán. Làm theo thứ tự:</p>}
      <ol className="list-decimal space-y-1 pl-5"><li>Ngưng bán</li><li>Gom đồ, bảng giá, bao bì, rác về {b.places.trash ?? 'nơi tập kết'}</li><li>Rửa sạch chỗ đứng, không để rác, nước thải, dầu mỡ</li><li>Đẩy xe về kho{b.places.depot ? ` (${b.places.depot})` : ''}, để đúng chỗ</li></ol>
      <div className="grid grid-cols-2 gap-3"><PhotoField slot={s1} camera label="Mặt bằng đã dọn sạch" /><div><PhotoField slot={s2} camera label="Xe đã trả đúng chỗ" />{b.places.return_photo_path && <div className="mt-2 flex items-center gap-2 text-note"><PhotoView path={b.places.return_photo_path} alt="Ảnh mẫu của BQL" className="size-14" />Ảnh mẫu của BQL</div>}</div></div>
      {tried && (!clean || !cart) && <p role="alert" className="text-note font-semibold text-bad-ink">Cần đủ hai ảnh</p>}
      <Choice label="Xe khi trả" value={cond} options={[['ok', 'Bình thường'], ['damaged', 'Có hư']]} onChange={setCond} error={tried && !cond && 'Chọn một mục'} />
      <Choice label="Điện, nước đã tắt và nguyên vẹn chưa?" value={util} options={[['ok', 'Ổn'], ['unused', 'Không dùng'], ['issue', 'Có sự cố']]} onChange={setUtil} error={tried && !util && 'Chọn một mục'} />
      <Input label={util === 'issue' ? 'Sự cố gì' : 'Ghi chú (nếu cần)'} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} error={tried && util === 'issue' && !note.trim() && 'Ghi rõ sự cố'} />
      <Tick checked={ok} onChange={(e) => setOk(e.target.checked)}><b className="font-semibold">Đã dọn sạch và trả xe về kho</b></Tick>
      {tried && !ok && <p role="alert" className="text-note font-semibold text-bad-ink">Đơn vị tự tick ô này sau khi đã làm xong</p>}
      <Button wide busy={up || (act.busy && 'Đang gửi…')} onClick={send}>Gửi báo cáo</Button>
      {broken && <BrokenSheet b={b} onClose={() => setBroken(false)} />}
    </>
  );
}

const PARTS = ['Bánh xe', 'Mái, bảng hiệu', 'Mặt bàn', 'Thùng xe', 'Khung, tay đẩy', 'Đèn, điện trên xe', 'Khác'];
function BrokenSheet({ b, onClose }: { b: MyBookingFull; onClose: () => void }) {
  const act = useAct(), { data: me } = useMe();
  const [what, setWhat] = useState<'xe' | 'truong'>('xe'), [part, setPart] = useState(''), [text, setText] = useState(''), [photo, setPhoto] = useState<string>(), [id] = useState(() => crypto.randomUUID()), up = useUploading();
  const slot = usePhotoSlot({ key: 'hong-' + b.id, bucket: 'hinh', folder: `${me!.unit!.id}/${b.id}`, onReady: (p) => setPhoto(p.path) });
  return (
    <Sheet title="Báo hỏng" onClose={onClose} footer={<Button wide disabled={!part || text.trim().length < 3} busy={up || (act.busy && 'Đang gửi…')} onClick={() => act.run(() => call('report_damage', { p_id: id, p_booking: b.id, p_cart: what === 'xe' ? b.cart : null, p_part: part, p_description: text, p_photos: photo ? [photo] : [] }), () => { slot.clear(); onClose(); })}>Báo BQL ngay</Button>}>
      <div className="space-y-4">
        <Choice label="Hỏng gì?" value={what} options={[['xe', `Xe số ${b.cart}`], ['truong', 'Cơ sở vật chất']]} onChange={(v) => { setWhat(v); setPart(''); }} />
        {what === 'xe' ? <Choice label="Bộ phận" value={part || null} options={PARTS.map((p) => [p, p])} onChange={setPart} /> : <Input label="Hỏng cái gì" value={part} maxLength={80} placeholder="Ổ điện, đèn, mặt đường, cây xanh…" onChange={(e) => setPart(e.target.value)} />}
        <PhotoField slot={slot} camera label="Chụp chỗ hỏng" /><Area label="Chuyện gì xảy ra" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
        <p className="text-sm text-ink-2">BQL xem xét rồi mới kết luận. Chi phí tính theo thực tế và trao đổi bên ngoài web.</p></div>
    </Sheet>
  );
}
function Damage({ d }: { d: MyBookingFull['damages'][0] }) {
  const act = useAct();
  const [text, setText] = useState('');
  return <Card className="space-y-2 p-3"><p className="flex items-center gap-2 font-semibold"><TriangleAlert size={18} aria-hidden className="text-red" /><span className="flex-1">Đã báo hỏng: {d.part}</span><Badge tone={d.status === 'done' ? 'ok' : 'warn'}>{d.status === 'new' ? 'BQL đang xem' : d.status === 'repairing' ? 'Đang sửa' : 'Đã sửa xong'}</Badge></p>{d.actual_cost !== null && <p className="text-sm">Chi phí sửa thực tế: <b>{vnd(d.actual_cost)}</b></p>}{d.resolution && <p className="text-sm">{d.resolution}</p>}
    {d.unit_reply ? <p className="text-sm text-ink-2">Đơn vị đã giải thích: {d.unit_reply}</p> : <div className="flex items-end gap-2"><div className="flex-1"><Input label="Giải thích của đơn vị" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></div><Button small disabled={text.trim().length < 3} busy={act.busy && '…'} onClick={() => act.run(() => call('reply_damage', { p_id: d.id, p_reply: text }))}>Gửi</Button></div>}</Card>;
}
