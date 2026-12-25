const tlv = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;

export function crc16(s: string): string {            // CRC-16, đa thức 0x1021, khởi tạo 0xFFFF
  let c = 0xffff;
  for (let i = 0; i < s.length; i++) {
    c ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}

export const MAX_TRANSFER_TEXT = 25;                  // trường 62-08 của chuẩn EMVCo

/** Mỗi đơn một buổi:  TPT_SONGHAU_SANG_2812.  Đơn gộp nhiều buổi:  TPT_SONGHAU_3BUOI_D012 */
export function transferText(prefix: string, unitCode: string,
  slots: { part: 'S' | 'C'; date: string }[], orderCode: string, sep = '_'): string {
  const [, m, d] = slots[0].date.split('-');          // date: 'YYYY-MM-DD'
  const tail = slots.length === 1
    ? [slots[0].part === 'S' ? 'SANG' : 'CHIEU', d + m]
    : [`${slots.length}BUOI`, orderCode];
  const text = [prefix, unitCode, ...tail].join(sep);
  if (text.length > MAX_TRANSFER_TEXT || !/^[A-Za-z0-9 _-]+$/.test(text)) throw new Error('TRANSFER_TEXT_INVALID');
  return text;
}

export function vietQrPayload(bin: string, account: string, amount: number, text: string): string {
  if (!/^\d{6}$/.test(bin) || !/^[0-9A-Za-z]{4,19}$/.test(account)) throw new Error('ACCOUNT_INVALID');
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('AMOUNT_INVALID');
  if (text.length > MAX_TRANSFER_TEXT) throw new Error('TRANSFER_TEXT_INVALID');
  const body = tlv('00', '01') + tlv('01', '12')      // 12 = mã dùng một lần, có sẵn số tiền
    + tlv('38', tlv('00', 'A000000727') + tlv('01', tlv('00', bin) + tlv('01', account)) + tlv('02', 'QRIBFTTA'))
    + tlv('53', '704') + tlv('54', String(amount)) + tlv('58', 'VN')
    + tlv('62', tlv('08', text)) + '6304';
  return body + crc16(body);
}

/** So nội dung với sao kê: bỏ mọi dấu ngăn cách và hoa thường, vì có ngân hàng đổi hoặc bỏ dấu gạch dưới */
export const bareText = (s: string) => s.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

/** Phụ lục D. Đối chiếu lại với danh sách của NAPAS khi triển khai. */
export const BANKS: Record<string, string> = {
  970436: 'Vietcombank', 970415: 'VietinBank', 970418: 'BIDV', 970405: 'Agribank', 970422: 'MB', 970407: 'Techcombank', 970416: 'ACB',
  970432: 'VPBank', 970423: 'TPBank', 970403: 'Sacombank', 970437: 'HDBank', 970441: 'VIB', 970443: 'SHB', 970426: 'MSB', 970448: 'OCB',
  970440: 'SeABank', 970431: 'Eximbank', 970449: 'LPBank', 970428: 'Nam A Bank', 970452: 'KienlongBank', 970425: 'ABBANK', 970409: 'Bac A Bank',
  970412: 'PVcomBank', 970433: 'VietBank', 970419: 'NCB',
};
