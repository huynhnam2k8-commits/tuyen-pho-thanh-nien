import { DatabaseBackup, Download, FileSpreadsheet, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Load, showError, useAct, useRpc } from '../../app/query';
import { now } from '../../data/clock';
import { AppError } from '../../data/errors';
import { backend, call } from '../../data/repository';
import type { Stats, Week } from '../../data/types';
import { vnd } from '../../domain/money';
import { addDays, dm, isoDay, vn } from '../../domain/time';
import { Button, Card, Chip, Choice, Empty, H2, Input, Note, Screen, Sheet, Tick, toast } from '../../ui/kit';
import { saveFile } from '../dang-ky/qr';
import { saveWeekCsv, saveWeeks } from './excel';
import { useCan } from './Shell';

const PHOTO_ROOM = 1024 ** 3;   // gói miễn phí của Supabase cho 1GB
const percent = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'chưa có');
const num = (n: number) => n.toLocaleString('vi-VN');

export function Statistics() {
  const today = isoDay(now()), monday = addDays(today, -((vn(now()).getUTCDay() + 6) % 7)), month = today.slice(0, 8) + '01';
  const [r, setR] = useState({ key: 'month', from: month, to: addDays(isoDay(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)), -1) });
  const q = useRpc('get_stats', { p_from: r.from, p_to: r.to }), can = useCan(), [files, setFiles] = useState(false);
  const ranges: [string, string, string, string][] = [['week', 'Tuần này', monday, addDays(monday, 5)], ['month', 'Tháng này', month, addDays(isoDay(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)), -1)], ...(q.data?.terms ?? []).map((t): [string, string, string, string] => [t.id, t.name, t.starts_on, t.ends_on])];
  return (
    <Screen wide title="Thống kê" sub={`${dm(r.from)} đến ${dm(r.to)}`} right={<Button small icon={Download} onClick={() => setFiles(true)}>Xuất dữ liệu</Button>}>
      <div className="flex flex-wrap items-end gap-2">{ranges.map(([key, name, from, to]) => <Chip key={key} on={r.key === key} onClick={() => setR({ key, from, to })}>{name}</Chip>)}
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto"><Input label="Từ ngày" type="date" value={r.from} max={r.to} onChange={(e) => e.target.value && setR({ ...r, key: '', from: e.target.value })} /><Input label="Đến ngày" type="date" value={r.to} min={r.from} onChange={(e) => e.target.value && setR({ ...r, key: '', to: e.target.value })} /></div></div>
      <Load q={q} rows={5}>{(d) => <Body d={d} admin={can('admin')} />}</Load>
      {files && <Files onClose={() => setFiles(false)} />}
    </Screen>
  );
}
const Tile = ({ name, value, sub }: { name: string; value: string; sub?: string }) => <Card className="p-3.5"><p className="text-sm text-ink-2">{name}</p><p className="text-title leading-tight font-extrabold">{value}</p>{sub && <p className="text-note text-ink-2">{sub}</p>}</Card>;
/** Thanh ngang một màu, số ghi ngay cuối dòng nên không cần trục hay chú giải */
function Bars({ rows, max }: { rows: { name: ReactNode; n: number; text: string }[]; max: number }) {
  return <Card><table className="w-full text-sm"><tbody>{rows.map((r, i) => <tr key={i} title={r.text} className="big:flex big:flex-wrap"><th scope="row" className="w-1/3 max-w-48 py-1.5 pr-3 text-left font-normal [overflow-wrap:anywhere] big:max-w-none big:flex-1">{r.name}</th><td className="py-1.5 big:order-1 big:w-full"><span className="block h-3 min-w-0.5 rounded-r-[4px] bg-blue" style={{ width: `${max ? (r.n / max) * 100 : 0}%` }} /></td><td className="num w-px py-1.5 pl-3 text-right font-semibold whitespace-nowrap">{r.text}</td></tr>)}</tbody></table></Card>;
}
function Body({ d, admin }: { d: Stats; admin: boolean }) {
  const units = d.by_unit.slice(0, 15);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile name="Số lượt bán" value={num(d.slots)} sub={`trên ${num(d.capacity)} chỗ`} /><Tile name="Tỷ lệ kín xe" value={percent(d.slots, d.capacity)} sub={`${d.sessions} buổi mở bán`} /><Tile name="Lệ phí đã thu" value={vnd(d.collected)} sub="theo đơn đã duyệt" /><Tile name="Đang chờ thu" value={vnd(d.waiting_fee)} />
        <Tile name="Đã hoàn" value={vnd(d.refunded)} sub={d.refund_left ? `còn phải hoàn ${vnd(d.refund_left)}` : 'không còn khoản chờ'} /><Tile name="Vi phạm" value={num(d.violations)} /><Tile name="Báo cáo đúng hạn" value={percent(d.reports_done, d.reports_due)} sub={`${d.reports_done}/${d.reports_due} buổi`} /><Tile name="Lượt người mua" value={num(d.buyers)} sub="đã được người bán xác nhận" />
      </div>
      {d.slots === 0 ? <Empty title="Chưa có lượt bán nào trong khoảng này" /> : <div className="grid items-start gap-6 lg:grid-cols-2">
        <section><H2>Số lượt mỗi đơn vị</H2><Bars max={units[0]?.slots ?? 0} rows={units.map((u) => ({ name: u.unit, n: u.slots, text: `${u.slots} lượt` }))} />{d.by_unit.length > units.length && <p className="mt-1 text-note text-ink-2">Đang hiện 15 đơn vị nhiều lượt nhất trên {d.by_unit.length}. Xuất Excel để xem đủ.</p>}</section>
        <div className="space-y-6"><section><H2>Kín xe theo tuần</H2><Bars max={1} rows={d.by_week.map((w) => ({ name: `Tuần ${w.week_no}`, n: w.capacity ? w.slots / w.capacity : 0, text: `${w.slots}/${w.capacity}` }))} /></section>
          <section><H2>Số lần hỏng của từng xe</H2><Bars max={Math.max(1, ...d.by_cart.map((c) => c.damages))} rows={d.by_cart.map((c) => ({ name: `Xe số ${c.cart}, ${c.slots} lượt`, n: c.damages, text: `${c.damages} lần` }))} /></section></div></div>}
      <Storage bytes={d.photo_bytes} admin={admin} />
    </div>
  );
}
function Storage({ bytes, admin }: { bytes: number; admin: boolean }) {
  const used = bytes / PHOTO_ROOM, mb = (b: number) => `${num(Math.round(b / 1024 ** 2))}MB`, act = useAct(), [old, setOld] = useState<{ bytes: number; files: { bucket: string; name: string }[] } | null>(null), [ok, setOk] = useState(false);
  return (
    <section><H2>Kho ảnh</H2><Card className="space-y-3">
      <p>{mb(bytes)} trên 1GB của gói miễn phí</p><div role="meter" aria-label="Dung lượng ảnh đã dùng" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used * 100)} className="h-3 rounded-full bg-mute"><div className={`h-full min-w-1 rounded-full ${used >= 0.7 ? 'bg-red' : 'bg-blue'}`} style={{ width: `${Math.min(100, used * 100)}%` }} /></div>
      {used >= 0.7 && <Note tone="bad">Kho ảnh đã dùng {Math.round(used * 100)}%. Tải bản sao lưu các tuần cũ rồi dọn ảnh quá hạn.</Note>}
      {admin && <Button look="plain" icon={Trash2} busy={act.busy && 'Đang tìm…'} onClick={() => act.run(() => call('get_old_photos'), (x) => { if (x.files.length) setOld(x); else toast('Chưa có ảnh nào quá hạn giữ'); })}>Dọn ảnh quá hạn giữ</Button>}</Card>
      {old && <Sheet title="Dọn ảnh quá hạn" onClose={() => setOld(null)} footer={<Button wide look="danger" disabled={!ok} busy={act.busy && 'Đang xóa…'} onClick={() => act.run(async () => (await backend()).removePhotos(old.files), () => { toast(`Đã xóa ${old.files.length} ảnh`); setOld(null); setOk(false); })}>Xóa hẳn {old.files.length} ảnh, {mb(old.bytes)}</Button>}><div className="space-y-3"><p>Các ảnh này đã quá thời hạn giữ trong Thiết lập. Ảnh của đơn đang có khiếu nại hoặc chờ hoàn phí được giữ lại.</p><Tick checked={ok} onChange={(e) => setOk(e.target.checked)}>Đã tải bản sao lưu các tuần này, hiểu là xóa rồi không lấy lại được</Tick></div></Sheet>}
    </section>
  );
}
function Files({ onClose }: { onClose: () => void }) {
  const q = useRpc('get_weeks'), act = useAct(), can = useCan(), [pick, setPick] = useState<string[]>([]), [kind, setKind] = useState<'xlsx' | 'csv' | 'json'>('xlsx'), weeks = q.data?.weeks ?? [];
  const chosen = weeks.filter((w) => pick.includes(w.id));
  const out = () => act.run(async () => {
    if (kind === 'xlsx') return saveWeeks(await Promise.all(chosen.map(async (w) => ({ week_no: w.week_no, rows: (await call('get_week_sheet', { p_week: w.id })).rows }))));
    for (const w of chosen) await (kind === 'csv' ? call('get_week_sheet', { p_week: w.id }).then((x) => saveWeekCsv(w.week_no, x.rows)) : backup(w));
  }, 'Đã tải về máy');
  return (
    <Sheet title="Xuất dữ liệu" onClose={onClose} footer={<Button wide icon={kind === 'json' ? DatabaseBackup : FileSpreadsheet} disabled={!pick.length} busy={act.busy && 'Đang xuất…'} onClick={() => void out()}>{kind === 'json' ? 'Tải bản sao lưu' : 'Tải về'}</Button>}>
      <div className="space-y-4"><Load q={q}>{() => <div><p className="mb-1.5 text-sm font-semibold">Chọn tuần</p><div className="flex flex-wrap gap-2">{weeks.map((w) => <Chip key={w.id} on={pick.includes(w.id)} onClick={() => setPick((p) => (p.includes(w.id) ? p.filter((x) => x !== w.id) : [...p, w.id]))}>Tuần {w.week_no}<span className="block text-note font-normal">từ {dm(w.starts_on)}</span></Chip>)}</div></div>}</Load>
        <Choice label="Loại tệp" value={kind} options={[['xlsx', 'Excel theo mẫu sheet'], ['csv', 'CSV'], ...(can('admin') ? [['json', 'Bản sao lưu tuần'] as ['json', string]] : [])]} onChange={setKind} />
        {kind === 'json' && <p className="text-sm text-ink-2">Mỗi tuần một tệp JSON để khôi phục và một tệp Excel để đọc. Không gồm tên và MSSV người mua. Gói máy chủ miễn phí không tự sao lưu, nên mỗi tuần tải một lần.</p>}
        {can('admin') && <Restore />}</div>
    </Sheet>
  );
}
async function backup(w: Week) {
  saveFile(new Blob([JSON.stringify(await call('backup_week', { p_week: w.id }))], { type: 'application/json' }), `TPTN sao luu tuan ${w.week_no}.json`);
  await saveWeeks([{ week_no: w.week_no, rows: (await call('get_week_sheet', { p_week: w.id })).rows }]);
}
function Restore() {
  const [file, setFile] = useState<{ name: string; data: any } | null>(null), act = useAct();
  const read = async (f?: File) => { if (!f) return; try { const data = JSON.parse(await f.text()); if (data.format !== 'tptn-backup-1') throw 0; setFile({ name: f.name, data }); } catch { showError(new AppError('BAD_BACKUP')); } };
  return <details className="rounded-btn border border-line p-3"><summary className="min-h-8 font-semibold">Khôi phục từ bản sao lưu</summary><div className="mt-2 space-y-3"><p className="text-sm">Chỉ thêm dòng đang thiếu, không ghi đè dữ liệu đang có. Dùng khi chuyển sang cơ sở dữ liệu mới hoặc lỡ mất dòng.</p>
    <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-btn border-2 border-dashed border-blue px-3 text-center font-semibold focus-within:outline-3 focus-within:outline-blue"><input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />{file ? file.name : 'Chọn tệp JSON'}</label>
    {file && <Button wide look="danger" busy={act.busy && 'Đang khôi phục…'} onClick={() => act.run(() => call('restore_week', { p_backup: file.data }), (r) => { toast(`Đã bù ${Object.values(r).reduce((a, b) => a + b, 0)} dòng`); setFile(null); })}>Khôi phục tuần {file.data.weeks?.[0]?.week_no}</Button>}</div></details>;
}
