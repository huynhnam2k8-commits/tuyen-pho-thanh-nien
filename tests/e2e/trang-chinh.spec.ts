// Trang chính trả lời được: khi nào đăng ký, bấm vào đâu, nhắn ai. Mở thẳng trang con không bị kẹt.
import { expect, test, type Page } from '@playwright/test';
import { clean, clock, device, noSideScroll, PASSWORD, reset, sql, stall, thu, watch } from './tro-giup.ts';

const card = (p: Page) => p.getByRole('region', { name: 'Đăng ký xe' });
/** Đặt giờ máy chủ tới từng giây, để trang tự qua mốc trong lúc bài thử ngồi chờ */
const second = (vn: string) => thu({ clock: vn + '+07:00' });
test.beforeEach(({ page }) => { watch(page); });
test.afterEach(({ page }) => clean(page));
test.afterAll(reset);

test('Thẻ đăng ký tự đổi đúng 13h00 và 17h00 khi trang để yên; đăng nhập xong vào thẳng trang đăng ký', async ({ browser, page }) => {
  await reset(); await second('2027-01-01T12:59:45');
  await page.goto('');
  await expect(card(page)).toContainText('Đăng ký xe tuần 80');
  await expect(card(page)).toContainText('Mở 13h00 Thứ Sáu 01/01, đóng 17h00. Lệ phí 25.000đ mỗi xe, mỗi buổi.');
  await expect(card(page).getByRole('link', { name: 'Xem cách đăng ký' })).toHaveAttribute('href', /\/quy-trinh$/);
  await page.evaluate(() => { (window as any).chuaTaiLai = true; });
  await expect(card(page)).toContainText('Đang nhận đăng ký tuần 80', { timeout: 25_000 });
  await expect(card(page)).toContainText(/Còn 3 giờ 59 phút\. Lệ phí 25\.000đ mỗi xe, mỗi buổi\./);
  expect(await page.evaluate(() => (window as any).chuaTaiLai)).toBe(true);
  await card(page).getByRole('link', { name: 'Đăng ký xe' }).click();
  await expect(page).toHaveURL(/dang-nhap/);
  await page.getByLabel('Tên viết tắt của đơn vị').fill('SONGHAU');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dang-ky$/);

  const g = await device(browser, page);
  await second('2027-01-01T16:59:50');
  await g.goto('');
  await expect(card(g)).toContainText('Đang nhận đăng ký tuần 80');
  await expect(card(g)).toContainText('Đăng ký xe tuần 81', { timeout: 30_000 });   // đóng rồi thì báo đợt kế
  // Máy chủ chưa có ô lệ phí thì chỉ giấu câu lệ phí
  await g.route('**/rpc/get_public_today', async (r) => { const res = await r.fetch(), d = await res.json(); delete d.registration.fee; await r.fulfill({ response: res, json: d }); });
  await g.reload();
  await expect(card(g)).toContainText('Mở 13h00 Thứ Sáu 08/01, đóng 17h00.');
  await expect(card(g)).not.toContainText('Lệ phí');
  clean(g); await g.context().close();
});

test('Bấm xe nào cũng có trả lời: xe trống, xe đang sửa, buổi khóa; bàn phím mở và đóng được', async ({ page }) => {
  await reset(); await clock('2026-12-26T09:00');
  const box = page.getByRole('dialog');
  await page.goto('');
  for (let n = 1; n <= 6; n++) {
    await stall(page, n).click();
    await expect(box).toContainText(`Xe số ${n}, buổi sáng T2 28/12 chưa có gian hàng.`);
    await expect(box.getByRole('link', { name: 'Đăng ký xe' })).toHaveCount(0);            // chưa tới giờ đăng ký
    await expect(box.getByRole('button', { name: /Báo cho BQL/ })).toHaveCount(0);         // không phải giờ bán
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
  }
  await stall(page, 4).focus(); await page.keyboard.press('Enter');
  await expect(box).toContainText('Xe số 4, buổi sáng T2 28/12 chưa có gian hàng.');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0); await expect(stall(page, 4)).toBeFocused();

  await sql('update public.carts set active = false where id = 2');
  await page.reload();
  await stall(page, 2).click();
  await expect(box).toContainText('Xe đang sửa, buổi sáng T2 28/12 không nhận gian hàng.');
  await sql(`update public.sessions set locked_reason = 'nghỉ Tết Dương lịch' where date = '2026-12-28' and part = 'S'`);
  await page.reload();
  await stall(page, 5).click();
  await expect(box).toContainText('Buổi này không bán: nghỉ Tết Dương lịch.');

  // Đang bán mà cũng đang nhận đăng ký thì có đủ hai lối đi tiếp
  await reset(); await clock('2026-12-25T13:20');
  await page.goto('');
  await stall(page, 6).click();
  await expect(box.getByRole('link', { name: 'Đăng ký xe' })).toHaveAttribute('href', /\/dang-ky$/);
  await box.getByRole('button', { name: /Báo cho BQL/ }).click();
  await expect(page.getByRole('dialog', { name: 'Báo tin về xe số 6' })).toBeVisible();
});

