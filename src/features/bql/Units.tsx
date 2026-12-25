import { Copy, FileUp, KeyRound, Lock, LockOpen, Plus, TriangleAlert, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Load, refresh, useAct, useMe, useRpc } from '../../app/query';
import { errorText } from '../../data/errors';
import { account, call } from '../../data/repository';
import type { Role, StaffRow, UnitRow } from '../../data/types';
import { parseUnits } from '../../domain/csv';
import { plain } from '../../domain/text';
import { at, hmDay, isoDay } from '../../domain/time';
import { Badge, Button, Card, Chip, copyText, Empty, H2, Input, Note, Rows, Screen, Sheet, Tick, toast } from '../../ui/kit';
import { ROLE_NAME } from '../chung/chung';
import { useCan, useParam } from './Shell';

interface Made { name: string; login: string; link: string; until: string }
const invite = (x: Made) => `Dạ BQL gửi ${x.name} liên kết kích hoạt tài khoản trên web Tuyến phố Thanh niên ạ.\n${x.link}\nMở liên kết rồi tự đặt mật khẩu. Tên đăng nhập: ${x.login}. Liên kết dùng một lần, hạn tới ${hmDay(x.until)}. Đừng chuyển tiếp cho người khác giúp em ạ.`;
const NEW = { name: '', code: '', contact: '', phone: '' };
type Form = typeof NEW & { id?: string };

