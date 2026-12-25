// Mọi giờ hiện ra là giờ Việt Nam (+07:00, không đổi mùa), bất kể múi giờ của máy.
const D2 = (n: number) => String(n).padStart(2, '0');
const DOW = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const DOW_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export type When = string | number | Date;

/** Đọc kết quả bằng các hàm getUTC*. Chuỗi 'YYYY-MM-DD' là ngày, không dời giờ. */
export function vn(t: When): Date {
  if (typeof t === 'string' && t.length === 10) return new Date(t + 'T00:00:00Z');
  return new Date(+new Date(t) + 7 * 3600e3);
}
export const hm = (t: When) => `${vn(t).getUTCHours()}h${D2(vn(t).getUTCMinutes())}`;
export const dm = (t: When) => `${D2(vn(t).getUTCDate())}/${D2(vn(t).getUTCMonth() + 1)}`;
export const dow = (t: When) => DOW[vn(t).getUTCDay()];
export const dowShort = (t: When) => DOW_SHORT[vn(t).getUTCDay()];
export const dayLong = (t: When) => `${dow(t)}, ${dm(t)}/${vn(t).getUTCFullYear()}`;
export const dayShort = (t: When) => `${dowShort(t)} ${dm(t)}`;
export const hmDay = (t: When) => `${hm(t)} ${dow(t)} ${dm(t)}`;
export const isoDay = (t: When) => vn(t).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => new Date(+vn(day) + n * 864e5).toISOString().slice(0, 10);

/** Giờ Việt Nam gõ tay thành thời điểm: ('2026-12-25', '13:00') */
export const at = (day: string, time: string) => new Date(`${day}T${time}:00+07:00`).toISOString();
/** Giá trị cho <input type="datetime-local"> và ngược lại, luôn theo giờ Việt Nam */
export const toLocalInput = (t: When) => vn(t).toISOString().slice(0, 16);
export const fromLocalInput = (s: string) => new Date(s + ':00+07:00').toISOString();

export const partName = (p: 'S' | 'C') => (p === 'S' ? 'Buổi sáng' : 'Buổi chiều');
export const partWord = (p: 'S' | 'C') => (p === 'S' ? 'sáng' : 'chiều');

/** 11:42, 2 giờ 05 phút, 3 ngày 4 giờ */
export function left(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${D2(s % 60)}`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ ${D2(Math.floor((s % 3600) / 60))} phút`;
  return `${Math.floor(s / 86400)} ngày ${Math.floor((s % 86400) / 3600)} giờ`;
}
