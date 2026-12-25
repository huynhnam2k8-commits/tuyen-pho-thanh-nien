import { Ban, Check, Copy, Megaphone, Printer, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Load, showError, useAct, useOnline, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { AppError } from '../../data/errors';
import { usePhotoSlot } from '../../data/photo';
import { call } from '../../data/repository';
import type { AffectedSlot, DutyBoard, DutyCart, Violation, ViolationKind } from '../../data/types';
import { vnd } from '../../domain/money';
import { dayLong, dm, dow, hm, hmDay, partName, partWord } from '../../domain/time';
import { Area, Badge, Button, Card, Chip, Choice, copyText, Empty, H2, Input, Note, Screen, Select, Sheet, toast } from '../../ui/kit';
import { Cart } from '../../ui/Cart';
import { ItemList, LEVEL_NAME, PhotoField, Photos } from '../chung/chung';
import { violationTone } from '../them/More';
import { useCan, useParam } from './Shell';

const CHECKS: [string, string][] = [['place', 'Đúng xe, đúng vị trí, không lấn lối đi'], ['items', 'Đúng mặt hàng và đúng giá đã khai'], ['price', 'Có bảng giá'], ['food', 'Găng tay, che đậy thực phẩm'], ['power', 'Điện, bếp an toàn, đúng thiết bị đã duyệt'], ['trash', 'Có thùng rác riêng'], ['noise', 'Âm lượng loa vừa phải']];
const KIND_OF: Record<string, string> = { place: 'sai_xe', items: 'sai_hang', price: 'bang_gia', food: 've_sinh', power: 'day_dien', trash: 'rac', noise: 'loa' };
type Draft = Parameters<typeof sendInspection>[0];
const sendInspection = (x: { p_id: string; p_session: string; p_cart: number; p_checks: Record<string, 'ok' | 'bad'>; p_note: string; p_photos: string[]; p_absent: boolean; p_after_hours: boolean }) => call('record_inspection', x);
const box = { get: (): Draft[] => { try { return JSON.parse(localStorage.getItem('tptn-kiem-tra') ?? '[]'); } catch { return []; } }, set: (x: Draft[]) => { try { localStorage.setItem('tptn-kiem-tra', JSON.stringify(x)); } catch { /* bỏ qua */ } } };

export function Duty() {
  const [tab, setTab] = useState(useParam('tab') === 'vi-pham' ? 'v' : 'b');
  return <Screen wide title="Trực và vi phạm"><div className="flex gap-2"><Chip on={tab === 'b'} onClick={() => setTab('b')}>Buổi hiện tại</Chip><Chip on={tab === 'v'} onClick={() => setTab('v')}>Hồ sơ vi phạm</Chip></div>{tab === 'b' ? <Board /> : <Violations />}</Screen>;
}
function Board() {
  const q = useRpc('get_duty_board', {}, { refetchInterval: 15_000 }), online = useOnline(), [open, setOpen] = useState<number | null>(null), [sin, setSin] = useState<{ cart?: DutyCart; kind?: string; inspection?: string } | null>(null);
  // Phiếu điền lúc mất mạng: có mạng tự gửi
  useEffect(() => { if (!online) return; void (async () => { const left: Draft[] = []; for (const x of box.get()) try { await sendInspection(x); } catch (e) { if (e instanceof AppError && e.code === 'NETWORK') left.push(x); } box.set(left); if (!left.length) void q.refetch(); })(); }, [online]);
  return (
    <Load q={q} rows={4}>{(d) => (d.session ? <>
      <p className="font-semibold">{partName(d.session.part)} {dayLong(d.session.date)}, <span className="num">{hm(d.session.starts_at)} đến {hm(d.session.ends_at)}</span>{d.session.locked && <> <Badge tone="bad">Khóa: {d.session.locked}</Badge></>}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{d.carts.map((c) => { const b = c.booking, last = c.inspections[0]; return (
        <Card key={c.cart} className="space-y-2 p-3"><button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(c.cart)}><Cart n={c.cart} state={b ? 'confirmed' : c.out ? 'broken' : 'free'} className="h-16 shrink-0" /><span className="min-w-0 flex-1"><b className="block font-semibold">{b?.unit ?? (c.out ? 'Xe đang sửa' : 'Không có đơn vị')}</b>{b && <span className="block text-sm text-ink-2">{b.handover?.received_at ? `Nhận xe ${hm(b.handover.received_at)}` : 'Chưa bấm nhận xe'}, {b.buyers} người mua</span>}</span></button>
          {b?.suspended_at && <Badge tone="bad">Đang tạm dừng: {b.suspended_reason}</Badge>}
          <div className="flex items-center gap-2"><span className="flex-1 text-sm">{last ? <>Đã kiểm {hm(last.at)}, {last.absent ? 'vắng' : Object.values(last.checks).includes('bad') ? <b className="font-semibold text-bad-ink">{Object.values(last.checks).filter((x) => x === 'bad').length} dòng chưa đạt</b> : 'đạt hết'}</> : 'Chưa kiểm'}</span><Button small look={last ? 'plain' : 'main'} onClick={() => setOpen(c.cart)}>Kiểm tra</Button></div></Card>); })}</div>
      <Button wide look="plain" icon={Megaphone} onClick={() => setSin({ kind: 'khong_dang_ky' })}>Bán không đăng ký</Button>
      {open && <Inspect d={d} c={d.carts.find((x) => x.cart === open)!} onSin={(kind, inspection) => { setSin({ cart: d.carts.find((x) => x.cart === open)!, kind, inspection }); setOpen(null); }} onClose={() => setOpen(null)} />}
      {sin && <SinSheet kinds={d.kinds} cart={sin.cart} kind={sin.kind} inspection={sin.inspection} onClose={() => setSin(null)} />}
    </> : <Empty title="Chưa có buổi nào trong hôm nay">Màn này tự mở đúng buổi đang bán.</Empty>)}</Load>
  );
}
function Inspect({ d, c, onSin, onClose }: { d: DutyBoard; c: DutyCart; onSin: (kind: string, inspection: string) => void; onClose: () => void }) {
  const online = useOnline(), b = c.booking, food = b?.items.some((i) => i.is_food), list = CHECKS.filter(([k]) => k !== 'food' || food);
  const [v, setV] = useState<Record<string, 'ok' | 'bad'>>({}), [note, setNote] = useState(''), [photo, setPhoto] = useState<string>(), [absent, setAbsent] = useState(false), [late, setLate] = useState(false), [id] = useState(() => crypto.randomUUID()), [busy, setBusy] = useState(false);
  const slot = usePhotoSlot({ key: 'kiem-' + id, bucket: 'hinh', folder: 'bql/kiem-tra', onReady: (p) => setPhoto(p.path) });
  const bad = list.filter(([k]) => v[k] === 'bad'), need = (bad.length > 0 || absent || late) && !photo && !note.trim(), full = absent || list.every(([k]) => v[k]);
  const text = `Kiểm tra xe ${c.cart} (${b?.unit ?? 'không có đơn vị'}), ${partWord(d.session!.part)} ${dow(d.session!.date)} ${dm(d.session!.date)}, lúc ${hm(now())}: ${absent ? 'vắng mặt' : bad.length ? 'chưa đạt ' + bad.map(([, t]) => t.toLowerCase()).join('; ') : 'đạt hết'}${late ? '; bán ngoài giờ' : ''}.${note ? ` Ghi chú: ${note}` : ''}`;
  const save = async () => {
    const x: Draft = { p_id: id, p_session: d.session!.id, p_cart: c.cart, p_checks: absent ? {} : v, p_note: note, p_photos: photo ? [photo] : [], p_absent: absent, p_after_hours: late };
    setBusy(true);
    try { await sendInspection(x); toast('Đã lưu phiếu'); if (bad.length || late) return onSin(late ? 'sai_gio' : KIND_OF[bad[0][0]], id); onClose(); }
    catch (e) { if (e instanceof AppError && e.code === 'NETWORK') { box.set([...box.get(), x]); toast('Đang mất mạng, phiếu tự gửi khi có mạng'); onClose(); } else showError(e); } finally { setBusy(false); }
  };
  return (
    <Sheet title={`Xe số ${c.cart}`} onClose={onClose} footer={<div className="flex gap-2"><Button look="plain" onClick={() => void copyText(text, 'Đã chép phiếu')} aria-label="Chép phiếu" title="Chép phiếu để dán nhóm BQL"><Copy size={20} aria-hidden /></Button><Button className="flex-1" disabled={!full || need} busy={busy && 'Đang lưu…'} onClick={() => void save()}>{bad.length || late ? 'Lưu và ghi lỗi' : 'Lưu phiếu'}</Button></div>}>
      <div className="space-y-4">
        {b ? <Card className="space-y-1 p-3"><b className="font-semibold">{b.unit}</b><ItemList items={b.items.map(({ name, price, unit_label }) => ({ name, price, unit_label }))} />{b.equipment.map((e, i) => <p key={i} className="text-sm">{e.label}: {e.kind === 'speaker' ? 'có mang' : e.decision === 'allowed' ? `được dùng${e.power_point ? `, ${e.power_point}` : ''}` : 'không được dùng'}</p>)}<p className="text-sm text-ink-2">Học kỳ này: {b.record.reminders + b.record.minor} nhắc nhở, {b.record.repeat + b.record.serious} vi phạm</p></Card> : <Note tone="mute">Buổi này xe không có đơn vị. Thấy có người bán thì dùng nút Bán không đăng ký.</Note>}
        {!absent && <><div className="flex items-center justify-between"><b className="font-semibold">{list.length} dòng kiểm tra</b><Button small look="plain" icon={Check} onClick={() => setV(Object.fromEntries(list.map(([k]) => [k, 'ok'])))}>Đạt hết</Button></div>
          <ul className="divide-y divide-line">{list.map(([k, t]) => <li key={k} className="flex items-center gap-2 py-2"><span className="flex-1 text-sm">{t}</span><button type="button" aria-pressed={v[k] === 'bad'} aria-label={`${t}: chưa đạt`} onClick={() => setV({ ...v, [k]: 'bad' })} className={`grid size-12 place-items-center rounded-xl border-[1.5px] ${v[k] === 'bad' ? 'border-red bg-red text-white' : 'border-line'}`}><X aria-hidden /></button><button type="button" aria-pressed={v[k] === 'ok'} aria-label={`${t}: đạt`} onClick={() => setV({ ...v, [k]: 'ok' })} className={`grid size-12 place-items-center rounded-xl border-[1.5px] ${v[k] === 'ok' ? 'border-blue bg-blue text-white' : 'border-line'}`}><Check aria-hidden /></button></li>)}</ul></>}
        <div className="flex gap-2"><Chip on={absent} onClick={() => setAbsent(!absent)}>Vắng</Chip><Chip on={late} onClick={() => setLate(!late)}>Bán ngoài giờ</Chip></div>
        {(bad.length > 0 || absent || late) && <><PhotoField slot={slot} camera label="Chụp ảnh" hint="Hướng vào gian hàng, tránh chụp rõ mặt người" />{!online && <p className="text-sm text-ink-2">Đang mất mạng: ghi chú thay cho ảnh.</p>}</>}
        <Area label="Ghi chú" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />{need && <p role="alert" className="text-note font-semibold text-bad-ink">Dòng chưa đạt cần ảnh hoặc ghi chú</p>}
        {c.inspections.length > 0 && <details><summary className="min-h-11 py-2 text-sm font-semibold">Phiếu trước trong buổi ({c.inspections.length})</summary>{c.inspections.map((i) => <div key={i.id} className="border-t border-line py-2 text-sm">{hm(i.at)}, {i.by}: {i.absent ? 'vắng' : CHECKS.filter(([k]) => i.checks[k] === 'bad').map(([, t]) => t).join('; ') || 'đạt hết'}{i.note && `. ${i.note}`}<Photos paths={i.photo_paths} alt="Ảnh kiểm tra" /></div>)}</details>}
      </div>
    </Sheet>
  );
}
/** Ghi lỗi: web đề nghị mức theo hồ sơ, người trực quyết định */
function SinSheet({ kinds, cart, kind: k0, inspection, onClose }: { kinds: ViolationKind[]; cart?: DutyCart; kind?: string; inspection?: string; onClose: () => void }) {
  const act = useAct(), list = useRpc('get_violations', {}), b = cart?.booking;
  const [kind, setKind] = useState(k0 ?? 'bang_gia'), [unit, setUnit] = useState(b?.unit_id ?? ''), [level, setLevel] = useState<Violation['level'] | null>(null), [note, setNote] = useState(''), [photo, setPhoto] = useState<string>(), [id] = useState(() => crypto.randomUUID()), [print, setPrint] = useState(false);
  const hint = useRpc('suggest_level', { p_unit: unit || null, p_kind: kind }), lv = level ?? hint.data?.level ?? 'minor', slot = usePhotoSlot({ key: 'loi-' + id, bucket: 'hinh', folder: 'bql/vi-pham', onReady: (p) => setPhoto(p.path) });
  const name = b?.unit ?? list.data?.units.find((u) => u.id === unit)?.name, label = kinds.find((x) => x.key === kind)?.label ?? '', r = hint.data?.record;
  const letter = `Kính gửi Ban Chủ nhiệm ${name ?? 'đơn vị'}, BQL Tuyến phố Thanh niên ghi nhận: ${label.toLowerCase()}${cart ? `, xe số ${cart.cart}` : ''}, lúc ${hmDay(now())}. ${note} ${lv === 'serious' ? 'Gian hàng bị đình chỉ ngay, vụ việc chuyển Trưởng BQL kết luận.' : 'Gian hàng tạm dừng trong buổi này, BQL xem xét trừ điểm thi đua.'}`;
  const alarm = `BÁO KHẨN gửi Đội Bảo vệ và Đoàn Thanh niên, Hội Sinh viên: ${label.toLowerCase()} tại Tuyến phố Thanh niên${cart ? `, xe số ${cart.cart}` : ''}${name ? `, ${name}` : ''}, lúc ${hmDay(now())}. ${note}`;
  return (
    <Sheet title={kind === 'khong_dang_ky' ? 'Bán không đăng ký' : 'Ghi lỗi'} onClose={onClose} footer={<Button wide look={lv === 'serious' ? 'danger' : 'main'} disabled={!photo && !note.trim()} busy={act.busy && 'Đang ghi…'} onClick={() => act.run(() => call('record_violation', { p_id: id, p_unit: b ? null : unit || null, p_booking: b?.id ?? null, p_kind: kind, p_level: lv, p_note: note, p_photos: photo ? [photo] : [], p_inspection: inspection }), () => { toast('Đã ghi và báo đơn vị'); onClose(); })}>{lv === 'serious' ? 'Đình chỉ và báo Trưởng BQL' : lv === 'repeat' && b ? 'Ghi và tạm dừng gian hàng' : 'Ghi nhận'}</Button>}>
      <div className="space-y-4">
        <Select label="Lỗi" value={kind} onChange={(e) => { setKind(e.target.value); setLevel(null); }}>{kinds.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select>
        {b ? <p className="font-semibold">Xe số {cart!.cart}: {b.unit}</p> : <Select label="Đơn vị, nếu biết" value={unit} onChange={(e) => { setUnit(e.target.value); setLevel(null); }}><option value="">Chưa biết</option>{list.data?.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>}
        {r && r.last && <Note tone="mute">Học kỳ này đã bị nhắc {r.minor + r.repeat} lần, gần nhất: {kinds.find((x) => x.key === r.last!.kind)?.label.toLowerCase()}, {dm(r.last.at)}.</Note>}
        <Choice label={`Mức xử lý (web đề nghị: ${LEVEL_NAME[hint.data?.level ?? 'minor'].toLowerCase()})`} value={lv} options={[['minor', 'Nhẹ, nhắc tại chỗ'], ['repeat', 'Tái diễn, lập biên bản'], ['serious', 'Nghiêm trọng']]} onChange={setLevel} />
        <PhotoField slot={slot} camera label="Chụp ảnh" hint="Tránh chụp rõ mặt người" /><Area label="Mô tả" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        {lv !== 'minor' && <div className="grid gap-2"><Button small look="plain" icon={Printer} onClick={() => setPrint(true)}>Biên bản A4 điền sẵn</Button><Button small look="plain" icon={Copy} onClick={() => void copyText(letter)}>Chép tin gửi Ban Chủ nhiệm đơn vị</Button>{lv === 'serious' && <Button small look="plain" icon={Copy} onClick={() => void copyText(alarm)}>Chép tin báo Đội Bảo vệ, Đoàn và Hội</Button>}</div>}
      </div>
      {print && <Minutes name={name} label={label} cart={cart?.cart} note={note} onClose={() => setPrint(false)} />}
    </Sheet>
  );
}
function Minutes({ name, label, cart, note, onClose }: { name?: string; label: string; cart?: number; note: string; onClose: () => void }) {
  useEffect(() => { document.body.classList.add('printing'); const d = document.querySelector<HTMLDialogElement>('dialog.sheet[open]'); d?.classList.add('print:hidden'); return () => document.body.classList.remove('printing'); }, []);
  const dots = '……………………………………………';
  return createPortal(<dialog ref={(e) => { if (e && !e.open) e.showModal(); }} onCancel={onClose} className="m-0 h-full max-h-none w-full max-w-none overflow-auto bg-mute p-3 print:bg-card print:p-0"><style>{'@page { size: A4 portrait; margin: 18mm }'}</style>
    <div className="mb-3 flex justify-end gap-2 print:hidden"><Button small icon={Printer} onClick={() => window.print()}>In</Button><Button small look="plain" onClick={onClose}>Đóng</Button></div>
    <article className="mx-auto max-w-[180mm] space-y-4 bg-card p-8 leading-relaxed print:p-0"><p className="text-center font-semibold">BAN QUẢN LÝ TUYẾN PHỐ THANH NIÊN<br />TRƯỜNG ĐẠI HỌC Y DƯỢC CẦN THƠ</p><h1 className="text-center text-title font-extrabold">BIÊN BẢN GHI NHẬN VI PHẠM</h1><p>Hôm nay, lúc {hmDay(now())}, tại Tuyến phố Thanh niên, chúng tôi gồm:</p><p>1. Đại diện Ban Quản lý: {dots}<br />2. Đại diện đơn vị {name ?? dots}: {dots}</p><p>Ghi nhận gian hàng {cart ? `xe số ${cart}` : dots} có hành vi: <b>{label}</b>.</p><p>Mô tả: {note || dots + dots + dots}</p><p>Hình thức xử lý theo Điều 12 Nội quy chung: {dots + dots}</p><p>Ý kiến của đơn vị: {dots + dots + dots}</p><p>Biên bản lập thành 02 bản, mỗi bên giữ 01 bản.</p><div className="grid grid-cols-2 gap-8 pt-4 pb-24 text-center"><p><b>Đại diện đơn vị</b><br />(Ký, ghi rõ họ tên)</p><p><b>Đại diện Ban Quản lý</b><br />(Ký, ghi rõ họ tên)</p></div></article></dialog>, document.body);
}

function Violations() {
  const q = useRpc('get_violations', {}), can = useCan(), act = useAct(), [open, setOpen] = useState<Violation | null>(null);
  return (
    <Load q={q} rows={4}>{(d) => <>
      {d.bans.length > 0 && <section><H2>Đang bị cấm đăng ký</H2><div className="grid gap-2 lg:grid-cols-2">{d.bans.map((b) => <Card key={b.id} className="flex items-center gap-3 p-3"><Ban size={22} aria-hidden className="text-red" /><div className="flex-1"><b className="font-semibold">{b.unit}</b><p className="text-sm text-ink-2">Từ tuần {b.from} {b.to ? `tới hết tuần ${b.to}` : ', không thời hạn'}. {b.reason}</p></div>{can('head') && <Button small look="plain" busy={act.busy && '…'} onClick={() => act.run(() => call('lift_ban', { p_ban: b.id }), 'Đã gỡ cấm')}>Gỡ cấm</Button>}</Card>)}</div></section>}
      <section><H2>Ghi nhận</H2>{d.rows.length ? <Card className="divide-y divide-line py-1">{d.rows.map((v) => <button key={v.id} type="button" onClick={() => setOpen(v)} className="block w-full py-3 text-left"><span className="flex flex-wrap items-center gap-2"><b className={`min-w-56 flex-1 font-semibold ${v.status === 'withdrawn' ? 'line-through' : ''}`}>{v.label}: {v.unit ?? 'chưa rõ đơn vị'}</b><Badge tone={violationTone(v)}>{LEVEL_NAME[v.level]}</Badge>{v.status === 'open' && (v.level === 'serious' || v.unit_reply) && <Badge tone="warn">Chờ kết luận</Badge>}</span><span className="text-sm text-ink-2">{[v.slot, hmDay(v.created_at), v.fixed_at && 'đã khắc phục', v.unit_reply && 'có giải trình'].filter(Boolean).join(', ')}</span></button>)}</Card> : <Empty title="Chưa có ghi nhận nào" />}</section>
      {open && <Detail v={open} max={d.max_ban_rounds} onClose={() => setOpen(null)} />}
    </>}</Load>
  );
}
function Detail({ v, max, onClose }: { v: Violation; max: number; onClose: () => void }) {
  const can = useCan(), act = useAct(), head = can('head'), [text, setText] = useState(''), [ban, setBan] = useState(false), [rounds, setRounds] = useState<string>('1'), [left, setLeft] = useState<AffectedSlot[] | null>(null), [level, setLevel] = useState(v.level);
  if (left) return <Sheet title="Đã cấm đăng ký" onClose={onClose}>{left.length ? <><p className="mb-3">Đơn vị còn các lượt chưa bán. Web không tự hủy, bạn quyết định từng lượt:</p>{left.map((x) => <LeftSlot key={x.booking_id} x={x} />)}</> : <p>Đơn vị không còn lượt nào chưa bán.</p>}</Sheet>;
  return (
    <Sheet title={v.label} onClose={onClose} footer={head && v.status !== 'withdrawn' ? (ban ? <Button wide look="danger" disabled={text.trim().length < 3} busy={act.busy && 'Đang lưu…'} onClick={() => act.run(async () => { const r = await call('ban_unit', { p_unit: v.unit_id, p_rounds: rounds === '0' ? null : Number(rounds), p_reason: text, p_violation: v.id }); await call('conclude_violation', { p_id: v.id, p_status: 'final', p_level: level, p_conclusion: text }); return r; }, (r) => setLeft(r.left))}>Cấm đăng ký {rounds === '0' ? 'không thời hạn' : `${rounds} đợt`}</Button> : <div className="flex gap-2"><Button look="plain" className="flex-1 px-2 text-sm" disabled={text.trim().length < 3} busy={act.busy && '…'} onClick={() => act.run(() => call('conclude_violation', { p_id: v.id, p_status: 'withdrawn', p_conclusion: text }), onClose)}>Bỏ ghi nhận</Button><Button className="flex-1 px-2 text-sm" disabled={text.trim().length < 3} busy={act.busy && '…'} onClick={() => act.run(() => call('conclude_violation', { p_id: v.id, p_status: 'final', p_level: level, p_conclusion: text }), onClose)}>Chốt kết luận</Button></div>) : undefined}>
      <div className="space-y-3"><p className="flex flex-wrap items-center gap-2"><b className="flex-1 font-semibold">{v.unit ?? 'Chưa rõ đơn vị'}</b><Badge tone={violationTone(v)}>{LEVEL_NAME[v.level]}</Badge></p><p className="text-sm text-ink-2">{[v.slot, hmDay(v.created_at)].filter(Boolean).join(', ')}</p>{v.note && <p>{v.note}</p>}<Photos paths={v.photo_paths} alt="Ảnh vi phạm" />{v.unit_reply && <Note tone="wait">Đơn vị giải trình: {v.unit_reply}</Note>}{v.conclusion && <Note tone="ok">Kết luận: {v.conclusion}</Note>}
        {!v.fixed_at && ['minor', 'repeat'].includes(v.level) && <Button small wide look="plain" icon={Check} busy={act.busy && '…'} onClick={() => act.run(() => call('fix_violation', { p_id: v.id }), onClose)}>Đã khắc phục</Button>}
        {v.booking_id && head && v.level !== 'minor' && v.status === 'open' && <Button small wide look="plain" busy={act.busy && '…'} onClick={() => act.run(() => call('resume_booking', { p_booking: v.booking_id }), 'Đã cho bán lại')}>Cho gian hàng bán lại</Button>}
        {head && v.status !== 'withdrawn' && <><Select label="Mức" value={level} onChange={(e) => setLevel(e.target.value as Violation['level'])}>{Object.entries(LEVEL_NAME).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select><Area label={ban ? 'Lý do cấm (đơn vị đọc được)' : 'Kết luận của Trưởng BQL'} value={text} onChange={(e) => setText(e.target.value)} />{v.unit_id && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={ban} onChange={(e) => setBan(e.target.checked)} className="size-5 accent-[var(--red)]" />Cấm đăng ký</label>}{ban && <Choice label="Mấy đợt? Một đợt là một tuần có mở đăng ký" value={rounds} options={[...Array.from({ length: max }, (_, i) => [String(i + 1), `${i + 1} đợt`] as [string, string]), ['0', 'Không thời hạn']]} onChange={setRounds} />}</>}</div>
    </Sheet>
  );
}
function LeftSlot({ x }: { x: AffectedSlot }) {
  const act = useAct(), [done, setDone] = useState(false), [refund, setRefund] = useState('0');
  return <Card className="mb-2 space-y-2 p-3"><b className="font-semibold">{x.slot}</b>{done ? <p className="text-sm text-ok-ink">Đã hủy</p> : <div className="flex items-end gap-2"><div className="flex-1"><Input label="Hoàn phí" inputMode="numeric" className="num" value={vnd(Number(refund) || 0)} onChange={(e) => setRefund(e.target.value.replace(/\D/g, ''))} /></div><Button small look="danger" busy={act.busy && '…'} onClick={() => act.run(() => call('head_cancel_booking', { p_booking: x.booking_id, p_refund: Number(refund) || 0, p_reason: 'Đơn vị bị cấm đăng ký' }), () => setDone(true))}>Hủy lượt</Button></div>}<p className="text-note text-ink-2">Không bấm gì thì đơn vị vẫn bán lượt này.</p></Card>;
}
