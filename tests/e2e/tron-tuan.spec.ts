// Đi trọn một tuần trên trình duyệt: 9 bước, duyệt, trả lại và bổ sung, hủy và hoàn, đổi chỗ, buổi bán, người mua, báo cáo.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import { clean, clock, device, login, noSideScroll, phone, photo, reset, rpcAnon, sql, stall, still } from './tro-giup.ts';

test.describe.configure({ mode: 'serial' });
let unit: Page, fee: Page;
test.beforeAll(async () => {
  await reset(); await clock('2026-12-25T13:20');
  // Tài khoản số 0 giả, đúng bài thử ở mục 8.4
  await sql(`insert into public.payment_accounts (bank_bin, account_no, account_name) values ('970400', '0000000000', 'TAI KHOAN THU')`);
});
test.afterAll(async () => { await unit?.context().close(); await fee?.context().close(); });

/** Đọc PNG do canvas xuất ra (8 bit, không xen kẽ) để giải mã QR, không cần thêm thư viện ảnh */
function decodePng(b: Buffer) {
  let at = 8, w = 0, h = 0, ch = 4; const parts: Buffer[] = [];
  while (at < b.length) { const n = b.readUInt32BE(at), t = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 2 ? 3 : 4; } if (t === 'IDAT') parts.push(d); at += n + 12; }
  const raw = inflateSync(Buffer.concat(parts)), s = w * ch, out = new Uint8ClampedArray(w * h * 4), line = new Uint8Array(s), prev = new Uint8Array(s);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)];
    for (let x = 0; x < s; x++) { const a = x >= ch ? line[x - ch] : 0, u = prev[x], c = x >= ch ? prev[x - ch] : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); line[x] = raw[y * (s + 1) + 1 + x] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0); }
    for (let x = 0; x < w; x++) { out.set(line.subarray(x * ch, x * ch + 3), (y * w + x) * 4); out[(y * w + x) * 4 + 3] = 255; }
    prev.set(line);
  }
  return { data: out, width: w, height: h };
}
const readQr = (png: Buffer) => { const i = decodePng(png); return jsQR(i.data, i.width, i.height)!.data; };
const nav = (p: Page, name: string) => p.getByRole('navigation', { name: 'Mục chính' }).filter({ visible: true }).getByRole('link', { name }).click();

