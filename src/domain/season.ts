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

// Giờ, màu trời phía trên, màu sát đất, độ sáng của đèn đêm. Ở Cần Thơ mặt trời mọc và lặn quanh 6h và 18h cả năm nên một bảng là đủ.
const LIGHT: [number, string, string, number][] = [[0, '#4650A6', '#7A7FC8', 1], [5, '#4650A6', '#7A7FC8', 1], [5.75, '#A595D8', '#FFB3A4', 0.3], [6.5, '#FFDCE6', '#FFD6BE', 0], [8, '#FFFFFF', '#FFFFFF', 0], [15.5, '#FFFFFF', '#FFFFFF', 0], [17, '#FFDADF', '#FFCBA0', 0], [17.75, '#EBA6BE', '#FFA27C', 0.15], [18.3, '#8474C2', '#D790AE', 0.6], [19, '#4650A6', '#7A7FC8', 1], [24, '#4650A6', '#7A7FC8', 1]];
const NIGHT: Record<string, [string, string, number]> = { noel: ['#6E5486', '#B88A84', 1], tet: ['#B0647C', '#D29C9C', 0.3] };   // trong nhà và nền đỏ: đêm ấm hơn, dùng từ khi đèn sáng tới mức này

/** Ánh sáng của tranh lúc mấy giờ (từ 0 tới dưới 24): màu phủ phía trên, phía dưới và độ sáng của đèn. Pháo hoa và trung thu vốn vẽ ban đêm nên đèn luôn sáng, không phủ gì. */
export function lightOf(name: string, hour: number) {
  if (name === 'nam-moi' || name === 'trung-thu') return { tren: 'transparent', duoi: 'transparent', den: 1 };
  const i = LIGHT.findIndex(([h]) => h > hour), from = LIGHT[i - 1], to = LIGHT[i], p = (hour - from[0]) / (to[0] - from[0]);
  // Lớp phủ thường, không dùng mix-blend-mode vì WebKit có lúc bỏ qua và che mất tranh. Chỗ trắng ra đúng màu trong bảng, chỗ tối chỉ ngả theo
  const veil = (k: 1 | 2) => {
    const [a, b] = [from, to].map((r) => { const own = NIGHT[name], hex = own && r[3] >= own[2] ? String(own[k - 1]) : r[k]; return [1, 3, 5].map((j) => parseInt(hex.slice(j, j + 2), 16)); });
    const c = a.map((v, j) => v + (b[j] - v) * p), low = Math.min(...c), alpha = 1 - low / 255;
    return `rgb(${c.map((v) => Math.round(alpha && (v - low) / alpha)).join(' ')} / ${alpha.toFixed(3)})`;
  };
  return { tren: veil(1), duoi: veil(2), den: from[3] + (to[3] - from[3]) * p };
}