export function Units() {
  const can = useCan(), [tab, setTab] = useState(useParam('tab') === 'bql' ? 'b' : 'u');
  return <Screen wide title={tab === 'u' ? 'Đơn vị' : 'Tài khoản BQL'}>{can('admin') && <div className="flex gap-2"><Chip on={tab === 'u'} onClick={() => setTab('u')}>Đơn vị</Chip><Chip on={tab === 'b'} onClick={() => setTab('b')}>Tài khoản BQL</Chip></div>}{tab === 'u' ? <UnitList /> : <StaffList />}</Screen>;
}
function UnitList() {
  const q = useRpc('get_units', undefined, { staleTime: 30_000 }), can = useCan(), admin = can('admin'), [find, setFind] = useState(''), [open, setOpen] = useState<UnitRow | null>(null), [form, setForm] = useState<Form | null>(null), [csv, setCsv] = useState(false), [made, setMade] = useState<Made[] | null>(null);
  return (
    <>
      {admin && <div className="flex flex-wrap gap-2"><Button small icon={Plus} onClick={() => setForm(NEW)}>Thêm đơn vị</Button><Button small look="plain" icon={FileUp} onClick={() => setCsv(true)}>Nhập từ tệp CSV</Button></div>}
      <Input label="Tìm đơn vị" hideLabel type="search" placeholder="Tìm theo tên hoặc tên viết tắt" value={find} onChange={(e) => setFind(e.target.value)} />
      <Load q={q} rows={5}>{(rows) => { const list = rows.filter((u) => plain(`${u.name} ${u.code}`).includes(plain(find))), wait = list.filter((u) => u.status === 'pending'), rest = list.filter((u) => u.status !== 'pending'); return <>
        {wait.length > 0 && <section><H2>Xin mở tài khoản ({wait.length})</H2><div className="grid gap-3 lg:grid-cols-2">{wait.map((u) => <Pending key={u.id} u={u} admin={admin} onEdit={() => setForm({ id: u.id, name: u.name, code: u.code, contact: u.contact_name ?? '', phone: u.contact_phone ?? '' })} />)}</div></section>}
        <section><H2>Đang hoạt động ({rest.length})</H2>{rest.length ? <Card className="divide-y divide-line py-1">{rest.map((u) => <button key={u.id} type="button" onClick={() => setOpen(u)} className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-left"><span className="min-w-52 flex-1"><b className="font-semibold">{u.name}</b><span className="block text-sm text-ink-2">{u.code}, {u.slots} lượt{u.record.minor + u.record.repeat + u.record.serious + u.record.reminders > 0 && `, ${u.record.minor + u.record.repeat + u.record.serious + u.record.reminders} ghi nhận học kỳ này`}</span></span>{u.status === 'locked' && <Badge tone="bad">Đang khóa</Badge>}{u.banned && <Badge tone="bad">Đang bị cấm</Badge>}{!u.activated && <Badge tone="warn">Chưa kích hoạt</Badge>}</button>)}</Card> : <Empty title="Chưa có đơn vị nào">Thêm từng đơn vị, hoặc nhập cả danh sách từ tệp CSV.</Empty>}</section></>; }}</Load>
      {form && <UnitForm start={form} onClose={() => setForm(null)} onMade={(m) => { setForm(null); setMade([m]); }} />}
      {csv && <Import onClose={() => setCsv(false)} onMade={(m) => { setCsv(false); setMade(m); }} />}
      {open && <UnitSheet u={q.data?.find((x) => x.id === open.id) ?? open} admin={admin} onEdit={(f) => { setOpen(null); setForm(f); }} onMade={(m) => { setOpen(null); setMade([m]); }} onClose={() => setOpen(null)} />}
      {made && <Links made={made} onClose={() => setMade(null)} />}
    </>
  );
}
const Similar = ({ rows }: { rows: UnitRow['similar'] }) => (rows?.length ? <Note><b className="flex items-center gap-1.5"><TriangleAlert size={16} aria-hidden />{rows.some((r) => r.same) ? 'Trùng với đơn vị đã có' : 'Gần giống đơn vị đã có'}</b>{rows.map((r) => `${r.name} (${r.code})`).join('; ')}</Note> : null);

function Pending({ u, admin, onEdit }: { u: UnitRow; admin: boolean; onEdit: () => void }) {
  const act = useAct();
  return <Card className="space-y-2.5 p-3.5"><b className="font-semibold">{u.name}</b><Rows items={[['Tên viết tắt đề nghị', u.code], ['Người phụ trách', u.contact_name ?? 'chưa ghi'], ['Zalo', u.contact_phone ?? 'chưa ghi'], ['Gửi lúc', hmDay(u.created_at)]]} /><Similar rows={u.similar} />{admin && <div className="flex gap-2"><Button small look="plain" className="flex-1" busy={act.busy && '…'} onClick={() => act.run(() => call('set_unit_status', { p_unit: u.id, p_status: 'declined' }), 'Đã từ chối')}>Từ chối</Button><Button small className="flex-1" onClick={onEdit}>Xem lại và duyệt</Button></div>}</Card>;
}
async function openUnit(id: string, name: string, code: string): Promise<Made> { return { name, login: code, ...(await account<{ link: string; until: string }>('open_unit', { unit_id: id })) }; }

/** Tạo mới, duyệt yêu cầu, hoặc sửa tên và người phụ trách */
function UnitForm({ start, onClose, onMade }: { start: Form; onClose: () => void; onMade: (m: Made) => void }) {
  const act = useAct(), q = useRpc('get_units', undefined, { staleTime: 30_000 }), [f, setF] = useState(start), [near, setNear] = useState<UnitRow['similar']>(null), [id, setId] = useState(start.id), old = q.data?.find((u) => u.id === id), live = !!old?.user_id;
  const save = () => act.run(async () => {
    const r = await call('save_unit', { p_id: id ?? null, p_name: f.name, p_code: f.code, p_contact_name: f.contact || null, p_contact_phone: f.phone || null });
    setId(r.id);
    // Có tên gần giống thì dừng lại cho quản trị xem, bấm lần nữa mới mở tài khoản
    if (r.similar?.length && !near && !live) { setNear(r.similar); return null; }
    return live ? undefined : openUnit(r.id, f.name, f.code);
  }, (m) => { if (m) onMade(m); else if (m === undefined) { toast('Đã lưu'); onClose(); } });
  return (
    <Sheet title={live ? 'Sửa đơn vị' : start.id ? 'Duyệt đơn vị' : 'Thêm đơn vị'} onClose={onClose} footer={<Button wide busy={act.busy && 'Đang lưu…'} disabled={f.name.trim().length < 3 || (!live && !/^[A-Z0-9]{2,9}$/.test(f.code))} onClick={() => void save()}>{live ? 'Lưu' : near ? 'Vẫn mở tài khoản, đây là đơn vị khác' : 'Lưu và tạo liên kết kích hoạt'}</Button>}>
      <div className="space-y-4"><Input label="Tên đầy đủ" value={f.name} maxLength={120} onChange={(e) => { setF({ ...f, name: e.target.value }); setNear(null); }} /><Input label="Tên viết tắt" value={f.code} maxLength={9} disabled={live} autoCapitalize="characters" className="num" onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} hint={live ? 'Đổi tên viết tắt bằng nút riêng, vì đây là tên đăng nhập' : '2 đến 9 ký tự, chỉ chữ A đến Z và số. Đây là tên đăng nhập và nằm trong nội dung chuyển khoản'} /><Input label="Người phụ trách" value={f.contact} maxLength={80} onChange={(e) => setF({ ...f, contact: e.target.value })} /><Input label="Số Zalo" type="tel" value={f.phone} maxLength={20} onChange={(e) => setF({ ...f, phone: e.target.value })} /><Similar rows={near} /></div>
    </Sheet>
  );
}
function Import({ onClose, onMade }: { onClose: () => void; onMade: (m: Made[]) => void }) {
  const [rows, setRows] = useState<ReturnType<typeof parseUnits>>([]), [state, setState] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), bad = (r: (typeof rows)[0]) => r.name.trim().length < 3 || !/^[A-Z0-9]{2,9}$/.test(r.code);
  const run = async () => {
    setBusy(true);
    const out: Made[] = [];
    for (const r of rows.filter((x) => !bad(x) && state[x.code] !== 'xong')) {
      try { const u = await call('save_unit', { p_id: null, p_name: r.name, p_code: r.code, p_contact_name: r.contact || null, p_contact_phone: r.phone || null }); out.push(await openUnit(u.id, r.name, r.code)); setState((s) => ({ ...s, [r.code]: 'xong' })); } catch (e) { setState((s) => ({ ...s, [r.code]: errorText(e) })); }
    }
    setBusy(false); void refresh('get_units');
    if (out.length) onMade(out);
  };
  return (
    <Sheet title="Nhập đơn vị từ tệp CSV" onClose={onClose} footer={rows.length ? <Button wide disabled={!rows.some((r) => !bad(r))} busy={busy && `Đang mở ${Object.keys(state).length}/${rows.length}…`} onClick={() => void run()}>Mở tài khoản cho {rows.filter((r) => !bad(r)).length} đơn vị</Button> : undefined}>
      <div className="space-y-4"><p>Bốn cột theo thứ tự: tên đầy đủ, tên viết tắt, người phụ trách, số Zalo. Hai cột sau để trống được. Lưu tệp Excel dạng <b>CSV UTF-8</b>.</p>
        <label className="flex min-h-13 cursor-pointer items-center justify-center rounded-btn border-2 border-dashed border-blue font-semibold focus-within:outline-3 focus-within:outline-blue"><input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { void e.target.files?.[0]?.text().then((t) => { setRows(parseUnits(t)); setState({}); }); e.target.value = ''; }} />Chọn tệp CSV</label>
        {rows.length > 0 && <ul className="divide-y divide-line text-sm">{rows.map((r, i) => <li key={i} className="flex flex-wrap items-center gap-2 py-2"><span className="min-w-48 flex-1"><b className="font-semibold">{r.name || 'thiếu tên'}</b>, {r.code || 'thiếu tên viết tắt'}<span className="block text-ink-2">{[r.contact, r.phone].filter(Boolean).join(', ')}</span></span>{state[r.code] ? <Badge tone={state[r.code] === 'xong' ? 'ok' : 'bad'}>{state[r.code]}</Badge> : bad(r) && <Badge tone="bad">Tên viết tắt 2 đến 9 ký tự A-Z, 0-9</Badge>}</li>)}</ul>}</div>
    </Sheet>
  );
}
function Links({ made, onClose }: { made: Made[]; onClose: () => void }) {
  return <Sheet title={made.length > 1 ? `Liên kết của ${made.length} đơn vị` : 'Liên kết kích hoạt'} onClose={onClose} footer={made.length > 1 ? <Button wide icon={Copy} onClick={() => void copyText(made.map((m) => `${m.login}\t${m.name}\t${m.link}`).join('\n'), 'Đã chép cả danh sách')}>Chép cả danh sách</Button> : undefined}>
    <div className="space-y-3"><Note tone="wait">Gửi riêng cho từng người qua Zalo. Đóng cửa sổ này là không xem lại được liên kết, cần thì cấp lại.</Note>{made.map((m) => <Card key={m.link} className="space-y-2 p-3"><b className="font-semibold">{m.name}</b><p className="num text-sm [overflow-wrap:anywhere]">{m.link}</p><p className="text-sm text-ink-2">Dùng một lần, hạn tới {hmDay(m.until)}</p><Button small wide icon={Copy} onClick={() => void copyText(invite(m), 'Đã chép tin, dán vào Zalo')}>Chép tin gửi Zalo</Button></Card>)}</div></Sheet>;
}
function UnitSheet({ u, admin, onEdit, onMade, onClose }: { u: UnitRow; admin: boolean; onEdit: (f: Form) => void; onMade: (m: Made) => void; onClose: () => void }) {
  const act = useAct(), [mode, setMode] = useState<'' | 'lock' | 'code'>(''), [text, setText] = useState(''), r = u.record;
  return (
    <Sheet title={u.name} onClose={onClose} footer={mode === 'lock' ? <Button wide look="danger" disabled={!text.trim()} busy={act.busy && 'Đang khóa…'} onClick={() => act.run(() => call('set_unit_status', { p_unit: u.id, p_status: 'locked', p_reason: text }), () => { toast('Đã khóa tài khoản'); onClose(); })}>Khóa tài khoản</Button> : mode === 'code' ? <Button wide disabled={!/^[A-Z0-9]{2,9}$/.test(text) || text === u.code} busy={act.busy && 'Đang đổi…'} onClick={() => act.run(() => account('change_code', { unit_id: u.id, code: text }), () => { toast(`Đã đổi. Đơn vị đăng nhập bằng ${text}`); onClose(); })}>Đổi tên viết tắt</Button> : undefined}>
      <div className="space-y-4"><Rows items={[['Tên viết tắt', u.code], ['Người phụ trách', u.contact_name ?? 'chưa ghi'], ['Zalo', u.contact_phone ?? 'chưa ghi'], ['Số lượt đã đăng ký', u.slots], ['Học kỳ này', `${r.reminders + r.minor} nhắc nhở, ${r.repeat + r.serious} vi phạm, ${r.late_reports} báo cáo trễ`]]} />
        {u.lock_reason && <Note tone="bad">Đang khóa: {u.lock_reason}</Note>}
        {admin && !mode && <div className="grid gap-2 sm:grid-cols-2">
          <Button look="plain" onClick={() => onEdit({ id: u.id, name: u.name, code: u.code, contact: u.contact_name ?? '', phone: u.contact_phone ?? '' })}>Sửa tên, người phụ trách</Button>
          {u.user_id ? <Button look="plain" icon={KeyRound} busy={act.busy && 'Đang tạo…'} onClick={() => act.run(() => account<{ link: string; until: string }>('reissue', { user_id: u.user_id }), (x) => onMade({ name: u.name, login: u.code, ...x }))}>{u.activated ? 'Quên mật khẩu, cấp lại' : 'Tạo liên kết mới'}</Button> : <Button look="plain" icon={KeyRound} busy={act.busy && 'Đang tạo…'} onClick={() => act.run(() => openUnit(u.id, u.name, u.code), onMade)}>Mở tài khoản</Button>}
          <Button look="plain" onClick={() => { setMode('code'); setText(u.code); }}>Đổi tên viết tắt</Button>
          {u.status === 'locked' ? <Button look="plain" icon={LockOpen} busy={act.busy && '…'} onClick={() => act.run(() => call('set_unit_status', { p_unit: u.id, p_status: 'active' }), 'Đã mở khóa')}>Mở khóa</Button> : <Button look="plain" icon={Lock} onClick={() => { setMode('lock'); setText(''); }}>Khóa tài khoản</Button>}</div>}
        {mode === 'lock' && <Input label="Lý do khóa (đơn vị đọc được)" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} hint="Đơn vị vẫn xem được đơn cũ, không đăng ký mới" />}
        {mode === 'code' && <Input label="Tên viết tắt mới" value={text} maxLength={9} className="num" onChange={(e) => setText(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} hint="Đổi luôn tên đăng nhập. Đơn đã tạo giữ nguyên nội dung chuyển khoản cũ" />}</div>
    </Sheet>
  );
}

const ROLES: [Role, string][] = [['fee', 'Duyệt minh chứng, hoàn phí'], ['map', 'Xếp chỗ, khóa buổi, trả lời yêu cầu'], ['duty', 'Kiểm tra tại chỗ, ghi vi phạm'], ['head', 'Xác nhận thay đổi sau công bố, cấm đăng ký'], ['admin', 'Thiết lập, tài khoản, nhật ký, người mua']];
function StaffList() {
  const q = useRpc('get_staff'), [edit, setEdit] = useState<StaffRow | 'new' | null>(null), [made, setMade] = useState<Made[] | null>(null);
  return <><div><Button small icon={UserPlus} onClick={() => setEdit('new')}>Thêm người</Button></div>
    <Load q={q}>{(rows) => <Card className="divide-y divide-line py-1">{rows.map((s) => <button key={s.user_id} type="button" onClick={() => setEdit(s)} className="flex min-h-14 w-full flex-wrap items-center gap-2 py-2.5 text-left"><span className="min-w-48 flex-1"><b className="font-semibold">{s.name}</b><span className="block text-sm text-ink-2">{s.email}</span></span>{!s.active && <Badge tone="bad">Đã ngưng</Badge>}{s.roles.map((r) => <Badge key={r.role} tone="wait">{ROLE_NAME[r.role]}{r.expires_at && ` tới ${hmDay(r.expires_at)}`}</Badge>)}</button>)}</Card>}</Load>
    {edit && <StaffSheet s={edit === 'new' ? null : edit} onMade={(m) => { setEdit(null); setMade([m]); }} onClose={() => setEdit(null)} />}{made && <Links made={made} onClose={() => setMade(null)} />}</>;
}
function StaffSheet({ s, onMade, onClose }: { s: StaffRow | null; onMade: (m: Made) => void; onClose: () => void }) {
  const act = useAct(), { data: me } = useMe(), [f, setF] = useState({ name: s?.name ?? '', email: s?.email ?? '', active: s?.active ?? true }), [roles, setRoles] = useState<Partial<Record<Role, string>>>(Object.fromEntries((s?.roles ?? []).map((r) => [r.role, r.expires_at ? isoDay(r.expires_at) : ''])));
  const body = Object.entries(roles).map(([role, day]) => ({ role, expires_at: day ? at(day, '23:59') : null }));
  const save = () => (s ? act.run(() => call('set_staff_roles', { p_user: s.user_id, p_roles: body, p_active: f.active }), () => { toast('Đã lưu vai trò'); onClose(); }) : act.run(() => account<{ link: string; until: string }>('open_staff', { name: f.name, email: f.email, roles: body }), (x) => { void refresh('get_staff'); onMade({ name: f.name, login: f.email, ...x }); }));
  return (
    <Sheet title={s ? s.name : 'Thêm người vào BQL'} onClose={onClose} footer={<Button wide disabled={!s && (f.name.trim().length < 2 || !f.email.includes('@'))} busy={act.busy && 'Đang lưu…'} onClick={() => void save()}>{s ? 'Lưu vai trò' : 'Tạo tài khoản và liên kết'}</Button>}>
      <div className="space-y-4">{s ? <p className="text-ink-2">{s.email}</p> : <><Input label="Họ tên" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} /><Input label="Email thật, dùng để đăng nhập" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} hint="Web không gửi email. Bạn chép liên kết rồi gửi cho người này" /></>}
        <div><p className="text-sm font-semibold">Vai trò, chọn được nhiều</p>{ROLES.map(([r, what]) => <div key={r}><Tick checked={r in roles} onChange={(e) => setRoles((x) => { const { [r]: _, ...rest } = x; return e.target.checked ? { ...rest, [r]: '' } : rest; })}><b className="font-semibold">{ROLE_NAME[r]}</b><span className="block text-sm text-ink-2">{what}</span></Tick>{r === 'head' && r in roles && <div className="mb-2 pl-9"><Input label="Cấp tạm tới hết ngày" type="date" value={roles.head ?? ''} onChange={(e) => setRoles({ ...roles, head: e.target.value })} hint="Để trống là không thời hạn" /></div>}</div>)}{'admin' in roles && <Note tone="wait">Quản trị phải bật xác thực hai lớp ở lần đăng nhập đầu.</Note>}</div>
        {s && s.user_id !== me?.user_id && <Tick checked={!f.active} onChange={(e) => setF({ ...f, active: !e.target.checked })}>Ngưng tài khoản này, không đăng nhập được nữa</Tick>}
        {s && <Button wide look="plain" icon={KeyRound} busy={act.busy && '…'} onClick={() => act.run(() => account<{ link: string; until: string }>('reissue', { user_id: s.user_id }), (x) => onMade({ name: s.name, login: s.email, ...x }))}>Quên mật khẩu, cấp liên kết mới</Button>}</div>
    </Sheet>
  );
}
