import { createHmac } from 'node:crypto';
import { type Browser, expect, type Page } from '@playwright/test';

export const PASSWORD = 'mat-khau-thu-2026';
const API = 'http://127.0.0.1:54329';
export async function thu<T = any>(body: object): Promise<T> {
  const r = await fetch(API + '/_thu', { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<T>;
}
export const reset = () => thu({ reset: true });
/** Dời giờ máy chủ, chạy luôn việc nền của mốc đó */
export const clock = (vn: string) => thu({ clock: vn + ':00+07:00' });
export const sql = <T = any>(query: string, args: unknown[] = []) => thu<T[]>({ query, args });
export const rpcAnon = (fn: string, args: object = {}, token?: string) => fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: 'x', 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) }, body: JSON.stringify(args) });

/** Một máy riêng: phiên, bộ nhớ và cửa sổ tách biệt với máy khác */
export async function device(browser: Browser, page: Page) {
  const v = page.viewportSize()!, c = await browser.newContext({ viewport: v, baseURL: 'http://127.0.0.1:4180/tuyen-pho-thanh-nien/', isMobile: v.width < 600, hasTouch: v.width < 600, permissions: ['clipboard-read', 'clipboard-write'] });
  return watch(await c.newPage());
}
const seen = new WeakMap<Page, string[]>();
/** Gom lỗi trong bảng điều khiển để cuối bài kiểm một lần */
export function watch(p: Page) {
  if (seen.has(p)) return p;
  const errs: string[] = []; seen.set(p, errs);
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  return p;
}
export const clean = (p: Page) => expect(seen.get(p) ?? [], 'lỗi trong bảng điều khiển').toEqual([]);

export async function login(p: Page, who: string, password = PASSWORD) {
  watch(p);
  await p.goto('dang-nhap/');
  await p.getByLabel('Tên viết tắt của đơn vị').fill(who);
  await p.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(p).not.toHaveURL(/dang-nhap/);
}
/** Đóng các thông báo nổi đang chồng ở góc màn hình */
export const hideToasts = async (p: Page) => { const b = p.getByRole('button', { name: 'Ẩn', exact: true }); while (await b.count()) await b.last().click(); };
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function totp(key: string) {
  let bits = ''; for (const c of key) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const k = Buffer.from(bits.match(/.{8}/g)!.map((x) => parseInt(x, 2))), t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac('sha1', k).update(t).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Đăng nhập quản trị và bật mã hai lớp lần đầu, trả về khóa để sinh mã lần sau */
export async function loginAdmin(p: Page) {
  await login(p, 'quantri@mau.vn');
  await p.getByRole('button', { name: /Chép khóa để nhập tay/ }).click();
  const key = await p.evaluate(() => navigator.clipboard.readText());
  await p.getByLabel('Mã 6 số trong ứng dụng').fill(totp(key));
  await p.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(p.getByText('đơn chờ duyệt')).toBeVisible();
  return key;
}
/** Ảnh PNG 600×900 có chữ, vẽ ngay trong trình duyệt để mỗi lần một ảnh khác nhau */
export async function photo(p: Page, text: string) {
  const b64 = await p.evaluate((t) => { const c = document.createElement('canvas'); c.width = 600; c.height = 900; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 900); g.fillStyle = '#123'; g.font = '40px sans-serif'; g.fillText(t, 40, 200); return c.toDataURL('image/png').split(',')[1]; }, text);
  return { name: 'anh.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}
export const stall = (p: Page, n: number) => p.locator(`.stall[data-cart="${n}"]`);
/** Tải xong và các khối đã trượt vào chỗ. Tranh và mái hiên còn động thì không sao, trên đó không có chữ */
export const still = (p: Page) => p.waitForFunction(() => document.querySelector('h1, h2') && !document.querySelector('[aria-busy="true"]') && !document.getAnimations().some((a) => a.playState === 'running' && !(a.effect as KeyframeEffect).target?.closest('.gio, .awning')));
export const phone = (p: Page) => p.viewportSize()!.width < 600;
export const noSideScroll = async (p: Page) => expect(await p.evaluate(() => { const m = document.querySelector('main'); return Math.max(document.documentElement.scrollWidth - innerWidth, m ? m.scrollWidth - m.clientWidth : 0); }), 'cuộn ngang').toBeLessThanOrEqual(0);
/** Đặt cỡ chữ gốc của trình duyệt lên gấp đôi, như người mắt kém tự chỉnh trong cài đặt */
export const doubleText = async (p: Page) => (await p.context().newCDPSession(p)).send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
/** Chữ bị cắt, bị ép mỗi dòng một chữ cái, chồng lên nhau, nút lọt ra ngoài màn hình, hay nội dung bị khung trên dưới ép mất chỗ */
export const lostText = (p: Page) => p.evaluate(() => {
  const out: string[] = [], say = (k: string, t: string) => { const x = `${k}: ${t.trim().replace(/\s+/g, ' ').slice(0, 50)}`; if (!out.includes(x)) out.push(x); };
  const main = document.querySelector('main')!, view = main.getBoundingClientRect();
  if (getComputedStyle(main).overflowY === 'auto' && view.height < innerHeight * 0.35) say('khung ép nội dung', `còn ${Math.round(view.height)}/${innerHeight}px`);
  const rolling = (e: Element | null) => { for (; e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth && e !== main) return true; return false; };
  const boxes: { r: DOMRect; t: string; e: Element }[] = [];
  const walk = document.createTreeWalker(document.querySelector('#root')!, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement!, t = n.textContent!.trim();
    if (!t || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('svg, .sr-only, [aria-hidden="true"], option')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    const rs = [...g.getClientRects()].filter((r) => r.width > 1), size = parseFloat(getComputedStyle(e).fontSize);
    if (t.length > 7 && rs.length > 3 && Math.max(...rs.map((r) => r.width)) < size * 2.2) say('ép từng chữ cái', t);
    for (let q: Element | null = e; q && q !== main; q = q.parentElement) { const c = getComputedStyle(q); if (c.overflowX !== 'visible' && !/auto|scroll/.test(c.overflowX + c.overflowY) && q.clientWidth > 1 && (q.scrollWidth > q.clientWidth + 2 || q.scrollHeight > q.clientHeight + 6)) { say('bị cắt', t); break; } }
    if (!rolling(e)) for (const r of rs) if (r.right > innerWidth + 2 || r.left < -2) say('ra ngoài màn hình', t);
    let box: Element | null = e; while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;   // chữ đang cuộn khuất thì không tính
    const v = box?.getBoundingClientRect();
    for (const r of rs) if (!v || (r.bottom > v.top && r.top < v.bottom)) boxes.push({ r, t, e });
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j]; if (a.e === b.e || main.contains(a.e) !== main.contains(b.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 4 && h > Math.min(a.r.height, b.r.height) * 0.45) say('chồng nhau', a.t.slice(0, 20) + ' / ' + b.t.slice(0, 20));
  }
  return out;
});
