import type { SheetRow } from '../../data/types';
import { vnd } from '../../domain/money';
import { dm, dow, hmDay } from '../../domain/time';
import { now } from '../../data/clock';
import { saveFile } from '../dang-ky/qr';

/** Ô bắt đầu bằng = + - @ thêm dấu nháy đơn phía trước để Excel không chạy thành công thức */
export const safe = (s: string | null | undefined) => (s && /^[=+\-@\t\r]/.test(s) ? "'" + s : s ?? '');
type Cell = { value: string | number; type: StringConstructor | NumberConstructor; fontWeight?: 'bold'; wrap?: boolean };
const text = (v: string | null | undefined, bold = false): Cell => ({ value: safe(v), type: String, wrap: true, ...(bold && { fontWeight: 'bold' as const }) });
const num = (v: number): Cell => ({ value: v, type: Number });

async function write(sheets: { name: string; rows: Cell[][]; widths: number[] }[], file: string) {
  const { default: make } = await import('write-excel-file/browser');   // chỉ tải thư viện khi bấm xuất
  const out = await (make as any)(sheets.map((s) => ({ data: s.rows, sheet: s.name, columns: s.widths.map((width) => ({ width })) }))).toBlob();
  saveFile(out, file);
}
const STATUS: Record<string, string> = { submitted: 'Chờ duyệt', needs_fix: 'Cần bổ sung', awaiting_payment: 'Chờ đóng phí', approved: 'Đã xác nhận' };

/** Đúng mẫu sheet BQL đang dùng, mỗi tuần một trang tính, thêm cột mặt hàng và trạng thái */
export function weekRows(rows: SheetRow[]): string[][] {
  return rows.map((r, i) => [String(i + 1), dow(r.date).toUpperCase() + ' ' + dm(r.date), r.part === 'S' ? 'SÁNG' : 'CHIỀU', `XE ${r.cart}`, r.locked ? `KHÓA: ${r.locked}` : r.unit ?? '', r.unit ? (r.proof_path || r.status !== 'awaiting_payment' ? `Đã nộp, ${r.transfer_text}` : 'Chưa nộp') : '', (r.items ?? []).map((x) => `${x.name} ${vnd(x.price)}/${x.unit_label}`).join('; '), r.status ? STATUS[r.status] ?? r.status : '']);
}
const HEAD = ['STT', 'THỨ', 'BUỔI', 'XE', 'TÊN ĐƠN VỊ', 'MINH CHỨNG CHUYỂN KHOẢN', 'MẶT HÀNG', 'TRẠNG THÁI'];
export const saveWeeks = (weeks: { week_no: number; rows: SheetRow[] }[]) => write(weeks.map((w) => ({ name: `TUẦN ${w.week_no}`, widths: [6, 18, 9, 7, 42, 34, 60, 16], rows: [HEAD.map((h) => text(h, true)), ...weekRows(w.rows).map((r) => r.map((c, i) => (i === 0 ? num(Number(c)) : text(c))))] })), `TPTN tuan ${weeks.map((w) => w.week_no).join('-')}.xlsx`);
/** UTF-8 có BOM để Excel mở đúng tiếng Việt */
export const csv = (rows: string[][]) => '\ufeff' + rows.map((r) => r.map((c) => `"${safe(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
export const saveWeekCsv = (no: number, rows: SheetRow[]) => saveFile(new Blob([csv([HEAD, ...weekRows(rows)])], { type: 'text/csv;charset=utf-8' }), `TPTN tuan ${no}.csv`);

/** MSSV để dạng chữ cho khỏi mất số 0 */
export const saveBuyers = (rows: { student_code: string; full_name: string; class_name: string; luot: number; so_don_vi: number; khac_ten: boolean }[], name: string) =>
  write([{ name: 'NGƯỜI MUA', widths: [8, 16, 32, 14, 16, 18, 26], rows: [['STT', 'MSSV', 'HỌ TÊN', 'LỚP, KHÓA', 'SỐ LƯỢT', 'SỐ ĐƠN VỊ', 'GHI CHÚ'].map((h) => text(h, true)), ...rows.map((r, i) => [num(i + 1), text(r.student_code), text(r.full_name), text(r.class_name), num(r.luot), num(r.so_don_vi), text(r.khac_ten ? 'nhiều tên khác nhau' : '')])] }], `Nguoi mua TPTN ${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^\w -]/g, '')}.xlsx`);
export const stamp = () => hmDay(now());