test('9 bước đăng ký, một đơn hai buổi, QR có sẵn tiền và nội dung', async ({ browser, page }) => {
  unit = await device(browser, page);
  await login(unit, 'VAMNANG');
  await expect(unit.getByText('Việc tiếp theo')).toBeVisible();
  await nav(unit, 'Đăng ký');
  await expect(unit.getByRole('heading', { name: 'Đăng ký tuần 79' })).toBeVisible();
  await expect(unit.getByText('đóng lúc 17h00')).toBeVisible();   // máy tính của bài thử đang ở múi giờ New York

  // Bước 1 đến 3
  await unit.getByRole('button', { name: /T3 29\/12/ }).click();
  await unit.getByRole('button', { name: /Buổi sáng/ }).click();
  await expect(stall(unit, 1)).toHaveAttribute('data-state', 'taken');
  if (phone(unit)) { for (const n of [1, 2, 3, 4, 5, 6]) await expect(stall(unit, n)).toBeInViewport({ ratio: 1 }); }
  await noSideScroll(unit);
  await stall(unit, 3).click();
  await expect(stall(unit, 3)).toHaveAttribute('aria-pressed', 'true');
  await unit.getByRole('button', { name: /T4 30\/12/ }).click();
  await stall(unit, 2).click();
  await expect(unit.getByText('2 lượt, bấm để xem')).toBeVisible();
  await expect(unit.getByText('50.000đ')).toBeVisible();
  await unit.getByRole('button', { name: 'Giữ xe', exact: true }).click();

  // Bước 4
  await expect(unit).toHaveURL(/mat-hang/);
  await expect(unit.locator('.xe-buoc')).toHaveAttribute('style', /--i: 4\b/);   // chiếc xe chạy theo sang bước 4
  await expect(unit.getByText(/Còn 1[45]:\d\d để gửi đơn/)).toBeVisible();
  await unit.getByLabel('Món 1').fill('Bia tươi');
  await expect(unit.getByText('Món này có thể thuộc hàng cấm.')).toBeVisible();
  await unit.getByLabel('Món 1').fill('Trà đào');
  await expect(unit.getByText('Món này có thể thuộc hàng cấm.')).toBeHidden();
  await unit.getByLabel('Giá bán').fill('15');
  await expect(unit.getByText('Hiểu là 15.000đ')).toBeVisible();
  await unit.getByRole('button', { name: 'Tiếp tục đóng phí' }).click();
  await expect(unit.getByText('Chọn Có hoặc Không')).toBeVisible();   // câu hỏi bếp và điện bắt buộc
  await unit.getByRole('radio', { name: 'Có', exact: true }).click();
  await unit.getByRole('button', { name: 'Bếp từ', exact: true }).click();
  await unit.getByRole('radio', { name: 'Có bình chữa cháy' }).click();
  await unit.getByRole('button', { name: 'Tiếp tục đóng phí' }).click();

  // Bước 5 đến 7
  await expect(unit).toHaveURL(/dong-phi/);
  await expect(unit.getByText('2 lượt × 25.000đ = 50.000đ')).toBeVisible();
  const [o] = await sql(`select o.code, o.transfer_text from public.orders o join public.units u on u.id = o.unit_id where u.code = 'VAMNANG' and o.status = 'draft'`);
  expect(o.transfer_text).toBe(`TPT_VAMNANG_2BUOI_${o.code}`);
  await expect(unit.getByText(o.transfer_text, { exact: true })).toBeVisible();
  await expect(unit.getByText('TAI KHOAN THU')).toBeVisible();
  await expect(unit.getByText('Buổi sáng, 7h00 đến 11h00, Thứ Ba, 29/12/2026')).toBeVisible();
  const [file] = await Promise.all([unit.waitForEvent('download'), unit.getByRole('button', { name: 'Lưu ảnh QR' }).click()]);
  const qr = readQr(readFileSync(await file.path()));
  expect(qr).toContain('5405' + '50000' + '5802VN');                   // đúng 50.000đ
  expect(qr).toContain(`08${String(o.transfer_text.length).padStart(2, '0')}${o.transfer_text}`);
  await unit.getByRole('button', { name: 'Tôi đã chuyển' }).click();

  // Bước 8, 9
  await expect(unit.getByText('Chưa có ảnh minh chứng')).toBeVisible();
  await expect(unit.getByRole('button', { name: 'Gửi đăng ký' })).toBeDisabled();
  await unit.locator('input[type=file]').setInputFiles(await photo(unit, 'BIEN LAI THU 50.000'));
  await expect(unit.getByText(/Xe được giữ tới 17h00/)).toBeVisible();
  await unit.getByRole('button', { name: 'Gửi đăng ký' }).click();
  await expect(unit.getByText(/Số thứ tự \d+/)).toBeVisible();
  await expect(unit.getByText('BQL sẽ công bố lúc 8h00 Thứ Bảy 26/12.')).toBeVisible();
  await expect(unit.getByText(/thanh toán thành công/i)).toHaveCount(0);
  clean(unit);
});

