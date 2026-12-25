export const vnd = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'đ';

export const PRICE_MIN = 1000;
export const PRICE_MAX = 5_000_000;

/** '15' -> 15000, '15.000đ' -> 15000, '15k' -> 15000. Không hiểu được thì trả null. */
export function parsePrice(text: string): number | null {
  const m = text.trim().toLowerCase().match(/^([\d.,\s]+)\s*(k|đ|d|vnd)?$/);
  if (!m) return null;
  let n = Number(m[1].replace(/[.,\s]/g, ''));
  if (!n) return null;
  if (m[2] === 'k' || n < PRICE_MIN) n *= 1000;
  return n >= PRICE_MIN && n <= PRICE_MAX ? n : null;
}
