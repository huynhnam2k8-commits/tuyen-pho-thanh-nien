// Rớt mạng giữa chừng, máy chủ nghỉ, đăng xuất từ xa, web đổi bản: không mất phần đã làm, không trắng trang.
import { expect, test } from '@playwright/test';
import { clean, clock, device, login, photo, reset, sql, thu } from './tro-giup.ts';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await reset(); await clock('2026-12-25T13:20'); });

test('Ảnh biên lai: rớt mạng thì còn trên máy, mở lại web tự gửi tiếp; ảnh lên kho sạch EXIF và GPS', async ({ browser, page }) => {
  const u = await device(browser, page), [o] = await sql(`select id from public.orders where code = 'D022'`);
  await login(u, 'CAUTRE');
  await u.goto(`dang-ky/${o.id}/mat-hang`);
  // Ảnh JPEG có sẵn khối EXIF ghi tọa độ, như ảnh chụp bằng điện thoại
  const jpg = Buffer.from(await u.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 3200; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 2400, 3200); g.fillStyle = '#135'; g.font = '120px sans-serif'; g.fillText('Bien lai MAU', 200, 600); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }), 'base64');
  const exif = Buffer.from('Exif\0\0GPSLatitude 10.0341 GPSLongitude 105.7552', 'latin1'), head = Buffer.alloc(4); head.writeUInt16BE(0xffe1); head.writeUInt16BE(exif.length + 2, 2);
  const file = { name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpg.subarray(0, 2), head, exif, jpg.subarray(2)]) };

  await u.goto(`dang-ky/${o.id}/minh-chung`);
  await u.route('**/storage/v1/object/**', (r) => r.abort('connectionfailed'));
  await u.locator('input[type=file]').first().setInputFiles(file);
  await expect(u.getByRole('alert').getByRole('button', { name: 'Thử lại' })).toBeVisible({ timeout: 20_000 });
  expect((await sql(`select count(*)::int as n from public.payment_proofs where order_id = '${o.id}'`))[0].n).toBe(0);
  await u.unroute('**/storage/v1/object/**');
  await u.reload();                                                     // đóng web mở lại: ảnh vẫn còn, tự gửi tiếp
  await expect(u.getByText('Đã tải lên. Bấm vào ảnh để thay.')).toBeVisible({ timeout: 15_000 });
  const [x] = await sql(`select count(*)::int as so, max(length(body))::int as nang, count(*) filter (where position(convert_to('Exif', 'UTF8') in body) > 0 or position(convert_to('GPS', 'UTF8') in body) > 0)::int as con_gps from storage.objects where bucket_id = 'minh-chung' and name like '%${o.id}%'`);
  expect(x.so).toBe(2); expect(x.con_gps).toBe(0); expect(x.nang).toBeLessThan(1_000_000);
  expect((await sql(`select count(*)::int as n from public.payment_proofs where order_id = '${o.id}'`))[0].n).toBe(1);
  await u.context().close();
});

test('Phiếu kiểm tra điền lúc mất mạng tự gửi khi có mạng', async ({ browser, page }) => {
  const p = await device(browser, page), n = async () => (await sql(`select count(*)::int as n from public.inspections`))[0].n;
  await login(p, 'truc@mau.vn'); await p.goto('bql/truc');
  await expect(p.getByRole('button', { name: 'Kiểm tra', exact: true }).first()).toBeVisible();
  const before = await n();
  await p.context().setOffline(true);
  await p.getByRole('button', { name: 'Kiểm tra', exact: true }).first().click();
  await p.getByRole('button', { name: 'Đạt hết' }).click();
  await p.getByRole('button', { name: 'Lưu phiếu' }).click();
  await expect(p.getByText('Đang mất mạng, phiếu tự gửi khi có mạng')).toBeVisible({ timeout: 15_000 });
  expect(await n()).toBe(before);
  await p.context().setOffline(false);
  await expect.poll(n, { timeout: 15_000 }).toBe(before + 1);
  await p.context().close();
});

test('Mạng chậm: ảnh còn đang tải thì nút gửi chờ, phiếu gửi đi không thiếu ảnh', async ({ browser, page }) => {
  const p = await device(browser, page);
  await login(p, 'truc@mau.vn'); await p.goto('bql/truc');
  await p.route('**/storage/v1/object/**', async (r) => { await new Promise((f) => setTimeout(f, 1000)); await r.continue(); });
  await p.getByRole('button', { name: 'Kiểm tra', exact: true }).first().click();
  await p.getByRole('button', { name: 'Vắng', exact: true }).click();
  await p.getByLabel('Ghi chú').fill('Không thấy ai đứng quầy');
  await p.locator('input[type=file]').first().setInputFiles(await photo(p, 'GIAN TRONG'));
  await p.getByRole('button', { name: 'Lưu phiếu' }).click();
  await expect.poll(async () => (await sql(`select cardinality(photo_paths) as anh from public.inspections where note = 'Không thấy ai đứng quầy'`))[0]).toEqual({ anh: 1 });
  await p.context().close();
});