test('Thu phí trả lại để bổ sung, đơn vị sửa, thu phí duyệt', async ({ browser, page }) => {
  fee = await device(browser, page);
  await login(fee, 'thuphi@mau.vn');
  await nav(fee, 'Minh chứng');
  const find = async (name: string) => { for (let i = 0; i < 20 && !(await fee.locator('main').getByText(name).first().isVisible()); i++) { await fee.getByRole('button', { name: 'Sau', exact: true }).click(); await fee.waitForTimeout(120); } await expect(fee.locator('main').getByText(name).first()).toBeVisible(); };
  await find('Chi hội SV Vàm Nắng');
  await expect(fee.getByText('50.000đ').first()).toBeVisible();
  await expect(fee.locator('main img')).toBeVisible();
  await fee.getByRole('button', { name: 'Trả lại', exact: true }).click();
  await fee.getByRole('dialog').getByLabel(/Lý do/).selectOption({ label: 'Ảnh mờ, không đọc được' });
  await fee.getByRole('dialog').getByRole('button', { name: 'Trả lại cho đơn vị' }).click();
  await expect(fee.getByRole('dialog')).toBeHidden();

  await unit.goto('');
  await expect(unit.getByText(/cần bổ sung/i).first()).toBeVisible();
  await unit.getByRole('link', { name: 'Bổ sung ngay' }).click();
  await expect(unit.getByText('Ảnh mờ, không đọc được')).toBeVisible();
  await unit.locator('input[type=file]').setInputFiles(await photo(unit, 'BIEN LAI RO HON'));
  await expect(unit.getByText('Đã nộp minh chứng', { exact: true })).toBeVisible();
  await unit.getByRole('button', { name: /Gửi/ }).last().click();
  await expect(unit.getByText(/Số thứ tự \d+/)).toBeVisible();

  await fee.reload();
  await find('Chi hội SV Vàm Nắng');
  await fee.getByLabel('Số tiền thực nhận').fill('65000');            // chuyển dư 15.000đ
  await fee.getByRole('button', { name: 'Đã xác nhận', exact: true }).click();
  await fee.getByRole('button', { name: 'Vẫn xác nhận đơn' }).click();
  await expect.poll(async () => (await sql(`select o.status, (select sum(amount) from public.refunds r where r.order_id = o.id) as du from public.orders o join public.units u on u.id = o.unit_id where u.code = 'VAMNANG'`))[0]).toEqual({ status: 'approved', du: 15000 });
  clean(fee);
});

test('Hai máy cùng mở một buổi: máy kia thấy xe đổi trạng thái dưới 2 giây', async ({ browser, page }) => {
  const other = await device(browser, page);
  await login(other, 'XOMLUOI');                                       // đang bị cấm: xem được sơ đồ, không giữ được
  await other.goto('dang-ky/');
  await other.getByRole('button', { name: /T6 01\/01/ }).click(); await other.getByRole('button', { name: /Buổi chiều/ }).click();
  await expect(stall(other, 5)).toHaveAttribute('data-state', 'free');
  await other.waitForTimeout(800);                                     // chờ kênh tức thời nối xong
  await unit.goto('dang-ky/');
  await unit.getByRole('button', { name: /T6 01\/01/ }).click(); await unit.getByRole('button', { name: /Buổi chiều/ }).click();
  await stall(unit, 5).click();
  const t = Date.now();
  await unit.getByRole('button', { name: 'Giữ xe', exact: true }).click();
  await expect(stall(other, 5)).toHaveAttribute('data-state', 'held', { timeout: 2000 });
  console.log(`      máy thứ hai thấy xe bị giữ sau ${Date.now() - t}ms`);
  await expect(stall(other, 5)).toContainText('Đang giữ tạm');
  await expect(unit.getByText(/vừa có đơn vị khác giữ trước/)).toHaveCount(0);   // không báo nhầm chính mình
  await stall(other, 6).click();
  await other.getByRole('button', { name: 'Giữ xe', exact: true }).click();
  await expect(other.getByText(/tạm ngưng đăng ký tới hết tuần 79.*Bán hàng cấm/)).toBeVisible();
  clean(other);
  await other.context().close();
});

test('Hết giờ giữ mà đã chuyển tiền: lấy lại được xe', async () => {
  await expect(unit).toHaveURL(/mat-hang/);
  await clock('2026-12-25T13:50');
  await unit.reload();
  await expect(unit.getByRole('heading', { name: 'Hết giờ giữ xe' })).toBeVisible();
  await unit.getByRole('button', { name: 'Tôi đã chuyển tiền rồi' }).click();
  await unit.locator('input[type=file]').setInputFiles(await photo(unit, 'BIEN LAI MUON'));
  await expect(unit.getByText(/Xe được giữ tới 17h00/)).toBeVisible();
  // Có biên lai rồi thì khai món và gửi như thường
  await unit.getByRole('button', { name: 'Tiếp tục đóng phí' }).click();
  await expect(unit).toHaveURL(/dong-phi/);
  await unit.getByRole('button', { name: 'Tôi đã chuyển' }).click();
  await unit.getByRole('button', { name: 'Gửi đăng ký' }).click();
  await expect(unit.getByText(/Số thứ tự \d+/)).toBeVisible();
});