test('Mở thẳng trang con: Quay lại về trang chính, thẻ trình duyệt mang tên trang', async ({ page }) => {
  for (const [path, title] of [['noi-quy/', 'Nội quy chung'], ['quy-trinh/', 'Quy trình'], ['quyen-rieng-tu/', 'Quyền riêng tư'], ['xe/3/', 'Xe số 3']]) {
    const tab = await page.context().newPage();
    await tab.goto(path);
    await expect(tab, path).toHaveTitle(`${title} | Tuyến phố Thanh niên`);
    await tab.getByRole('button', { name: 'Quay lại' }).click();
    await expect(card(tab), path).toBeVisible();
    await expect(tab).toHaveTitle('Tuyến phố Thanh niên');
    await tab.close();
  }
  await page.goto('');
  await page.getByRole('link', { name: /Quyền riêng tư/ }).click();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page).toHaveURL(/tuyen-pho-thanh-nien\/$/);
});

test('Câu nào bảo nhắn BQL cũng có số bấm được; chưa để liên hệ thì chỉ người khác để hỏi', async ({ page }) => {
  const nobody = 'BQL chưa để liên hệ trên web, bạn hỏi người gửi link kích hoạt cho đơn vị nhé.', paths = ['dang-nhap/', 'kich-hoat/#hong', 'quyen-rieng-tu/'];
  await sql('update public.settings set contact_name = null, contact_phone = null, contact_email = null, contact_zalo = null');
  for (const x of paths) { await page.goto(x); await page.reload(); await expect(page.getByText(nobody), x).toBeVisible(); await expect(page.getByText(/[Nn]hắn BQL/), x).toHaveCount(0); }
  await sql(`update public.settings set contact_name = 'Trực mẫu', contact_phone = '0900 000 000', contact_zalo = '0900 000 000'`);
  for (const x of paths) {
    await page.goto(x); await page.reload();
    await expect(page.locator('main a[href="tel:0900000000"]').first(), x).toBeVisible(); await expect(page.locator('main a[href="https://zalo.me/0900000000"]').first(), x).toBeVisible();
    await expect(page.getByText(nobody), x).toHaveCount(0);
  }
  // Mã người mua đã đổi: có lối về, đầu trang cùng màu với mùa đang dùng, vẫn không kéo theo React
  const scripts: string[] = []; page.on('request', (r) => { if (r.resourceType() === 'script') scripts.push(r.url()); });
  await page.goto('m/#hong');
  await expect(page.getByRole('alert')).toContainText('Mã này đã đổi.');
  const head = await page.locator('header').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(scripts.length).toBeLessThanOrEqual(2);
  await page.getByRole('link', { name: 'Về trang Tuyến phố Thanh niên' }).click();
  await expect(card(page)).toBeVisible();
  expect(await page.locator('header').first().evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(head);
});

test('Thẻ đăng ký thấp: rộng 375px vẫn ló hai hàng xe khi chưa cuộn; không cỡ màn nào tràn ngang', async ({ page }) => {
  await clock('2026-12-26T09:00');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('');
  await expect(card(page)).toBeVisible();
  const second = (await stall(page, 2).boundingBox())!;
  if (await stall(page, 1).boundingBox().then((b) => b!.y < second.y)) expect(second.y + 40).toBeLessThan(667);
  for (const width of [360, 375, 500, 1440]) { await page.setViewportSize({ width, height: 800 }); await noSideScroll(page); }
});

test('Tranh sáng tối theo giờ máy chủ, trang để yên vẫn tự đổi', async ({ page }) => {
  await clock('2027-01-05T16:00');
  await page.clock.install({ time: '2027-01-05T16:00:00+07:00' });
  await page.goto('');
  await expect(card(page)).toBeVisible();
  const scene = page.locator('.scene'), lamp = () => page.locator('.den').evaluate((e) => Number(getComputedStyle(e).opacity));
  await expect(scene).not.toHaveAttribute('data-luc', /./);
  expect(await lamp()).toBe(0);
  await clock('2027-01-05T17:45'); await page.clock.fastForward('01:45:00');
  await expect(scene).toHaveAttribute('data-luc', 'chang-vang');
  await clock('2027-01-05T19:30'); await page.clock.fastForward('01:45:00');
  await expect(scene).toHaveAttribute('data-luc', 'toi');
  expect(await lamp()).toBe(1);
});