test('Người bán gõ giúp lúc mất mạng: phiếu nằm trong máy, có mạng tự gửi, chỉ một bản', async ({ browser, page }) => {
  const u = await device(browser, page), id = (await sql(`select mau.b(78, '1@T6C') as id`))[0].id, n = async () => (await sql(`select count(*)::int as n from public.buyer_records where student_code = '0009990001'`))[0].n;
  await login(u, 'SONGHAU'); await u.goto(`buoi-ban/${id}`);
  await expect(u.getByRole('button', { name: 'Gõ giúp' })).toBeVisible();
  await u.context().setOffline(true);
  await u.getByRole('button', { name: 'Gõ giúp' }).click();
  await u.getByLabel('Họ tên').fill('Người mẫu Mất mạng'); await u.getByLabel('MSSV').fill('0009990001'); await u.getByLabel(/Lớp/).fill('Y46A');
  await u.getByRole('button', { name: 'Ghi phiếu' }).click();
  await expect(u.getByText('Đang mất mạng, phiếu nằm tạm trong máy')).toBeVisible();
  expect(await n()).toBe(0);
  await u.context().setOffline(false);
  await expect.poll(n, { timeout: 20_000 }).toBe(1);
  await expect(u.getByText(/phiếu gõ lúc mất mạng/)).toBeHidden();
  expect(await u.evaluate(() => localStorage.getItem('tptn-phieu'))).toBeNull();
  await u.context().close();
});

test('Đăng xuất khỏi mọi thiết bị: máy kia về trang đăng nhập', async ({ browser, page }) => {
  const a = await device(browser, page), b = await device(browser, page);
  await login(a, 'HOASUNG'); await login(b, 'HOASUNG');
  await b.goto('don'); await expect(b.getByText('D017').first()).toBeVisible();
  await a.goto('them'); await a.getByRole('button', { name: 'Đăng xuất' }).click();
  await a.getByRole('button', { name: 'Đăng xuất khỏi mọi thiết bị' }).click();
  await expect(a.getByLabel('Tên viết tắt của đơn vị')).toBeVisible();
  await b.reload();
  await expect(b.getByLabel('Tên viết tắt của đơn vị')).toBeVisible();
  expect(await b.evaluate(() => localStorage.getItem('tptn-auth'))).toBeNull();
  for (const p of [a, b]) { clean(p); await p.context().close(); }
});

test('Dự án máy chủ tạm dừng: khách và đơn vị thấy "Web đang tạm nghỉ", không trắng trang, không bị đẩy ra đăng nhập lại', async ({ browser, page }) => {
  const u = await device(browser, page); await login(u, 'SONGHAU');
  await sql(`update public.settings set contact_phone = '0900 000 000'`);
  await u.goto('don'); await expect(u.getByText('D014').first()).toBeVisible();
  for (const p of [page, u]) await p.route('http://127.0.0.1:54329/**', (r) => r.fulfill({ status: 540, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"Project paused"}' }));
  await page.goto(''); await expect(page.getByText('Web đang tạm nghỉ')).toBeVisible();
  await u.reload(); await expect(u.getByText('Web đang tạm nghỉ')).toBeVisible();
  await expect(u.locator('a[href="tel:0900000000"]')).toBeVisible();   // số BQL nhớ từ lần vào trước, bấm là gọi
  await u.unroute('http://127.0.0.1:54329/**');
  await u.getByRole('button', { name: 'Thử lại' }).click();
  await expect(u.getByText('D014').first()).toBeVisible();
  await u.context().close();
});

test('Web đổi bản: máy còn chạy bản cũ mà thiếu tệp mã thì tự lấy bản mới, nút Tải lại cũng lấy được bản mới', async ({ browser, page }) => {
  const p = await device(browser, page), home = p.getByRole('navigation', { name: 'Mục chính' }).getByRole('link', { name: 'Sơ đồ' }).filter({ visible: true });
  const code = () => p.evaluate(() => document.querySelector<HTMLScriptElement>('script[type="module"]')!.src);
  /** Lần vào trước đã lâu: trình duyệt hết giữ tệp mã, chỉ còn khung nằm trong service worker */
  const later = async (moi: boolean) => {
    await p.waitForFunction(() => navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated'));
    await thu({ moi });
    await (await p.context().newCDPSession(p)).send('Network.clearBrowserCache');
  };
  await login(p, 'sodo@mau.vn');
  await expect(home).toBeVisible();
  await later(true);
  await p.reload();
  await expect(home).toBeVisible();
  expect(await code()).toMatch(/\.moi\.js$/);
  await expect(p.getByText('Trang này vừa gặp trục trặc')).toHaveCount(0);

  await later(false);
  await p.evaluate(() => sessionStorage.setItem('tptn-tai-lai', String(Date.now())));   // vừa tự tải lại xong thì không tự làm nữa
  await p.reload();
  await expect(p.getByText('Trang này vừa gặp trục trặc')).toBeVisible();
  await p.getByRole('button', { name: 'Tải lại' }).click();
  await expect(home).toBeVisible();
  expect(await code()).not.toMatch(/\.moi\.js$/);
  await p.context().close();
});