test('Sơ đồ: chuyển chỗ và hoán đổi; xin hủy thì hoàn phí', async ({ browser, page }) => {
  const map = await device(browser, page);
  await login(map, 'sodo@mau.vn');
  await nav(map, 'Sơ đồ');
  await expect(map.getByRole('heading', { name: 'Sơ đồ tuần' })).toBeVisible();
  const at = async (code: string) => (await sql(`select b.cart_id as xe, s.date::text as ngay, s.part from public.bookings b join public.sessions s on s.id = b.session_id join public.units u on u.id = b.unit_id join public.weeks w on w.id = s.week_id where u.code = $1 and b.active and w.week_no = 79 order by s.starts_at limit 1`, [code]))[0];
  expect(await at('TOSEN')).toEqual({ xe: 6, ngay: '2026-12-28', part: 'S' });
  if (phone(map)) {                                                    // điện thoại: bấm xe rồi Chuyển tới
    await stall(map, 6).filter({ visible: true }).click();
    await map.getByRole('button', { name: 'Chuyển tới' }).click();
    await expect(map.getByText('Đang chuyển')).toBeVisible();
    await stall(map, 5).filter({ visible: true }).click();
  } else {                                                             // máy tính: kéo thả, chờ bảng trượt vào chỗ đã
    await still(map);
    await map.locator('table button', { hasText: 'Tơ Sen' }).dragTo(map.locator('table button', { hasText: 'Cây Xanh' }));
  }
  await expect(map.getByRole('dialog', { name: 'Hoán đổi hai đơn vị' })).toBeVisible();
  await map.getByRole('button', { name: 'Xác nhận đổi' }).click();
  await expect.poll(() => at('TOSEN')).toEqual({ xe: 5, ngay: '2026-12-28', part: 'S' });
  expect((await at('CAYXANH')).xe).toBe(6);

  await nav(map, 'Yêu cầu');
  const ask = map.locator('section', { hasText: 'Trùng lịch thi giữa kỳ' }).last();
  await ask.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  await expect(map.getByRole('dialog').getByLabel('Hoàn phí')).toHaveValue('25.000đ');   // báo trước hơn 24 giờ
  await map.getByRole('button', { name: 'Đồng ý và làm luôn' }).click();
  await expect(map.getByRole('dialog')).toBeHidden();
  expect((await sql(`select count(*)::int as n from public.refunds where reason = 'cancelled' and amount = 25000 and status = 'pending'`))[0].n).toBe(1);

  await fee.goto('bql/hoan-phi');
  await fee.getByRole('button', { name: /CLB Trà Chiều.*25\.000đ/s }).click();
  await fee.getByRole('button', { name: 'Đã hoàn', exact: true }).click();
  await expect(fee.getByRole('dialog')).toBeHidden();
  expect((await sql(`select count(*)::int as n from public.refunds where amount = 25000 and status = 'done'`))[0].n).toBe(1);
  clean(map);
  await map.context().close();
});

test('Hàng chờ: xếp tự động rồi áp dụng', async ({ browser, page }) => {
  await sql(`select mau.ok(id, '2026-12-25 20:00+07') from public.orders where status = 'submitted' and week_id = mau.w(79)`);
  await clock('2026-12-25T21:00');
  const map = await device(browser, page);
  await login(map, 'sodo@mau.vn');
  await map.goto('bql/so-do?tab=hang-cho');
  await map.getByRole('button', { name: 'Xếp tự động', exact: true }).click();
  await expect(map.getByText('Đổi buổi')).toBeVisible();               // Lá Dừa chịu buổi khác
  await expect(map.locator('option', { hasText: 'Chưa có chỗ: Buổi đã kín' })).toHaveCount(1);   // Vàm Nắng chỉ nhận đúng buổi
  await map.getByRole('button', { name: /Áp dụng 1 chỗ/ }).click();
  await expect.poll(async () => (await sql(`select o.status from public.orders o join public.units u on u.id = o.unit_id where u.code = 'LADUA' and o.week_id = mau.w(79)`))[0]?.status).toBe('awaiting_payment');
  clean(map);
  await map.context().close();
});

