import { Copy, Send } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Load, useAct, useMe, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { call } from '../../data/repository';
import type { SettingsPage, SheetRow, Week } from '../../data/types';
import { vnd } from '../../domain/money';
import { fillTemplate } from '../../domain/text';
import { addDays, dm, dow, hm, hmDay, partWord } from '../../domain/time';
import { Area, Button, Chip, copyText, Input, Select, Sheet, Tick } from '../../ui/kit';
import { useWeekPick } from './WeekPick';
import { useCan } from './Shell';

const part = (p: 'S' | 'C') => (p === 'S' ? 'Buổi sáng' : 'Buổi chiều');
const buoi = (r: Pick<SheetRow, 'part' | 'date'>) => `${partWord(r.part)} ${dow(r.date)} ${dm(r.date)}`;

/** Chữ tự điền từ dữ liệu của tuần, cho cả bảy mẫu tin */
export function messageData(key: string, w: Week, rows: SheetRow[], hours: { S: [string, string]; C: [string, string] }, pick: { session?: string; unit?: string; until?: string; missing?: string[] }): Record<string, string | number | undefined> {
  const keys = [...new Set(rows.map((r) => `${r.date}${r.part}`))], at = rows.filter((r) => `${r.date}${r.part}` === pick.session);
  const sold = (r: SheetRow) => r.unit && r.status === 'approved';
  const list = keys.map((k) => rows.filter((r) => `${r.date}${r.part}` === k)).filter((x) => x.some(sold)).map((x) => `${dow(x[0].date)} ${dm(x[0].date)}, buổi ${partWord(x[0].part)}: ${x.filter(sold).map((r) => `Xe ${r.cart} ${r.unit}`).join(', ')}`);
  const free = keys.map((k) => rows.filter((r) => `${r.date}${r.part}` === k)).filter((x) => !x[0].locked).map((x) => [x[0], x.filter((r) => !r.unit).map((r) => r.cart)] as const).filter(([, c]) => c.length).map(([r, c]) => `${part(r.part)} ${dow(r.date)} ${dm(r.date)}: xe ${c.join(', ')}`);
  const mine = rows.find((r) => r.unit === pick.unit), s = at[0];
  return {
    tuan: w.week_no, tu_ngay: dm(w.starts_on), den_ngay: dm(addDays(w.starts_on, w.saturday ? 5 : 4)) + '/' + addDays(w.starts_on, 4).slice(0, 4), gio_mo: hm(w.open_at), gio_dong: hm(w.close_at), ngay_mo: `${dow(w.open_at)} ${dm(w.open_at)}`,
    gio_ban: `sáng ${hours.S.join(' đến ')}, chiều ${hours.C.join(' đến ')}`, han_phan_anh: hmDay(w.complaint_until), xe_trong: free.join('\n') || 'chưa có xe trống', gio_truoc: w.extra_lead_hours, phi: vnd(w.fee),
    danh_sach: key === 'truoc_buoi' ? at.filter(sold).map((r) => `Xe ${r.cart} ${r.unit}`).join(', ') || undefined : list.join('\n') || 'chưa có đơn nào được duyệt',
    buoi: s && buoi(s), gio_bat_dau: s && hours[s.part][0], gio_ket_thuc: s && hours[s.part][1], ly_do: s?.locked ?? undefined,
    don_vi: key === 'nhac_phi' ? pick.unit : key === 'nhac_bao_cao' ? pick.missing?.join(', ') : at.filter((r) => r.unit).map((r) => r.unit).join(', ') || undefined, cho: mine && `Xe ${mine.cart}, ${buoi(mine)}`, han: pick.until,
  };
}
export function MessageSheet({ onClose, start = 'mo_dang_ky' }: { onClose: () => void; start?: string }) {
  const q = useRpc('get_settings', undefined, { staleTime: 60_000 });
  return <Sheet title="Soạn tin dán nhóm Zalo" onClose={onClose}><Load q={q}>{(d) => <Editor d={d} start={start} />}</Load></Sheet>;
}
function Editor({ d, start }: { d: SettingsPage; start: string }) {
  const pick = useWeekPick(), can = useCan(), act = useAct(), { data: me } = useMe();
  const [key, setKey] = useState(start), [session, setSession] = useState(''), [unit, setUnit] = useState(''), [draft, setDraft] = useState<string | null>(null), [title, setTitle] = useState('Thông báo từ BQL'), [urgent, setUrgent] = useState(false);
  const w = pick.week, sheet = useRpc('get_week_sheet', { p_week: w?.id ?? '' }, { enabled: !!w && can('fee', 'map', 'head') });
  const rows = sheet.data?.rows ?? [], keys = [...new Map(rows.map((r) => [`${r.date}${r.part}`, r])).entries()], ses = session || keys.find(([, r]) => (key === 'khan' ? r.locked : Date.parse(`${r.date}T${r.part === 'S' ? '11' : '17'}:00:00+07:00`) > now()))?.[0] || keys[0]?.[0] || '';
  const waiting = rows.filter((r) => r.status === 'awaiting_payment'), who = unit || waiting[0]?.unit || '', date = keys.find(([k]) => k === ses)?.[1].date;
  const reports = useRpc('get_reports', { p_date: date ?? '' }, { enabled: key === 'nhac_bao_cao' && !!date && can('duty', 'map') });
  const t = d.settings, hours = { S: [t.morning_start, t.morning_end], C: [t.afternoon_start, t.afternoon_end] } as any;
  const short = (x: string) => `${Number(x.slice(0, 2))}h${x.slice(3, 5)}`;
  const text = useMemo(() => { if (!w) return ''; const h = { S: hours.S.map(short), C: hours.C.map(short) } as any, missing = reports.data?.rows.filter((r) => !r.report?.submitted_at && `${r.date}${r.part}` === ses).map((r) => r.unit);
    return fillTemplate(d.templates.find((x) => x.key === key)?.body ?? '', messageData(key, w, rows, h, { session: ses, unit: who, missing, until: key === 'nhac_bao_cao' ? reports.data?.rows.find((r) => `${r.date}${r.part}` === ses)?.report_until && hm(reports.data.rows[0].report_until) : undefined })); }, [w, rows, key, ses, who, reports.data, d]);
  const body = draft ?? text;
  return (
    <div className="space-y-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">{d.templates.map((x) => <Chip key={x.key} on={x.key === key} onClick={() => { setKey(x.key); setDraft(null); }}>{x.title}</Chip>)}</div>
      {pick.bar}
      {['khan', 'nhac_bao_cao', 'truoc_buoi'].includes(key) && <Select label="Buổi" value={ses} onChange={(e) => { setSession(e.target.value); setDraft(null); }}>{keys.map(([k, r]) => <option key={k} value={k}>{part(r.part)} {dow(r.date)} {dm(r.date)}{r.locked ? ', bị khóa' : ''}</option>)}</Select>}
      {key === 'nhac_phi' && (waiting.length ? <Select label="Đơn vị vừa được xếp" value={who} onChange={(e) => { setUnit(e.target.value); setDraft(null); }}>{waiting.map((r) => <option key={r.code}>{r.unit}</option>)}</Select> : <p className="text-sm text-ink-2">Tuần này chưa có đơn vị nào chờ đóng phí.</p>)}
      <Area label="Tin nhắn" rows={11} value={body} onChange={(e) => setDraft(e.target.value)} hint={/\{\w+\}/.test(body) ? 'Còn chữ trong ngoặc nhọn chưa có dữ liệu, bạn điền tay trước khi gửi.' : 'Web chỉ soạn sẵn, bạn tự dán vào nhóm.'} />
      <Button wide icon={Copy} onClick={() => void copyText(body, 'Đã chép tin')}>Chép</Button>
      {can('map') && me && <details className="rounded-btn border border-line p-3"><summary className="min-h-8 font-semibold">Gửi luôn thành thông báo trong web</summary><div className="mt-2 space-y-3"><Input label="Tiêu đề" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /><Tick checked={urgent} onChange={(e) => setUrgent(e.target.checked)}>Khẩn, hiện thanh đỏ cho tới khi đơn vị bấm Đã đọc</Tick><Button look="plain" wide icon={Send} busy={act.busy && 'Đang gửi…'} onClick={() => act.run(() => call('send_notice', { p_title: title, p_body: body.replace(/^@All\s*/, ''), p_urgent: urgent }), 'Đã gửi tới mọi đơn vị')}>Gửi cho mọi đơn vị</Button></div></details>}
    </div>
  );
}
