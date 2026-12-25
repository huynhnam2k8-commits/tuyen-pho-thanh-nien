import { FileUp, Plus, QrCode, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Load, qc, useAct, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { AppError, errorText } from '../../data/errors';
import { usePhotoSlot } from '../../data/photo';
import { backend, call } from '../../data/repository';
import type { DocKind, SettingsPage, Violation, Week } from '../../data/types';
import { vnd } from '../../domain/money';
import { BANKS, vietQrPayload } from '../../domain/vietqr';
import { dm, fromLocalInput, hmDay, toLocalInput } from '../../domain/time';
import { weekPhase } from '../../domain/week';
import { Area, Badge, Button, Card, Chip, Choice, H2, Input, Note, Rows, Screen, Select, Sheet, Tick, toast } from '../../ui/kit';
import { LEVEL_NAME, PhotoField, PhotoView, RemoveX } from '../chung/chung';
import { Qr } from '../dang-ky/qr';
import { FIELDS, GROUPS } from './fields';
import { useCan, useParam } from './Shell';

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export function Settings() {
  const start = useParam('nhom'), can = useCan(), admin = can('admin'), q = useRpc('get_settings', undefined, { staleTime: 0 }), groups = GROUPS.filter(([k]) => admin || k === 'tuan'), [tab, setTab] = useState(groups.some(([k]) => k === start) ? start! : groups[0][0]);
  return (
    <Screen wide title="Thiết lập">
      <div className="lg:grid lg:grid-cols-[220px_1fr] lg:items-start lg:gap-6">
        <nav aria-label="Nhóm thiết lập" className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 lg:sticky lg:top-0 lg:mx-0 lg:mb-0 lg:flex-col lg:px-0">{groups.map(([k, t]) => <Chip key={k} on={tab === k} onClick={() => setTab(k)} className="lg:text-left">{t}</Chip>)}</nav>
        <Load q={q} rows={5}>{(d) => <div key={tab} className="max-w-3xl space-y-6">
          {GROUPS.map(([k, , keys]) => k === tab && keys.length > 0 && <Fields key={k} d={d} keys={keys} />)}
          {tab === 'lich' && <p className="text-sm text-ink-2">Chỉnh giờ, mở thứ Bảy hoặc bỏ qua riêng một tuần thì vào <button type="button" className="font-semibold text-blue-deep underline" onClick={() => setTab('tuan')}>Riêng từng tuần</button>.</p>}
          {tab === 'tuan' && <Weeks weeks={d.weeks} />}
          {tab === 'hang' && <><Categories d={d} /><Words d={d} /></>}
          {tab === 'ban' && <ReturnPhoto d={d} />}
          {tab === 'vi-pham' && <Kinds d={d} />}
          {tab === 'nguoi-mua' && <p className="text-sm text-ink-2">Ngày đầu và cuối học kỳ khai ở trang <Link className="font-semibold text-blue-deep underline" to="/bql/nguoi-mua">Người mua</Link>.</p>}
          {tab === 'van-ban' && <Documents d={d} />}
          {tab === 'mau-tin' && <Templates d={d} />}
          {tab === 'tai-khoan' && <Account d={d} />}
        </div>}</Load>
      </div>
    </Screen>
  );
}
/** Lưu nhiều ô một lần. Tuần đang mở không đổi theo, trừ khi quản trị chọn đích danh. */
function useSaveSettings(d: SettingsPage) {
  const act = useAct(), [bad, setBad] = useState<{ field: string; text: string } | null>(null), t = now();
  const live = [...d.weeks].reverse().find((w) => Date.parse(w.open_at) <= t && !['done', 'skipped'].includes(weekPhase(w, t))), next = d.weeks.find((w) => Date.parse(w.open_at) > t);
  const save = (p: Record<string, unknown>, week: string | null, done?: () => void) => act.run(async () => {
    try { await call('update_settings', { p, p_apply_week: week }); setBad(null); } catch (e) { if (e instanceof AppError && ['BAD_ORDER', 'TRANSFER_TOO_LONG'].includes(e.code)) setBad({ field: e.detail.field ?? 'transfer_prefix', text: errorText(e) }); throw e; }
    void qc.invalidateQueries();
  }, () => { toast('Đã lưu'); done?.(); });
  return { save, bad, live, next, busy: act.busy };
}
/** Lưu xong chỉ bỏ những ô đã gửi, giữ ô gõ thêm trong lúc chờ máy chủ */
const unsent = (sent: Record<string, any>) => (o: Record<string, any>) => Object.fromEntries(Object.entries(o).filter(([k, x]) => x !== sent[k]));
function Fields({ d, keys }: { d: SettingsPage; keys: string[] }) {
  const { save, bad, live, next, busy } = useSaveSettings(d), s = d.settings as Record<string, any>, [v, setV] = useState<Record<string, any>>({}), [also, setAlso] = useState(false);
  const get = (k: string) => (k in v ? v[k] : s[k]), changed = keys.filter((k) => k in v && !same(v[k], s[k])), byWeek = changed.some((k) => FIELDS[k].week);
  const say = (k: string, x: any) => { const f = FIELDS[k]; return x === null || x === '' ? f.empty ?? 'để trống' : f.type === 'time' ? String(x).slice(0, 5) : f.type === 'money' ? vnd(x) : f.type === 'bool' ? (x ? 'bật' : 'tắt') : f.type === 'choice' ? f.options!.find(([o]) => o === x)?.[1] : f.type === 'lines' ? `${x.length} dòng có sẵn` : `${x}${f.unit ? ' ' + f.unit : ''}`; };
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(Object.fromEntries(changed.map((k) => [k, v[k]])), byWeek && also && live ? live.id : null, () => { setV(unsent(v)); setAlso(false); }); }}>
      <div className="grid items-start gap-x-6 gap-y-5 sm:grid-cols-2">{keys.map((k) => { const f = FIELDS[k], x = get(k), set = (y: unknown) => setV((o) => ({ ...o, [k]: y })), err = bad?.field === k && bad.text; return (
        <div key={k} className={f.type === 'lines' || f.type === 'choice' ? 'sm:col-span-2' : ''}>
          {f.type === 'bool' ? <Tick checked={!!x} onChange={(e) => set(e.target.checked)}><b className="font-semibold">{f.label}</b>{f.hint && <span className="block text-note text-ink-2">{f.hint}</span>}</Tick>
            : f.type === 'choice' ? <Choice label={f.label} value={x} options={f.options!} onChange={set} />
            : f.type === 'lines' ? <Area label={f.label} hint={f.hint} rows={Math.max(3, (x as string[]).length + 1)} defaultValue={(x as string[]).join('\n')} key={k in v ? 'v' : JSON.stringify(s[k])} onChange={(e) => set(lines(e.target.value))} />
            : f.type === 'money' ? <Input label={f.label} hint={f.hint} error={err} inputMode="numeric" className="num" value={vnd(x)} onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')))} />
            : f.type === 'time' ? <Input label={f.label} hint={f.hint} error={err} type="time" className="num" required value={String(x).slice(0, 5)} onChange={(e) => set(e.target.value)} />
            : f.type === 'int' ? <Input label={`${f.label}${f.unit ? ` (${f.unit})` : ''}`} hint={f.hint} error={err} type="number" inputMode="numeric" min={f.min} max={f.max} required={!f.empty} placeholder={f.empty} className="num" value={x ?? ''} onChange={(e) => set(e.target.value === '' ? null : Number(e.target.value))} />
            : <Input label={f.label} hint={f.hint} error={err} placeholder={f.empty} value={x ?? ''} onChange={(e) => set((k === 'transfer_prefix' ? e.target.value.toUpperCase() : e.target.value) || null)} />}
          {!same(f.type === 'time' ? String(x).slice(0, 5) : x, f.type === 'time' ? String(d.defaults[k]).slice(0, 5) : d.defaults[k]) && <button type="button" onClick={() => set(d.defaults[k] ?? null)} className="mt-1 flex min-h-8 items-center gap-1.5 text-note font-semibold text-blue-deep"><RotateCcw size={14} aria-hidden />Về giá trị ban đầu: {say(k, d.defaults[k] ?? null)}</button>}
        </div>); })}</div>
      {keys.includes('transfer_prefix') && <TransferSample d={d} prefix={get('transfer_prefix')} sep={get('transfer_sep')} />}
      {changed.length > 0 && <Card className="space-y-2">{byWeek && <><p>{next ? <>Áp dụng từ <b>tuần {next.week_no}</b>. Tuần đang mở giữ nguyên.</> : 'Áp dụng cho các tuần sau.'}</p>{live && <Tick checked={also} onChange={(e) => setAlso(e.target.checked)}>Áp dụng cả <b>tuần {live.week_no}</b>, các đơn vị nhận thông báo ngay</Tick>}</>}<Button type="submit" wide look={also ? 'danger' : 'main'} busy={busy && 'Đang lưu…'}>{also && live ? `Lưu và đổi luôn tuần ${live.week_no}` : 'Lưu'}</Button></Card>}
    </form>
  );
}
function TransferSample({ d, prefix, sep }: { d: SettingsPage; prefix: string | null; sep: string }) {
  const n = (prefix ?? '').length + 1 + d.longest_code + 1 + 5 + 1 + 4;
  return <Note tone={n > 25 ? 'bad' : 'wait'}>Ví dụ: <b className="num">{[prefix, 'SONGHAU', 'CHIEU', '2812'].join(sep)}</b>. Với tên viết tắt dài nhất đang có, nội dung dài {n}/25 ký tự.</Note>;
}
const MARKS = [['open_at', 'Mở đăng ký'], ['close_at', 'Đóng đăng ký'], ['review_by', 'Hạn duyệt'], ['publish_at', 'Công bố'], ['complaint_until', 'Hết hạn khiếu nại'], ['extra_open_at', 'Mở bổ sung']] as const;
function Weeks({ weeks }: { weeks: Week[] }) {
  const [open, setOpen] = useState<Week | null>(null), t = now();
  return <><p className="text-ink-2">Chỉnh ở đây chỉ đổi đúng tuần đó. Đơn vị nhận thông báo khi giờ mở, giờ đóng hoặc việc bỏ qua tuần thay đổi.</p><Card className="divide-y divide-line py-1">{weeks.filter((w) => weekPhase(w, t) !== 'done').map((w) => <button key={w.id} type="button" onClick={() => setOpen(w)} className="flex min-h-14 w-full flex-wrap items-center gap-2 py-2.5 text-left"><span className="min-w-52 flex-1"><b className="font-semibold">Tuần {w.week_no}, từ {dm(w.starts_on)}</b><span className="num block text-sm text-ink-2">Đăng ký {hmDay(w.open_at)} đến {hmDay(w.close_at)}</span></span>{w.saturday && <Badge tone="wait">Có thứ Bảy</Badge>}{w.skipped && <Badge tone="mute">Bỏ qua</Badge>}</button>)}</Card>{open && <WeekSheet w={open} onClose={() => setOpen(null)} />}</>;
}
function WeekSheet({ w, onClose }: { w: Week; onClose: () => void }) {
  const act = useAct(), [f, setF] = useState<Record<string, string>>(Object.fromEntries(MARKS.map(([k]) => [k, toLocalInput(w[k])]))), [sat, setSat] = useState(w.saturday), [skip, setSkip] = useState(w.skipped);
  const p = { ...Object.fromEntries(MARKS.filter(([k]) => f[k] && f[k] !== toLocalInput(w[k])).map(([k]) => [k, fromLocalInput(f[k])])), ...(sat !== w.saturday && { saturday: sat }), ...(skip !== w.skipped && { skipped: skip }) };
  return <Sheet title={`Tuần ${w.week_no}`} onClose={onClose} footer={<Button wide disabled={!Object.keys(p).length} busy={act.busy && 'Đang lưu…'} onClick={() => act.run(() => call('update_week', { p_week: w.id, p }), () => { toast(`Đã đổi tuần ${w.week_no}`); onClose(); })}>Lưu riêng tuần {w.week_no}</Button>}><div className="space-y-4">{!w.published && <Tick checked={skip} onChange={(e) => setSkip(e.target.checked)}><b className="font-semibold">Bỏ qua tuần này</b><span className="block text-note text-ink-2">Nghỉ Tết, nghỉ hè. Không mở đăng ký, không tính là một đợt cấm</span></Tick>}<Tick checked={sat} onChange={(e) => setSat(e.target.checked)}><b className="font-semibold">Bán cả thứ Bảy</b></Tick>{MARKS.map(([k, t]) => <Input key={k} label={t} type="datetime-local" className="num" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}</div></Sheet>;
}
function Categories({ d }: { d: SettingsPage }) {
  const act = useAct(), [rows, setRows] = useState(d.categories), set = (i: number, x: object) => setRows((r) => r.map((y, j) => (j === i ? { ...y, ...x } : y)));
  return <section><H2>Nhóm hàng</H2><Card className="space-y-3">{rows.map((c, i) => <div key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1"><div className="min-w-48 flex-1"><Input label={`Nhóm ${i + 1}`} hideLabel value={c.name} maxLength={40} onChange={(e) => set(i, { name: e.target.value })} /></div><Tick checked={c.is_food} onChange={(e) => set(i, { is_food: e.target.checked })}>Thực phẩm</Tick><Tick checked={c.needs_review} onChange={(e) => set(i, { needs_review: e.target.checked })}>Xem kỹ hơn</Tick>{rows.length > 1 && <RemoveX label={`Bỏ nhóm ${c.name}`} onClick={() => setRows(rows.filter((_, j) => j !== i))} />}</div>)}<div className="flex gap-2"><Button small look="plain" icon={Plus} onClick={() => setRows([...rows, { name: '', is_food: false, needs_review: false, sort: rows.length + 1 }])}>Thêm nhóm</Button><Button small disabled={same(rows, d.categories) || rows.some((r) => !r.name.trim())} busy={act.busy && 'Đang lưu…'} onClick={() => act.run(() => call('save_lists', { p_categories: rows.map((r, i) => ({ ...r, sort: i + 1 })) }), 'Đã lưu nhóm hàng')}>Lưu nhóm hàng</Button></div></Card></section>;
}
/** Từ gợi tới hàng cấm, gắn với gạch đầu dòng ở Điều 4 khoản 2 của Nội quy */
function Words({ d }: { d: SettingsPage }) {
  const act = useAct(), text = [...new Set(d.words.map((w) => w.rule_line))].map((n) => `${n}: ${d.words.filter((w) => w.rule_line === n).map((w) => w.word).join(', ')}`).join('\n'), [v, setV] = useState(text);
  const rows = v.split('\n').flatMap((l) => { const m = l.match(/^\s*(\d+)\s*:\s*(.+)$/); return m ? m[2].split(',').map((w) => ({ word: w.trim(), rule_line: Number(m[1]) })).filter((x) => x.word.length > 1) : []; }), odd = v.split('\n').filter((l) => l.trim() && !/^\s*\d+\s*:\s*\S/.test(l));
  return <section><H2>Từ cảnh báo hàng cấm</H2><Card className="space-y-3"><Area label="Mỗi dòng: số thứ tự gạch đầu dòng trong Điều 4 khoản 2, dấu hai chấm, rồi các từ" rows={12} value={v} onChange={(e) => setV(e.target.value)} error={odd.length > 0 && `Dòng chưa đúng: ${odd[0]}`} hint={`${rows.length} từ. Web chỉ cảnh báo, không tự chặn món.`} /><Button small disabled={v === text || odd.length > 0 || !rows.length} busy={act.busy && 'Đang lưu…'} onClick={() => act.run(() => call('save_lists', { p_words: rows }), 'Đã lưu danh sách từ')}>Lưu danh sách từ</Button></Card></section>;
}
function ReturnPhoto({ d }: { d: SettingsPage }) {
  const { save } = useSaveSettings(d), old = d.settings.return_photo_path as string | null, slot = usePhotoSlot({ key: 'anh-mau-tra-xe', bucket: 'hinh', folder: 'bql/mau', onReady: (p) => void save({ return_photo_path: p.path }, null) });
  return <section><H2>Ảnh mẫu trả xe đúng chỗ</H2><div className="flex items-start gap-4">{old && <PhotoView path={old} alt="Ảnh mẫu trả xe" className="size-32" />}<div className="flex-1"><PhotoField slot={slot} label={old ? 'Thay ảnh mẫu' : 'Chọn ảnh mẫu'} hint="Đơn vị và BQL nhìn ảnh này để so khi trả xe" /></div></div></section>;
}
interface Kind { key: string; label: string; level: Violation['level'] }
function Kinds({ d }: { d: SettingsPage }) {
  const { save, busy } = useSaveSettings(d), old = d.settings.violation_kinds as Kind[], [rows, setRows] = useState(old), set = (i: number, x: object) => setRows((r) => r.map((y, j) => (j === i ? { ...y, ...x } : y)));
  return <section><H2>Danh sách lỗi và mức điền sẵn</H2><Card className="space-y-3"><p className="text-sm text-ink-2">Người trực đổi được mức khi ghi. Lần 2 đếm trong một học kỳ, lỗi bất kỳ.</p>{rows.map((k, i) => <div key={k.key} className="flex flex-wrap items-center gap-2"><div className="min-w-52 flex-1"><Input label={`Lỗi ${i + 1}`} hideLabel value={k.label} maxLength={80} onChange={(e) => set(i, { label: e.target.value })} /></div><div className="w-40"><Select label={`Mức của lỗi ${i + 1}`} hideLabel value={k.level} onChange={(e) => set(i, { level: e.target.value })}>{Object.entries(LEVEL_NAME).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select></div>{k.key.startsWith('them_') ? <RemoveX label={`Bỏ ${k.label}`} onClick={() => setRows(rows.filter((_, j) => j !== i))} /> : <span className="w-11" />}</div>)}<div className="flex gap-2"><Button small look="plain" icon={Plus} onClick={() => setRows([...rows, { key: 'them_' + crypto.randomUUID().slice(0, 8), label: '', level: 'minor' }])}>Thêm lỗi</Button><Button small disabled={same(rows, old) || rows.some((r) => !r.label.trim())} busy={busy && 'Đang lưu…'} onClick={() => void save({ violation_kinds: rows }, null)}>Lưu danh sách lỗi</Button></div></Card></section>;
}
const DOCS: [DocKind, string][] = [['noi_quy', 'Nội quy chung'], ['quy_trinh_dang_ky', 'Quy trình đăng ký gian hàng'], ['quy_trinh_gian_hang', 'Quy trình tổ chức gian hàng'], ['quyen_rieng_tu', 'Quyền riêng tư']];
function Documents({ d }: { d: SettingsPage }) {
  const [edit, setEdit] = useState<DocKind | null>(null), [who, setWho] = useState<string | null>(null);
  return <><p className="text-ink-2">Bản mới thay bản đang hiện ngay khi đăng, bản cũ giữ lại trong danh sách. Văn bản chỉ công khai sau khi bạn đăng ở đây.</p>{DOCS.map(([kind, name]) => { const rows = d.documents.filter((x) => x.kind === kind), cur = rows.find((x) => x.status !== 'retired'); return (
    <Card key={kind} className="space-y-2"><div className="flex items-center gap-2"><b className="flex-1 text-lg font-semibold">{name}</b>{cur ? <Badge tone={cur.status === 'signed' ? 'ok' : 'warn'}>{cur.status === 'signed' ? `Đã ký, số ${cur.doc_no}` : 'Bản nháp, chưa ký'}</Badge> : <Badge tone="mute">Chưa đăng</Badge>}</div>
      {rows.map((x) => <p key={x.id} className="flex flex-wrap items-center gap-x-3 text-sm text-ink-2">Bản {x.version}{x.signed_on && `, ký ${dm(x.signed_on)}/${x.signed_on.slice(0, 4)}`}{x.status === 'retired' && ', đã thay'}{(x.requires_accept || x.accepted > 0) && <button type="button" className="min-h-8 font-semibold text-blue-deep underline" onClick={() => setWho(x.id)}>{x.accepted} đơn vị đã đồng ý</button>}</p>)}
      <Button small look="plain" onClick={() => setEdit(kind)}>Đăng bản mới</Button></Card>); })}{edit && <DocSheet kind={edit} name={DOCS.find(([k]) => k === edit)![1]} onClose={() => setEdit(null)} />}{who && <Accepted id={who} onClose={() => setWho(null)} />}</>;
}
function Accepted({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useRpc('get_acceptances', { p_document: id });
  return <Sheet title="Đơn vị đã đồng ý" onClose={onClose}><Load q={q}>{(rows) => <Rows items={rows.map((r) => [r.unit, hmDay(r.at)])} />}</Load></Sheet>;
}
function DocSheet({ kind, name, onClose }: { kind: DocKind; name: string; onClose: () => void }) {
  const act = useAct(), old = useRpc('get_document', { p_kind: kind }), [body, setBody] = useState<string | null>(null), [f, setF] = useState({ status: 'draft' as 'draft' | 'signed', no: '', on: '', from: '', accept: false }), text = body ?? old.data?.body_md ?? '';
  return (
    <Sheet title={`Bản mới: ${name}`} onClose={onClose} footer={<Button wide disabled={text.trim().length < 20 || (f.status === 'signed' && (!f.no.trim() || !f.on))} busy={act.busy && 'Đang đăng…'} onClick={() => act.run(() => call('publish_document', { p_kind: kind, p_status: f.status, p_body: text, p_doc_no: f.no || null, p_signed_on: f.on || null, p_effective: f.from || null, p_requires_accept: f.accept }), () => { toast('Đã đăng bản mới'); onClose(); })}>Đăng, thay bản đang hiện</Button>}>
      <div className="space-y-4"><Choice label="Tình trạng" value={f.status} options={[['draft', 'Bản nháp, chưa ký'], ['signed', 'Đã ký']]} onChange={(status) => setF({ ...f, status })} />
        {f.status === 'signed' && <><Input label="Số hiệu" value={f.no} maxLength={60} onChange={(e) => setF({ ...f, no: e.target.value })} /><div className="grid grid-cols-2 gap-3"><Input label="Ngày ký" type="date" value={f.on} onChange={(e) => setF({ ...f, on: e.target.value })} /><Input label="Có hiệu lực từ" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>{kind === 'noi_quy' && <Tick checked={f.accept} onChange={(e) => setF({ ...f, accept: e.target.checked })}>Đơn vị phải tick đồng ý khi gửi đơn lần đầu với bản này</Tick>}</>}
        <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-btn border-2 border-dashed border-blue font-semibold focus-within:outline-3 focus-within:outline-blue"><FileUp size={20} aria-hidden /><input type="file" accept=".md,.txt,text/plain,text/markdown" className="sr-only" onChange={(e) => { void e.target.files?.[0]?.text().then(setBody); e.target.value = ''; }} />Lấy từ tệp .md hoặc .txt</label>
        <Area label="Nội dung" rows={16} value={text} onChange={(e) => setBody(e.target.value)} hint="**Điều 1. …** một mình một dòng là tiêu đề, dấu - là gạch đầu dòng, **chữ đậm**" /></div>
    </Sheet>
  );
}
function Templates({ d }: { d: SettingsPage }) {
  const act = useAct(), [v, setV] = useState<Record<string, string>>({}), dirty = d.templates.filter((t) => t.key in v && v[t.key] !== t.body);
  return <><p className="text-ink-2">Chữ trong ngoặc nhọn như {'{tuan}'} tự điền từ dữ liệu khi soạn tin. Đừng đổi tên chữ trong ngoặc.</p>{d.templates.map((t) => { const words = [...new Set(t.body.match(/\{\w+\}/g) ?? [])], odd = (v[t.key]?.match(/\{\w+\}/g) ?? []).filter((x) => !words.includes(x)); return <Area key={t.key} label={t.title} rows={5} value={v[t.key] ?? t.body} maxLength={4000} onChange={(e) => setV((o) => ({ ...o, [t.key]: e.target.value }))} hint={`Dùng được: ${words.join(' ')}`} error={odd.length > 0 && `Web không hiểu ${odd.join(' ')}`} />; })}<Button wide disabled={!dirty.length} busy={act.busy && 'Đang lưu…'} onClick={() => act.run(() => call('save_lists', { p_templates: dirty.map((t) => ({ key: t.key, body: v[t.key] })) }), () => { toast('Đã lưu mẫu tin'); setV(unsent(v)); })}>Lưu mẫu tin</Button></>;
}
/** Chỗ nhạy cảm nhất: quét thử, nhập lại mật khẩu và mã hai lớp, mọi người BQL đều được báo */
function Account({ d }: { d: SettingsPage }) {
  const act = useAct(), a = d.account, [f, setF] = useState({ bin: '', no: '', name: '' }), [test, setTest] = useState(''), [ok, setOk] = useState(''), [pw, setPw] = useState(''), [code, setCode] = useState('');
  // Sửa ngân hàng hay số tài khoản sau khi quét thử thì phải quét thử lại
  const key = f.bin + ' ' + f.no, ready = f.bin && /^[0-9A-Za-z]{4,19}$/.test(f.no) && f.name.trim().length > 1;
  const save = () => act.run(async () => { await (await backend()).reauth(pw, code); await call('set_payment_account', { p_bin: f.bin, p_no: f.no, p_name: f.name, p_tested: true }); }, () => { toast('Đã đổi tài khoản nhận phí, mọi người BQL đã được báo'); setF({ bin: '', no: '', name: '' }); setTest(''); setPw(''); setCode(''); });
  return (
    <div className="space-y-5">
      {a ? <Card><Rows items={[['Ngân hàng', BANKS[a.bin] ?? a.bin], ['Số tài khoản', <span key="n" className="num">…{a.no.slice(-4)}</span>], ['Tên chủ tài khoản', a.name], ['Dùng từ', hmDay(a.at)]]} /></Card> : <Note tone="bad">Chưa có tài khoản nhận phí nên các đơn vị chưa đăng ký được.</Note>}
      {!!d.paying?.length && <Note><b>{d.paying.length} đơn đang chờ chuyển khoản</b> sẽ phải lấy mã QR mới nếu bạn đổi bây giờ, web tự báo họ: {d.paying.map((o) => `${o.unit} (${o.code})`).join('; ')}</Note>}
      <Card className="space-y-4"><H2>{a ? 'Đổi sang tài khoản khác' : 'Khai tài khoản nhận phí'}</H2>
        <Select label="Ngân hàng" value={f.bin} onChange={(e) => setF({ ...f, bin: e.target.value })}><option value="">Chọn ngân hàng</option>{Object.entries(BANKS).sort((x, y) => x[1].localeCompare(y[1])).map(([bin, name]) => <option key={bin} value={bin}>{name}</option>)}</Select>
        <Input label="Số tài khoản" className="num" autoComplete="off" value={f.no} maxLength={19} onChange={(e) => setF({ ...f, no: e.target.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase() })} />
        <Input label="Tên chủ tài khoản, viết hoa không dấu" autoComplete="off" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value.toUpperCase() })} />
        {!ready || test !== key ? <Button wide look="plain" icon={QrCode} disabled={!ready} onClick={() => setTest(key)}>Tạo mã thử</Button> : <><Qr text={vietQrPayload(f.bin, f.no, 1000, 'QUET THU')} label="Mã thử tài khoản nhận phí" className="mx-auto size-60" /><p className="text-center text-sm">Mở app ngân hàng, quét mã và xem tên người nhận hiện ra. Không cần chuyển tiền.</p>
          <Tick checked={ok === key} onChange={(e) => setOk(e.target.checked ? key : '')}>Tôi đã quét thử và tên đúng</Tick>
          {ok === key && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}><Input label="Nhập lại mật khẩu của bạn" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /><Input label="Mã 6 số trong ứng dụng" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="num" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /><Button type="submit" wide look="danger" disabled={!pw || code.length !== 6} busy={act.busy && 'Đang lưu…'}>Lưu tài khoản nhận phí</Button></form>}</>}
      </Card>
    </div>
  );
}
