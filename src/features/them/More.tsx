import { Bell, BookOpenText, ClipboardList, KeyRound, LogOut, ScrollText, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Load, logOut, refresh, useAct, useMe, useRpc } from '../../app/query';
import { backend, call } from '../../data/repository';
import type { Notice, Violation } from '../../data/types';
import { hmDay, dayLong } from '../../domain/time';
import { Area, Badge, Button, Card, Empty, H2, Input, Note, Rows, Screen, Sheet } from '../../ui/kit';
import { LEVEL_NAME, Photos } from '../chung/chung';
import { ContactCard } from '../khach/Guest';

export const Row = ({ to, icon: Icon, children, n }: { to: string; icon: LucideIcon; children: string; n?: number }) => <Link to={to} className="flex min-h-14 items-center gap-3 border-b border-line py-2 last:border-0"><Icon size={22} aria-hidden className="text-blue" /><span className="flex-1 font-semibold">{children}</span>{!!n && <span className="num min-w-6 rounded-full bg-red px-1.5 text-center text-note leading-6 font-extrabold text-white">{n}</span>}</Link>;

export function UnitMore() {
  const { data: me } = useMe();
  const [out, setOut] = useState(false);
  if (!me) return null;
  return (
    <Screen title="Thêm">
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <Card className="py-1"><Row to="/them/thong-bao" icon={Bell} n={me.unread}>Thông báo</Row><Row to="/them/don-vi" icon={UserRound}>Thông tin đơn vị</Row><Row to="/them/chap-hanh" icon={ClipboardList}>Hồ sơ chấp hành</Row><Row to="/quy-trinh" icon={BookOpenText}>Quy trình đăng ký 9 bước</Row><Row to="/quy-trinh#buoi-ban" icon={BookOpenText}>Quy trình một buổi bán</Row><Row to="/noi-quy" icon={ScrollText}>Nội quy chung</Row><Row to="/quyen-rieng-tu" icon={ShieldCheck}>Quyền riêng tư</Row><Row to="/them/mat-khau" icon={KeyRound}>Đổi mật khẩu</Row></Card>
        <div className="space-y-4"><ContactCard c={me.contact} /><Button wide look="plain" icon={LogOut} onClick={() => setOut(true)}>Đăng xuất</Button></div>
      </div>
      {out && <LogoutSheet onClose={() => setOut(false)} />}
    </Screen>
  );
}
export function LogoutSheet({ onClose }: { onClose: () => void }) {
  const act = useAct(), go = useNavigate();
  const leave = (all: boolean) => act.run(() => logOut(all), () => { onClose(); void go('/dang-nhap', { replace: true }); });
  return <Sheet title="Đăng xuất" onClose={onClose}><div className="space-y-2"><Button wide busy={act.busy && 'Đang đăng xuất…'} onClick={() => void leave(false)}>Đăng xuất máy này</Button><Button wide look="plain" disabled={act.busy} onClick={() => void leave(true)}>Đăng xuất khỏi mọi thiết bị</Button></div></Sheet>;
}
export function Notices({ back = '/them', top }: { back?: string; top?: ReactNode }) {
  const q = useRpc('get_notifications', {}, { refetchInterval: 60_000 }), act = useAct();
  const [older, setOlder] = useState<Notice[]>([]);
  return (
    <Screen title="Thông báo" back={back} right={!!q.data?.some((n) => !n.read) && <Button small look="text" onClick={() => act.run(() => call('mark_read', { p_ids: q.data!.filter((n) => !n.read).map((n) => n.id) }), () => void refresh('get_home'))}>Đã đọc hết</Button>}>
      {top}
      <Load q={q}>{(rows) => (rows.length ? <>
        <Card className="mx-auto max-w-2xl divide-y divide-line py-1">{[...rows, ...older].map((n) => { const body = <><span className="flex items-start gap-2"><span className={`flex-1 ${n.read ? '' : 'font-extrabold'}`}>{n.title}</span>{n.urgent && <Badge tone="bad">Khẩn</Badge>}{!n.read && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-blue"><span className="sr-only">chưa đọc</span></span>}</span>{n.body && <span className="block text-sm whitespace-pre-line">{n.body}</span>}<span className="num text-note text-ink-2">{hmDay(n.at)}</span></>; const read = () => { if (!n.read) void call('mark_read', { p_ids: [n.id] }).then(() => refresh('get_notifications', 'get_home')); }; return n.link ? <Link key={n.id} to={n.link} onClick={read} className="block py-3">{body}</Link> : <button key={n.id} type="button" onClick={read} className="block w-full py-3 text-left">{body}</button>; })}</Card>
        {rows.length === 50 && <div className="text-center"><Button look="plain" small onClick={() => void call('get_notifications', { p_before: [...rows, ...older].at(-1)!.at }).then((x) => setOlder((o) => [...o, ...x]))}>Xem cũ hơn</Button></div>}
      </> : <Empty title="Chưa có thông báo" />)}</Load>
    </Screen>
  );
}
export function UnitInfo() {
  const { data: me } = useMe(), act = useAct(), u = me!.unit!;
  const [name, setName] = useState(u.contact_name ?? ''), [phone, setPhone] = useState(u.contact_phone ?? '');
  return (
    <Screen title="Thông tin đơn vị" back="/them"><div className="mx-auto max-w-md space-y-4">
      <Card><Rows items={[['Tên đầy đủ', u.name], ['Tên viết tắt', u.code]]} /><p className="mt-2 text-sm text-ink-2">Muốn đổi hai mục này, đơn vị bấm Nhắn BQL ở mục <Link to="/don/yeu-cau" className="font-semibold text-blue-deep underline">Yêu cầu</Link>.</p></Card>
      <Card><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void act.run(() => call('update_contact', { p_name: name, p_phone: phone }), 'Đã lưu'); }}><H2>Người phụ trách</H2><Input label="Họ tên" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /><Input label="Số Zalo" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" /><Button type="submit" wide busy={act.busy && 'Đang lưu…'}>Lưu</Button></form></Card>
    </div></Screen>
  );
}
export function Password({ back = '/them' }: { back?: string }) {
  const act = useAct(), go = useNavigate();
  const [cur, setCur] = useState(''), [a, setA] = useState(''), [b, setB] = useState('');
  return (
    <Screen title="Đổi mật khẩu" back={back}><Card className="mx-auto max-w-md"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void act.run(async () => (await backend()).changePassword(cur, a), 'Đã đổi mật khẩu').then((r) => r !== undefined && go(back)); }}>
      <Input label="Mật khẩu đang dùng" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /><Input label="Mật khẩu mới" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} hint="Từ 10 ký tự, không chứa tên đơn vị" /><Input label="Gõ lại mật khẩu mới" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} error={b.length >= a.length && b !== a && 'Hai ô chưa giống nhau'} />
      <Button type="submit" wide disabled={!cur || a.length < 10 || a !== b} busy={act.busy && 'Đang lưu…'}>Đổi mật khẩu</Button></form></Card></Screen>
  );
}
export const violationTone = (v: Violation) => (v.level === 'serious' ? 'bad' : v.level === 'repeat' ? 'warn' : 'mute') as 'bad' | 'warn' | 'mute';
export function Compliance() {
  const q = useRpc('get_my_record');
  const [open, setOpen] = useState<Violation | null>(null);
  return (
    <Screen title="Hồ sơ chấp hành" back="/them"><Load q={q}>{(d) => (
      <div className="mx-auto max-w-2xl space-y-4">
        {d.bans.filter((b) => !b.lifted).map((b, i) => <Note key={i} tone="bad">Tạm ngưng đăng ký từ tuần {b.from} {b.to ? `tới hết tuần ${b.to}` : ', không thời hạn'}. Lý do: {b.reason}.</Note>)}
        <Card><H2>Học kỳ này</H2><Rows items={[['Nhắc nhở', d.record.reminders + d.record.minor], ['Vi phạm tái diễn', d.record.repeat], ['Vi phạm nghiêm trọng', d.record.serious], ['Báo cáo nộp trễ', d.record.late_reports]]} /><p className="mt-2 text-sm text-ink-2">BQL xem để tham khảo khi duyệt đơn. Web không tự loại đơn vì hồ sơ này.</p></Card>
        {d.violations.length ? <Card className="divide-y divide-line py-1">{d.violations.map((v) => <button key={v.id} type="button" onClick={() => setOpen(v)} className="block w-full py-3 text-left"><span className="flex items-center gap-2"><b className="flex-1 font-semibold">{v.label}</b><Badge tone={violationTone(v)}>{LEVEL_NAME[v.level]}</Badge></span><span className="text-sm text-ink-2">{v.slot ?? hmDay(v.created_at)}{v.acknowledged_at ? '' : ', chưa đọc'}</span></button>)}</Card> : <Empty title="Chưa có ghi nhận nào" />}
        {d.accepted.length > 0 && <Card><H2>Nội quy đã đồng ý</H2>{d.accepted.map((a) => <p key={a.at}>Bản {a.version}, số {a.doc_no}: {dayLong(a.at)}</p>)}</Card>}
      </div>)}</Load>
      {open && <ViolationSheet v={open} onClose={() => setOpen(null)} />}
    </Screen>
  );
}
function ViolationSheet({ v, onClose }: { v: Violation; onClose: () => void }) {
  const act = useAct();
  const [text, setText] = useState('');
  return (
    <Sheet title={v.label} onClose={onClose} footer={<div className="flex gap-2"><Button look="plain" className="flex-1" busy={act.busy && '…'} onClick={() => act.run(() => call('reply_violation', { p_id: v.id }), onClose)}>Đã đọc</Button><Button className="flex-1" disabled={text.trim().length < 3} busy={act.busy && 'Đang gửi…'} onClick={() => act.run(() => call('reply_violation', { p_id: v.id, p_reply: text }), onClose)}>Gửi giải trình</Button></div>}>
      <div className="space-y-3"><div className="flex gap-2"><Badge tone={violationTone(v)}>{LEVEL_NAME[v.level]}</Badge>{v.fixed_at && <Badge tone="ok">Đã khắc phục</Badge>}</div><p className="text-sm text-ink-2">{v.slot ? v.slot + ', ' : ''}{hmDay(v.created_at)}</p>{v.note && <p>{v.note}</p>}<Photos paths={v.photo_paths} alt="Ảnh ghi nhận" />{v.conclusion && <Note tone="wait">Trưởng BQL: {v.conclusion}</Note>}{v.unit_reply && <p className="text-sm">Đơn vị đã giải trình: {v.unit_reply}</p>}<Area label="Giải trình" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></div>
    </Sheet>
  );
}
