/** Đọc CSV có BOM, dấu phẩy, chấm phẩy hoặc tab, có ngoặc kép và xuống dòng trong ô */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\ufeff/, ''), head = s.split('\n', 1)[0], sep = [';', '\t', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === sep) { rows.at(-1)!.push(cell.trim()); cell = ''; }
    else if (c === '\n') { rows.at(-1)!.push(cell.trim()); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1)!.push(cell.trim());
  return rows.filter((r) => r.some(Boolean));
}
/** Danh sách đơn vị: tên, tên viết tắt, người phụ trách, số Zalo. Có hoặc không có dòng tiêu đề đều được. */
export function parseUnits(text: string): { name: string; code: string; contact: string; phone: string }[] {
  const rows = parseCsv(text), isCode = (c: string | undefined) => /^[A-Z0-9]{2,9}$/.test(c ?? '');
  return (isCode(rows[0]?.[1]) ? rows : rows.slice(1)).map(([name = '', code = '', contact = '', phone = '']) => ({ name, code: code.toUpperCase(), contact, phone }));
}