test('8h00 thứ Bảy công bố; sau đó đổi chỗ phải qua Trưởng BQL', async ({ browser, page }) => {
  await clock('2026-12-26T08:05');
  const guest = await device(browser, page);
  await guest.goto('');
  await expect(guest.getByText('Tuần 79').first()).toBeVisible();
  await unit.goto('don/');
  await expect(unit.getByText('Đã xác nhận').first()).toBeVisible();
  await expect(unit.getByText('Chờ đóng phí')).toHaveCount(0);
  const map = await device(browser, page);
  await login(map, 'sodo@mau.vn'); await map.goto('bql/so-do');
  await map.getByRole('button', { name: /Tuần 79/ }).click();
  if (phone(map)) { await stall(map, 5).filter({ visible: true }).click(); await map.getByRole('button', { name: 'Chuyển tới' }).click(); await map.getByRole('button', { name: /T2 28\/12 chiều/ }).click(); await stall(map, 4).filter({ visible: true }).click(); }
  else { await still(map); await map.locator('table button', { hasText: 'Tơ Sen' }).dragTo(map.getByRole('button', { name: 'Xe số 4, chiều Thứ Hai 28/12, trống' })); }
  await map.getByRole('button', { name: 'Gửi Trưởng BQL xác nhận' }).click();
  await expect(map.getByRole('dialog')).toBeHidden();
  const where = () => sql(`select b.cart_id as xe, s.part from public.bookings b join public.sessions s on s.id = b.session_id join public.units u on u.id = b.unit_id where u.code = 'TOSEN' and b.active and s.week_id = mau.w(79)`).then((r) => r[0]);
  expect(await where()).toEqual({ xe: 5, part: 'S' });                 // danh sách công khai chưa đổi
  const head = await device(browser, page);
  await login(head, 'truong@mau.vn');
  await expect(head.getByText('thay đổi chờ bạn xác nhận')).toBeVisible();
  await head.goto('bql/so-do'); await head.getByRole('button', { name: /Tuần 79/ }).click(); await head.getByRole('button', { name: /Thay đổi sau công bố/ }).click();
  await head.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect.poll(where).toEqual({ xe: 4, part: 'C' });
  for (const p of [guest, map, head]) { clean(p); await p.context().close(); }
});

