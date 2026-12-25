import { LUNAR } from './holiday.ts';

/**
 * Phông nền của một ngày: [tên phông, lời chúc]. Chỉ để trang trí, không đụng tới giờ mở đăng ký hay việc khóa buổi.
 * vite.config.ts chép nguyên hàm này vào index.html để có phông ngay từ khung hình đầu, nên thân hàm không gọi gì bên ngoài.
 */
export function seasonOf(date: string, lunar = LUNAR): [string, string] {
  const y = +date.slice(0, 4), md = date.slice(5), [tet, gioTo, trungThu] = lunar[y] ?? [];
  const near = (day: string | undefined, before: number, after: number) => { const n = day ? (Date.parse(date) - Date.parse(`${y}-${day}`)) / 864e5 : 999; return n >= -before && n <= after; };
  if (md >= '12-27' || md <= '01-03') return ['nam-moi', `Chào năm mới ${md > '06' ? y + 1 : y}`];
  if (near(tet, 14, 9)) return ['tet', `Chúc mừng năm mới ${['Canh', 'Tân', 'Nhâm', 'Quý', 'Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ'][y % 10]} ${['Thân', 'Dậu', 'Tuất', 'Hợi', 'Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi'][y % 12]}`];
  if (near('12-24', 14, 2)) return ['noel', 'Giáng sinh an lành'];
  if (near('02-27', 2, 0)) return ['hoa', 'Mừng ngày Thầy thuốc Việt Nam'];
  if (near('03-08', 2, 0)) return ['hoa', 'Mừng ngày Quốc tế Phụ nữ'];
  if (near('03-26', 6, 0)) return ['doan', 'Mừng ngày thành lập Đoàn 26/3'];
  if (near(gioTo, 1, 0)) return ['le', 'Giỗ Tổ Hùng Vương'];
  if (near('05-01', 3, 0)) return ['le', 'Mừng lễ 30/4 và 1/5'];
  if (near('09-02', 3, 0)) return ['le', 'Mừng Quốc khánh 2/9'];
  if (near(trungThu, 7, 1)) return ['trung-thu', 'Vui Tết Trung thu'];
  if (near('10-20', 2, 0)) return ['hoa', 'Mừng ngày Phụ nữ Việt Nam'];
  if (near('11-20', 3, 0)) return ['hoa', 'Mừng ngày Nhà giáo Việt Nam'];
  return [['xuan', 'ha', 'thu', 'dong'][Math.floor(((+md.slice(0, 2) + 10) % 12) / 3)], ''];   // xuân từ tháng 2, hạ từ tháng 5, thu từ tháng 8, đông từ tháng 11
}
