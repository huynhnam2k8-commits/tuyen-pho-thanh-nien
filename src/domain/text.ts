/** Tên đơn vị rút gọn cho sơ đồ: bỏ phần đầu ai cũng giống nhau */
export const shortUnit = (name: string) => name.replace(/^(chi hội sinh viên|chi hội sv|chsv|câu lạc bộ|clb|đội|nhóm)\s+/i, (m) => (/^(clb|đội|nhóm)/i.test(m) ? m : ''));

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Điền mẫu tin: chữ trong ngoặc nhọn lấy từ dữ liệu, thiếu thì để nguyên cho người gửi thấy */
export const fillTemplate = (body: string, data: Record<string, string | number | undefined>) => body.replace(/\{(\w+)\}/g, (m, k) => (data[k] === undefined || data[k] === '' ? m : String(data[k])));

/** Gạch đầu dòng thứ n ở Điều 4 khoản 2 của bản Nội quy đang hiển thị */
export function bannedRule(body: string | undefined, line: number): string {
  const at = body?.search(/Điều 4\b/) ?? -1;
  const part = at < 0 ? '' : body!.slice(at).split(/Điều 5\b/)[0];
  const bullets = part.slice(Math.max(0, part.search(/nghiêm cấm:/i))).match(/^\s*[-•]\s+.+$/gm) ?? [];
  return bullets[line - 1]?.replace(/^\s*[-•]\s+/, '').replace(/\*/g, '') ?? `Điều 4 khoản 2, gạch đầu dòng thứ ${line}`;
}
