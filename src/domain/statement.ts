import { bareText } from './vietqr';

export interface StatementLine { raw: string; amounts: number[]; text: string }
export interface OrderKey { id: string; amount: number; transfer_text: string }
export interface Match { order: OrderKey; line: StatementLine }

/** Tách các dòng chép từ sao kê. Mỗi dòng giữ mọi số có thể là tiền, vì mỗi ngân hàng một kiểu cột. */
export function parseStatement(text: string): StatementLine[] {
  return text.split(/\r?\n/).map((raw) => raw.trim()).filter(Boolean).map((raw) => ({
    raw, text: bareText(raw),
    amounts: [...raw.matchAll(/(?<![\w.,])\+?\s?(\d{1,3}(?:[.,]\d{3})+|\d{4,9})(?:[.,]00)?(?![\w])/g)].map((m) => Number(m[1].replace(/[.,]/g, ''))),
  }));
}
/** Khớp khi dòng có đúng nội dung đã cấp và đúng số tiền. Mỗi dòng và mỗi đơn chỉ dùng một lần. */
export function matchStatement(lines: StatementLine[], orders: OrderKey[]): { matched: Match[]; wrongAmount: Match[]; missing: OrderKey[]; extra: StatementLine[] } {
  const used = new Set<StatementLine>();
  const matched: Match[] = [], wrongAmount: Match[] = [], missing: OrderKey[] = [];
  for (const order of orders) {
    const key = bareText(order.transfer_text);
    const mine = lines.filter((l) => !used.has(l) && l.text.includes(key));
    const line = mine.find((l) => l.amounts.includes(order.amount)) ?? mine[0];
    if (!line) { missing.push(order); continue; }
    used.add(line);
    (line.amounts.includes(order.amount) ? matched : wrongAmount).push({ order, line });
  }
  return { matched, wrongAmount, missing, extra: lines.filter((l) => !used.has(l) && l.amounts.length > 0) };
}
