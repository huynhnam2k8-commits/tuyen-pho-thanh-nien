// Khách, đường dẫn trên GitHub Pages, cỡ màn hình, trợ năng, mất mạng, nhúng khung.
import { createServer } from 'node:http';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, test, type Page } from '@playwright/test';
import { clean, clock, device, doubleText, login, loginAdmin, lostText, noSideScroll, reset, sql, stall, still, thu, watch } from './tro-giup.ts';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await reset(); await clock('2026-12-25T13:20'); });

/** Lỗi trợ năng theo WCAG 2.1 mức AA mà công cụ axe dò được */
const axe = async (p: Page, where: string) => {
  await still(p);   // chữ đang mờ dần hiện lên thì chưa đủ độ tương phản
  return (await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 200)).join(' | ')}`);
};

test('Khách thấy hôm nay bán gì, không cần đăng nhập', async ({ page }) => {
  watch(page);
  const calls: string[] = [];
  page.on('request', (r) => calls.push(r.url()));
  await page.goto('');
  await expect(page.getByText('Hôm nay bán gì')).toBeVisible();
  await expect(stall(page, 1)).toHaveAttribute('data-state', 'confirmed');
  await stall(page, 1).click();
  await expect(page.getByRole('dialog').getByText('Trà tắc')).toBeVisible();
  await expect(page.getByRole('dialog').getByText(/0900/)).toHaveCount(0);   // không lộ số điện thoại
  await page.keyboard.press('Escape');
  expect(await axe(page, 'trang khách')).toEqual([]);
  expect(calls.filter((u) => /auth\/v1|realtime|backend-|bql-/.test(u))).toEqual([]);   // khách không tải phần đăng nhập, phần BQL
  // Đi giữa các xe bằng phím mũi tên
  await stall(page, 1).focus(); await page.keyboard.press('ArrowRight');
  await expect(page.locator('.stall:focus')).toHaveCount(1); await expect(stall(page, 1)).not.toBeFocused();
  clean(page);
});

test('Mã dán trên xe và các trang mở thẳng trả mã 200; tải lại ở trang bất kỳ vẫn đúng trang', async ({ page, request }) => {
  for (const p of ['', 'xe/1/', 'xe/2/', 'xe/3/', 'xe/4/', 'xe/5/', 'xe/6/', 'm/', 'kich-hoat/', 'noi-quy/', 'quy-trinh/', 'quyen-rieng-tu/', 'dang-nhap/', 'xin-mo-tai-khoan/']) expect((await request.get(p)).status(), p).toBe(200);
  await page.goto('xe/3/');
  await expect(page.getByRole('heading', { name: 'Xe số 3' })).toBeVisible();
  await expect(page.getByText('CLB Guitar Phù Sa')).toBeVisible();
  await expect(page.getByText('25.000đ').first()).toBeVisible();
  await expect(page.locator('input')).toHaveCount(0);                    // không có đường nào ghi phiếu người mua từ mã này
  await page.goto('noi-quy/');
  await expect(page.getByText('Nội quy chung: đang cập nhật')).toBeVisible();   // BQL chưa đăng văn bản thì nói rõ, không quay tải mãi
  await login(page, 'SONGHAU');
  await page.goto('don/');
  await page.getByRole('link', { name: /D014|Xe số 2, sáng Thứ Hai/ }).first().click();
  await page.waitForURL(/\/don\/[0-9a-f-]{36}$/);
  const url = page.url();
  await page.reload();                                                  // GitHub trả 404.html, web vẫn mở đúng đơn
  expect(page.url()).toBe(url);
  await expect(page.getByText('D014').first()).toBeVisible();
});

/** Mọi màn chính của khách, đơn vị và quản trị, đã đăng nhập sẵn */
async function everyScreen(browser: Browser, page: Page): Promise<[Page, string[]][]> {
  const g = await device(browser, page), u = await device(browser, page), b = await device(browser, page);
  await login(u, 'SONGHAU');
  await sql(`update auth.users set factor_secret = null, factor_ok = false where email = 'quantri@mau.vn'`);   // bài trước đã bật mã hai lớp
  await loginAdmin(b);
  const id = (await sql(`select id from public.orders where code = 'D014'`))[0].id, sale = (await sql(`select mau.b(78, '1@T6C') as id`))[0].id;
  return [[g, ['', 'xe/3/', 'dang-nhap/', 'xin-mo-tai-khoan/', 'quy-trinh/']],
    [u, ['', 'dang-ky', 'don', `don/${id}`, 'don/yeu-cau', 'buoi-ban', `buoi-ban/${sale}`, 'them', 'them/thong-bao', 'them/don-vi', 'them/chap-hanh', 'them/mat-khau', 'noi-quy', 'quyen-rieng-tu']],
    [b, ['bql', 'bql/so-do', 'bql/minh-chung', 'bql/yeu-cau', 'bql/hoan-phi', 'bql/bao-cao', 'bql/truc', 'bql/truc?tab=vi-pham', 'bql/phan-cong', 'bql/xe', 'bql/nguoi-mua', 'bql/don-vi', 'bql/thong-bao', 'bql/thong-ke', 'bql/nhat-ky', 'bql/thiet-lap', 'bql/them']]];
}

test('Đúng ở mọi cỡ màn hình, không cuộn ngang; trợ năng của các màn chính', async ({ browser, page }) => {
  test.setTimeout(240_000);
  const bad: string[] = [], screens = await everyScreen(browser, page);
  for (const [p, list] of screens) for (const s of list) {
    await p.goto(s);
    await still(p).catch(() => bad.push(`${s}: tải mãi không xong`));
    for (const w of [360, 390, 768, 1024, 1440]) { await p.setViewportSize({ width: w, height: 844 }); await noSideScroll(p).catch(() => bad.push(`${s}: cuộn ngang ở ${w}px`)); }
    await p.setViewportSize(page.viewportSize()!);
    bad.push(...await axe(p, s));
  }
  expect(bad).toEqual([]);
  for (const [p] of screens) { clean(p); await p.context().close(); }
});

test('Phóng chữ 200%: không mất chữ, không chồng nhau, nút vẫn trong màn hình', async ({ browser, page }) => {
  test.setTimeout(240_000);
  const bad: string[] = [], screens = await everyScreen(browser, page);
  for (const [p, list] of screens) {
    await doubleText(p);
    for (const s of list) { await p.goto(s); await still(p).catch(() => bad.push(`${s}: tải mãi không xong`)); bad.push(...(await lostText(p)).map((x) => `/${s} ${x}`)); }
    await p.context().close();
  }
  expect(bad).toEqual([]);
});

test('Mất mạng: còn khung và dữ liệu cũ, có thanh báo; có mạng lại thì chạy tiếp', async ({ page, context }) => {
  await page.goto('');
  await expect(page.getByText('Hôm nay bán gì')).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker?.ready.then((r) => r.active?.state === 'activated'));
  await page.waitForTimeout(1500);
  const names = await page.evaluate(async () => caches.keys());
  expect(names.length).toBeGreaterThan(0); expect(names.every((n) => n.startsWith('tptn'))).toBe(true);
  expect(await page.evaluate(async () => { const out: string[] = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url); return out.filter((u) => /rest\/v1|storage\/v1|\/m\//.test(u)); })).toEqual([]);   // không lưu phản hồi máy chủ
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/Mất mạng, đang hiện dữ liệu lúc/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tuyến phố Thanh niên' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/Mất mạng/)).toBeHidden();
  await expect(page.getByText('Hôm nay bán gì')).toBeVisible({ timeout: 15_000 });
});

test('Quá tải thì tự thử lại, nhúng trong khung web khác thì không vẽ giao diện', async ({ page }) => {
  await thu({ down: true });
  await page.goto('');
  await expect(page.getByText('Đang đông, bạn thử lại sau vài giây nhé.')).toBeVisible({ timeout: 15_000 });
  await thu({ down: false });
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Hôm nay bán gì')).toBeVisible();
  const other = createServer((_, r) => r.setHeader('content-type', 'text/html').end('<iframe src="http://127.0.0.1:4180/tuyen-pho-thanh-nien/" width="380" height="600"></iframe>')).listen(4199, '127.0.0.1');
  await page.goto('http://127.0.0.1:4199/');
  await expect(page.frameLocator('iframe').getByRole('link', { name: 'Mở Tuyến phố Thanh niên ở tab mới' })).toBeVisible();
  await expect(page.frameLocator('iframe').getByText('Đăng nhập')).toHaveCount(0);
  other.close();
});

test('Phông nền có ngay từ khung hình đầu và tự đổi khi qua nửa đêm', async ({ page }) => {
  watch(page);
  await clock('2027-02-15T23:58');
  await page.clock.install({ time: '2027-02-15T23:58:00+07:00' });
  const root = page.locator('html');
  await page.route('**/*.js', (r) => r.abort());
  await page.goto('');
  await expect(root).toHaveAttribute('data-phong', 'tet');   // chưa tải mã nào mà đã đúng phông
  await page.unroute('**/*.js');
  await page.goto('');
  await expect(page.getByText('Chúc mừng năm mới Đinh Mùi')).toBeVisible();
  expect(await axe(page, 'phông Tết')).toEqual([]);
  await clock('2027-02-16T00:01');
  await page.clock.fastForward('03:00');
  await expect(root).toHaveAttribute('data-phong', 'xuan');
  await expect(page.getByText('Chúc mừng năm mới')).toHaveCount(0);
  await reset(); await clock('2026-12-25T13:20');
});

test('Chuyển động: cơn gió lặng trong 5 giây, chạm thì thổi lại; màn trượt đúng hướng; máy giảm chuyển động thì chỉ mờ dần', async ({ page }) => {
  watch(page);
  const wind = () => page.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect).target?.closest('.scene')).map((a) => Number(a.effect!.getComputedTiming().endTime)));
  await page.goto('');
  await expect.poll(async () => (await wind()).length).toBeGreaterThan(10);
  expect(Math.max(...await wind())).toBeLessThanOrEqual(5000);   // tự chạy lâu hơn 5 giây thì phải có nút dừng (WCAG 2.2.2)
  await expect.poll(async () => (await wind()).length).toBe(0);
  await page.locator('.scene').click();
  expect((await wind()).length).toBeGreaterThan(10);

  const root = page.locator('html'), rules = page.getByRole('link', { name: /Nội quy chung/ });
  await rules.click();
  await expect(root).toHaveAttribute('data-huong', 'toi');
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(root).toHaveAttribute('data-huong', 'lui');
  await rules.click();
  await expect(page.getByRole('heading', { name: 'Nội quy chung' })).toBeVisible();
  await page.goBack();
  await expect(root).toHaveAttribute('data-huong', 'dung');   // máy đã có hình vuốt lùi riêng

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const names = (window as any).chay = [] as string[];
    addEventListener('animationstart', (e) => { const s = getComputedStyle(e.target as Element, e.pseudoElement || null), i = s.animationName.split(', ').indexOf(e.animationName); if (parseFloat(s.animationDuration.split(', ')[i]) > 0.01) names.push(e.animationName); }, true);
  });
  await page.goto('');
  await expect(stall(page, 1)).toHaveAttribute('data-state', 'confirmed');
  await page.waitForTimeout(600);
  expect([...new Set(await page.evaluate(() => (window as any).chay))]).toEqual(['fade-in']);
  clean(page);
});
