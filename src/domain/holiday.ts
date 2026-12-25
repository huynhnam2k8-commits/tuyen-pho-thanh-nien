/** Ngày nghỉ lễ theo Bộ luật Lao động, danh sách áp dụng từ năm 2027. Chỉ để nhắc BQL, web không tự khóa buổi nào. */
const SOLAR: Record<string, string> = { '01-01': 'Tết Dương lịch', '04-30': 'Ngày Giải phóng miền Nam', '05-01': 'Quốc tế Lao động', '07-27': 'Ngày Thương binh, Liệt sĩ', '09-02': 'Quốc khánh', '11-24': 'Ngày Văn hóa Việt Nam' };
// shortcut: mùng 1 Tết, mùng 10 tháng 3 và rằm tháng 8 âm lịch tính sẵn tới 2036, sau năm đó thêm dòng mới
export const LUNAR: Record<string, [string, string, string]> = {
  2027: ['02-06', '04-16', '09-15'], 2028: ['01-26', '04-04', '10-03'], 2029: ['02-13', '04-23', '09-22'], 2030: ['02-02', '04-12', '09-12'], 2031: ['01-23', '04-01', '10-01'],
  2032: ['02-11', '04-19', '09-19'], 2033: ['01-31', '04-09', '09-08'], 2034: ['02-19', '04-28', '09-26'], 2035: ['02-08', '04-17', '09-16'], 2036: ['01-28', '04-06', '10-04'],
};
export function holidayOf(date: string): string | null {
  const y = date.slice(0, 4), md = date.slice(5), [tet, gioTo] = LUNAR[y] ?? [];
  if (SOLAR[md]) return SOLAR[md];
  if (md === gioTo) return 'Giỗ Tổ Hùng Vương';
  const off = tet ? (Date.parse(date) - Date.parse(`${y}-${tet}`)) / 864e5 : 99;
  return off >= -2 && off <= 4 ? 'Tết Nguyên đán' : null;   // từ 28 hoặc 29 tháng Chạp tới mùng 5
}