test('Trọn một buổi bán: nhận xe, bày hàng, người mua trên máy thứ hai, dọn và báo cáo', async ({ browser, page }) => {
  const id = (await sql(`select mau.b(79, '2@T2S') as id`))[0].id;
  await clock('2026-12-28T06:40');
  const seller = await device(browser, page);
  await login(seller, 'SONGHAU');
  await expect(seller.getByRole('link', { name: 'Nhận xe', exact: true })).toBeVisible();
  await seller.getByRole('link', { name: 'Nhận xe', exact: true }).click();
  await seller.getByRole('button', { name: '3', exact: true }).click();
  await expect(seller.getByText('Đây là xe số 3, của bạn là xe số 2.')).toBeVisible();
  await seller.getByRole('button', { name: '2', exact: true }).click();
  await seller.getByRole('radio', { name: 'Bình thường' }).click();
  await seller.getByRole('button', { name: 'Đã nhận xe số 2' }).click();
  // Bày hàng: bảng giá đúng món đã khai
  await expect(seller.getByText('Bán đúng món, đúng giá này')).toBeVisible();
  await seller.getByRole('button', { name: /Bảng giá để in/ }).click();
  await expect(seller.getByText('Bánh rượu nếp').last()).toBeVisible();
  const [picture] = await Promise.all([seller.waitForEvent('download'), seller.getByRole('button', { name: 'Lưu ảnh' }).click()]);
  expect(decodePng(readFileSync(await picture.path()))).toMatchObject({ width: 1240, height: 1754 });
  await seller.keyboard.press('Escape');
  await seller.getByRole('button', { name: 'Sẵn sàng bán' }).click();
  await expect(seller.getByText(/Đã sẵn sàng lúc 6h4\d/)).toBeVisible();

  // Chưa tới 7h00 thì mã chưa nhận phiếu
  await clock('2026-12-28T07:10');
  await seller.reload();
  await seller.getByRole('button', { name: 'Ghi người mua' }).click();
  const link = readQr(await seller.getByRole('img', { name: 'Mã ghi người mua của buổi này' }).screenshot());
  expect(link).toMatch(/\/tuyen-pho-thanh-nien\/m\/#[\w-]+$/);
  const buyer = await device(browser, page);
  await buyer.goto(link);
  await expect(buyer.getByRole('heading', { name: 'Chi hội SV Sông Hậu' })).toBeVisible();
  const hint = (label: string) => buyer.getByLabel(label).evaluate((e: HTMLInputElement) => e.validationMessage);
  await buyer.getByRole('button', { name: 'Gửi' }).click();
  expect(await hint('Họ tên')).toBe('Bạn điền ô này nhé.');
  await buyer.getByLabel('Họ tên').fill('Nguyễn Thử Một');
  await buyer.getByLabel('MSSV').fill('CT12');
  await buyer.getByRole('button', { name: 'Gửi' }).click();
  expect(await hint('MSSV')).toBe('MSSV chỉ có chữ số, ghi đủ như trên thẻ sinh viên.');
  await buyer.getByLabel('MSSV').fill('0001234567');
  await buyer.getByLabel('Lớp hoặc khóa').fill('YK48');
  const t = Date.now();
  await buyer.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(buyer.getByText('Chờ người bán xác nhận')).toBeVisible();
  const sheet = seller.getByRole('dialog');                            // phiếu hiện ngay dưới mã đang đưa cho khách
  await expect(sheet.getByText('Nguyễn Thử Một')).toBeVisible({ timeout: 4000 });
  console.log(`      phiếu tới máy người bán sau ${Date.now() - t}ms`);
  await expect(seller.getByText('0001234567')).toHaveCount(0);         // người bán chỉ thấy 4 số cuối
  await expect(sheet.getByText(/4567/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Đã bán' }).click();
  await expect(buyer.getByText('Đã ghi nhận', { exact: true })).toBeVisible({ timeout: 8000 });
  await noSideScroll(buyer);
  clean(buyer);

  // Người trực kiểm tra
  const duty = await device(browser, page);
  await login(duty, 'truc@mau.vn'); await duty.goto('bql/truc');
  await duty.locator('section', { hasText: 'Chi hội SV Sông Hậu' }).last().getByRole('button', { name: 'Kiểm tra' }).click();
  await duty.getByRole('button', { name: 'Đạt hết' }).click();
  await duty.getByRole('button', { name: 'Lưu phiếu' }).click();
  await expect(duty.getByText(/Đã kiểm 7h1\d, đạt hết/)).toBeVisible();

  // Đúng 11h00: ngưng nhận phiếu, chuyển sang dọn dẹp
  await clock('2026-12-28T11:02');
  await buyer.reload();
  await expect(buyer.getByText(/chưa tới giờ hoặc đã hết giờ ghi nhận/)).toBeVisible();
  await seller.goto(`buoi-ban/${id}`);
  await expect(seller.getByText('Nhận báo cáo thêm')).toBeVisible();
  const files = seller.locator('input[type=file]');
  await files.nth(0).setInputFiles(await photo(seller, 'DA DON SACH'));
  await files.nth(1).setInputFiles(await photo(seller, 'XE DA TRA'));
  await seller.getByRole('radio', { name: 'Bình thường' }).last().click();
  await seller.getByRole('radio', { name: 'Ổn' }).click();
  await seller.getByText('Đã dọn sạch và trả xe về kho').click();
  await seller.getByRole('button', { name: 'Gửi báo cáo' }).click();
  await expect.poll(async () => (await sql(`select is_late from public.session_reports where booking_id = $1 and submitted_at is not null`, [id]))[0]).toEqual({ is_late: false });

  await duty.goto('bql/bao-cao');
  await duty.locator('section', { hasText: 'Xe 2: Chi hội SV Sông Hậu' }).last().getByRole('button', { name: 'Đạt', exact: true }).click();
  await expect.poll(async () => (await sql(`select review from public.session_reports where booking_id = $1`, [id]))[0].review).toBe('ok');
  for (const p of [seller, buyer, duty]) { clean(p); await p.context().close(); }
});

test('Gọi thẳng API không vượt được luật', async () => {
  const code = async (r: Promise<Response>) => { const x = await r; return x.ok ? 'OK' : (await x.json()).message; };
  expect(await code(rpcAnon('get_buyer_overview', { p_from: '2026-01-01', p_to: '2027-01-01' }))).toMatch(/permission denied/);
  const r = await fetch('http://127.0.0.1:54329/rest/v1/orders', { headers: { apikey: 'x' } });
  expect(r.status).toBe(401);
});
