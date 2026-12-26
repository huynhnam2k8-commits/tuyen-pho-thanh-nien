import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Load, useAct, useMe, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { canReach } from '../../data/lien-he';
import { usePhotoSlot, useUploading } from '../../data/photo';
import { call } from '../../data/repository';
import type { DocKind, FieldTask, StaffToday } from '../../data/types';
import { holidayOf } from '../../domain/holiday';
import { addDays, dm, dow, fromLocalInput, hm, hmDay, isoDay, partWord, toLocalInput } from '../../domain/time';
import { PHASE_NAME, weekPhase } from '../../domain/week';
import { Area, Badge, Button, Card, Countdown, Empty, H2, Input, LinkButton, Note, Screen, Select, Sheet } from '../../ui/kit';
import { PhotoField, PhotoView, SHIFT_NAME } from '../chung/chung';
import { HomeHead } from '../trang-chu/UnitHome';
import { useCan } from './Shell';
import { MessageSheet } from './Messages';

export function Component() {
  const { data: me } = useMe(), q = useRpc('get_staff_today', undefined, { refetchInterval: 30_000 });
  return <Screen title="Hôm nay" head={<div className="lg:hidden"><HomeHead me={me!} /></div>} wide><div className="lop space-y-5 pt-1"><h1 className="hidden text-title font-extrabold lg:block">Hôm nay</h1><Load q={q} rows={4}>{(d) => <Body d={d} />}</Load></div></Screen>;
}
function Body({ d }: { d: StaffToday }) {
  const act = useAct(), can = useCan(), t = now();
  const [task, setTask] = useState<FieldTask | 'new' | null>(null), [msg, setMsg] = useState(false);
  const jobs: [number | null, string, string, 'red' | undefined][] = [
    [d.changes && can('head') ? d.changes : null, 'thay đổi chờ bạn xác nhận', '/bql/so-do', 'red'], [d.violations, 'vi phạm chờ kết luận', '/bql/truc?tab=vi-pham', 'red'], [d.to_review, 'đơn chờ duyệt', '/bql/minh-chung', undefined], [d.requests, 'yêu cầu chưa trả lời', '/bql/yeu-cau', undefined], [d.missing_reports, 'gian hàng chưa có báo cáo', '/bql/bao-cao', undefined],
    [d.damages, 'chỗ hỏng vừa báo', '/bql/xe', 'red'], [d.refunds, 'khoản chờ hoàn', '/bql/hoan-phi', undefined], [d.equipment, 'thiết bị bếp, điện chờ trả lời', '/bql/so-do?tab=thiet-bi', undefined], [d.waiting, 'đơn vị trong hàng chờ', '/bql/so-do?tab=hang-cho', undefined], [d.units_pending, 'đơn vị xin mở tài khoản', '/bql/don-vi', undefined],
  ];
  const todo = jobs.filter((j) => j[0]);
  const s = d.session, active = d.weeks.filter((w) => !['done', 'skipped'].includes(weekPhase(w, t))).slice(0, 3);
  return (
    <div className="lop space-y-5 lg:grid lg:grid-cols-[1.4fr_1fr] lg:items-start lg:gap-6 lg:space-y-0">
      <div className="lop space-y-5">
        {can('admin') && <Setup noAccount={!!d.no_account} />}
        {d.purge && <Note>Thông tin người mua của {d.purge.name} sẽ xóa lúc {hmDay(d.purge.at)}. Cần thì xuất danh sách trước.</Note>}
        {d.offers.map((o) => <Note key={o.id} tone="wait">{o.from} nhờ bạn trực thay: {SHIFT_NAME[o.position]}, {hmDay(o.starts_at)}. <Button small className="mt-2" busy={act.busy && '…'} onClick={() => act.run(() => call('accept_shift', { p_shift: o.id }), 'Đã nhận ca')}>Nhận ca này</Button></Note>)}
        {can('map') && <Holidays d={d} />}
        {todo.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{todo.map(([n, text, to, tone]) => <li key={to}><Link to={to} className={`flex h-full min-h-28 flex-col justify-between rounded-card border p-3.5 ${tone ? 'border-red bg-bad' : 'border-line bg-card'}`}><b className="num text-hero leading-none font-extrabold">{n}</b><span className="text-sm font-semibold">{text}</span></Link></li>)}</ul> : <Card><Empty title="Xong hết rồi">Không còn việc nào đang chờ bạn.</Empty></Card>}
        {s && <Link to="/bql/truc" className={`flex items-center gap-3 rounded-card p-4 ${s.part === 'S' ? 'bg-morning' : 'bg-afternoon'}`}><span className="flex-1"><b className="block font-semibold">Buổi {partWord(s.part)} nay: {s.locked ? `khóa, ${s.locked}` : `${s.used}/6 xe`}</b><span className="num text-sm">{hm(s.starts_at)} đến {hm(s.ends_at)}{!s.locked && s.used > 0 && `, đã kiểm ${s.checked} xe`}</span></span>{Date.parse(s.starts_at) <= t && <span className="rounded-full bg-coral px-2.5 py-1 text-note font-semibold">Đang bán</span>}<ChevronRight aria-hidden /></Link>}
        {d.unchecked.map((u) => <Note key={u.part}>{u.part === 'S' ? 'Sáng' : 'Chiều'} nay chưa ai đi kiểm tra.</Note>)}
        <section><H2>Các tuần</H2><div className="space-y-2">{active.map((w) => { const p = weekPhase(w, t), next = p === 'upcoming' ? ['Mở đăng ký', w.open_at] : p === 'open' ? ['Đóng đăng ký', w.close_at] : p === 'review' ? ['Công bố', w.publish_at] : null; return <Card key={w.id} className="flex items-center gap-3 p-3"><div className="flex-1"><b className="font-semibold">Tuần {w.week_no}, {PHASE_NAME[p]}</b><p className="num text-sm text-ink-2">{dm(w.starts_on)}{next && `. ${next[0]} ${hmDay(next[1])}`}</p></div>{next && Date.parse(next[1]) - t < 864e5 && <span className="text-sm font-semibold"><Countdown to={next[1]} /></span>}</Card>; })}</div></section>
      </div>
      <div className="lop space-y-5">
        <Button wide look="sun" onClick={() => setMsg(true)}>Soạn tin dán nhóm Zalo</Button>
        <section><H2 right={<Link to="/bql/phan-cong" className="text-sm font-semibold text-blue-deep">Bảng phân công</Link>}>Ca trực của bạn</H2>{d.empty_shifts > 0 && <p className="mb-2 text-sm font-semibold text-warn-ink">Tuần tới còn {d.empty_shifts} ca chưa có người.</p>}{d.my_shifts.length ? <Card className="divide-y divide-line py-1">{d.my_shifts.slice(0, 5).map((x) => <p key={x.id} className="py-2"><b className="font-semibold">{SHIFT_NAME[x.position]}</b><span className="num block text-sm text-ink-2">{hmDay(x.starts_at)} đến {hm(x.ends_at)}</span></p>)}</Card> : <p className="text-ink-2">Bạn chưa có ca nào trong 8 ngày tới.</p>}</section>
        <section><H2 right={<Button small look="text" icon={Plus} onClick={() => setTask('new')}>Thêm việc</Button>}>Việc tại chỗ</H2>{d.tasks.length ? <Card className="divide-y divide-line py-1">{d.tasks.map((x) => <button key={x.id} type="button" onClick={() => setTask(x)} className="flex w-full items-center gap-2 py-2.5 text-left"><span className="min-w-0 flex-1"><b className={`block font-semibold ${x.done_at ? 'line-through' : ''}`}>{x.title}</b><span className="num text-sm text-ink-2">{[x.due_at && hmDay(x.due_at), x.assignee_name].filter(Boolean).join(', ') || 'Chưa có người nhận'}</span></span>{x.done_at && <Badge tone="ok">Xong</Badge>}</button>)}</Card> : <p className="text-ink-2">Di dời xe khi có hội nghị, theo dõi thợ sửa xe… ghi ở đây.</p>}</section>
      </div>
      {task && <TaskSheet x={task === 'new' ? null : task} staff={d.staff} onClose={() => setTask(null)} />}
      {msg && <MessageSheet onClose={() => setMsg(false)} />}
    </div>
  );
}
/** Mấy thứ thiếu là đơn vị không đăng ký được hoặc không biết hỏi ai. Chỉ quản trị thấy, đủ hết thì thẻ tự mất */
function Setup({ noAccount }: { noAccount: boolean }) {
  const { data: me } = useMe(), s = useRpc('get_settings', undefined, { staleTime: 60_000 }), u = useRpc('get_units', undefined, { staleTime: 60_000 });
  if (!me || !s.data || !u.data) return null;
  const no = (k: DocKind) => !s.data.documents.some((x) => x.kind === k && x.status !== 'retired'), all: [boolean, string, string, string][] = [
    [noAccount, 'Tài khoản nhận lệ phí', 'Chưa có thì các đơn vị chưa đăng ký được', 'thiet-lap?nhom=tai-khoan'],
    [!canReach(me.contact), 'Liên hệ BQL', 'Để đơn vị quên mật khẩu còn biết nhắn ai', 'thiet-lap?nhom=lien-he'],
    [!u.data.some((x) => x.activated), 'Ít nhất một đơn vị đã kích hoạt', 'Thêm đơn vị rồi gửi liên kết kích hoạt', 'don-vi'],
    [no('noi_quy'), 'Nội quy chung', 'Đơn vị phải đọc và đồng ý trước khi gửi đơn', 'thiet-lap?nhom=van-ban'],
    [no('quy_trinh_dang_ky'), 'Quy trình đăng ký', 'Trang chính đang mời đơn vị xem trang này', 'thiet-lap?nhom=van-ban'],
    [no('quy_trinh_gian_hang'), 'Quy trình một buổi bán', 'Nhận xe, bày hàng, báo cáo cuối buổi', 'thiet-lap?nhom=van-ban'],
  ];
  const left = all.filter((x) => x[0]);
  return !!left.length && (
    <Card className="border-red py-3"><H2 right={<span className="num whitespace-nowrap text-sm font-semibold text-ink-2">Xong {all.length - left.length}/{all.length}</span>}>Cần làm trước khi mở đăng ký</H2>
      <ul className="divide-y divide-line">{left.map(([, name, why, to]) => <li key={name}><Link to={`/bql/${to}`} className="flex min-h-12 items-center gap-2 py-2"><span className="flex-1"><b className="block font-semibold">{name}</b><span className="text-sm text-ink-2">{why}</span></span><ChevronRight size={20} aria-hidden /></Link></li>)}</ul></Card>
  );
}
/** Ngày bán rơi vào ngày lễ mà chưa khóa buổi: nhắc BQL quyết, web không tự khóa. Chọn Vẫn bán thì máy này thôi nhắc */
function Holidays({ d }: { d: StaffToday }) {
  const [sell, setSell] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('tptn-le-ban') ?? '[]'); } catch { return []; } }), t = now(), today = isoDay(t);
  const near = d.weeks.filter((w) => !w.skipped).flatMap((w) => {
    const days = Array.from({ length: w.saturday ? 6 : 5 }, (_, i) => addDays(w.starts_on, i)).filter((x) => x > today && holidayOf(x) && !d.locked_days.includes(x) && !sell.includes(x));
    return [...new Set(days.map(holidayOf))].map((name) => ({ w, name, days: days.filter((x) => holidayOf(x) === name) }));
  });
  const keep = (days: string[]) => { const all = [...sell, ...days].slice(-30); setSell(all); try { localStorage.setItem('tptn-le-ban', JSON.stringify(all)); } catch { /* máy chặn bộ nhớ thì lần sau nhắc lại */ } };
  return near.map(({ w, name, days }) => <Note key={days[0]}><b>{days.map((x) => `${dow(x)} ${dm(x)}`).join(', ')} là {name}.</b> Không bán thì khóa buổi{weekPhase(w, t) === 'upcoming' && ' trước giờ mở đăng ký'}.<span className="mt-2 flex flex-wrap gap-2"><LinkButton to="/bql/so-do" small>Mở Sơ đồ tuần</LinkButton><Button small look="plain" onClick={() => keep(days)}>Vẫn bán</Button></span></Note>);
}
function TaskSheet({ x, staff, onClose }: { x: FieldTask | null; staff: StaffToday['staff']; onClose: () => void }) {
  const act = useAct();
  const [f, setF] = useState({ id: x?.id ?? crypto.randomUUID(), title: x?.title ?? '', due: x?.due_at ? toLocalInput(x.due_at) : '', who: x?.assignee ?? '', note: x?.note ?? '', photo: x?.photo_path ?? null });
  const up = useUploading(), slot = usePhotoSlot({ key: 'viec-' + f.id, bucket: 'hinh', folder: 'bql/viec', onReady: (p) => setF((y) => ({ ...y, photo: p.path })) });
  const save = (done: boolean) => act.run(() => call('save_field_task', { p_id: f.id, p_title: f.title, p_due: f.due ? fromLocalInput(f.due) : null, p_assignee: f.who || null, p_note: f.note, p_done: done, p_photo: f.photo }), onClose);
  return (
    <Sheet title={x ? 'Việc tại chỗ' : 'Thêm việc'} onClose={onClose} footer={<div className="flex gap-2"><Button look="plain" className="flex-1" disabled={!f.title.trim()} busy={up || (act.busy && '…')} onClick={() => void save(!!x?.done_at)}>Lưu</Button>{x && <Button className="flex-1" busy={up || (act.busy && '…')} onClick={() => void save(!x.done_at)}>{x.done_at ? 'Mở lại việc' : 'Đã xong'}</Button>}</div>}>
      <div className="space-y-4"><Input label="Việc gì" value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} /><Input label="Lúc nào" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /><Select label="Ai nhận" value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })}><option value="">Chưa có</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select><Area label="Ghi chú" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />{x?.photo_path && <PhotoView path={x.photo_path} alt="Ảnh việc tại chỗ" />}<PhotoField slot={slot} camera label="Ảnh (không bắt buộc)" /></div>
    </Sheet>
  );
}
