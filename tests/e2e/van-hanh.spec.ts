// Việc hằng ngày của BQL: đơn vị và người BQL, sao kê, yêu cầu, hoàn phí, bếp điện, khóa buổi, xe hỏng, phân công, cấm đăng ký, thông báo, người mua, khôi phục.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { clean, clock, device, hideToasts, login, loginAdmin, phone, reset, rpcAnon, sql, stall } from './tro-giup.ts';

test.describe.configure({ mode: 'serial' });
let admin: Page, head: Page, map: Page, fee: Page;
test.beforeAll(async () => { await reset(); await clock('2026-12-25T13:20'); });
test.afterAll(async () => { for (const p of [admin, head, map, fee]) await p?.context().close(); });
const dialog = (p: Page) => p.getByRole('dialog').last();
const one = async (q: string) => Object.values((await sql(q))[0] ?? {})[0];
/** Mở một xe trên sơ đồ tuần: điện thoại chọn buổi rồi bấm xe, máy tính bấm ô trong lưới */
async function slot(p: Page, chip: RegExp, cell: RegExp, cart: number) {
  if (phone(p)) { await p.getByRole('button', { name: chip }).click(); await stall(p, cart).click(); } else await p.getByRole('button', { name: cell }).click();
}

test('Duyệt đơn vị xin tài khoản, nhập CSV, thêm người BQL, khóa đơn vị', async ({ browser, page }) => {
  admin = await device(browser, page); await loginAdmin(admin);
  await admin.goto('bql/don-vi');
  await admin.getByRole('button', { name: 'Xem lại và duyệt' }).click();
  await dialog(admin).getByRole('button', { name: 'Lưu và tạo liên kết kích hoạt' }).click();
  await expect(dialog(admin).getByText('Gần giống đơn vị đã có')).toBeVisible();
  await dialog(admin).getByRole('button', { name: 'Vẫn mở tài khoản, đây là đơn vị khác' }).click();
  await expect(admin.getByRole('dialog', { name: 'Liên kết kích hoạt' })).toBeVisible();
  await admin.getByRole('button', { name: 'Đóng', exact: true }).click();

  await admin.getByRole('button', { name: 'Nhập từ tệp CSV' }).click();
  await admin.locator('input[type=file]').setInputFiles({ name: 'dv.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeffTên đầy đủ,Tên viết tắt,Người phụ trách,Số Zalo\r\n"CLB Một, Hai",MOTHAI,Người mẫu,0900000099\r\nCLB Ba,b!,,\r\nChi hội SV Cồn Ấu,CONAU2,,\r\n') });
  await expect(dialog(admin).getByText('Tên viết tắt 2 đến 9 ký tự A-Z, 0-9')).toBeVisible();
  await dialog(admin).getByRole('button', { name: 'Mở tài khoản cho 2 đơn vị' }).click();
  await expect(admin.getByRole('dialog', { name: 'Liên kết kích hoạt' }).getByText('CLB Một, Hai')).toBeVisible();
  await dialog(admin).getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(dialog(admin).getByText('Đơn vị này đã có trong danh sách.')).toBeVisible();   // dòng trùng tên bị từ chối, dòng kia vẫn chạy
  await dialog(admin).getByRole('button', { name: 'Đóng', exact: true }).click();
  expect(await sql(`select code from public.units where code in ('MOTHAI', 'CONAU2', 'SHBD') and status = 'active' order by 1`)).toEqual([{ code: 'MOTHAI' }, { code: 'SHBD' }]);

  await admin.getByRole('button', { name: 'Tài khoản BQL' }).click();
  await admin.getByRole('button', { name: 'Thêm người' }).click();
  await admin.getByLabel('Họ tên').fill('Người mẫu Sơ đồ'); await admin.getByLabel('Email thật, dùng để đăng nhập').fill('mau.sodo@vi-du.vn');
  await dialog(admin).getByText('Xếp chỗ, khóa buổi, trả lời yêu cầu').click();
  await dialog(admin).getByRole('button', { name: 'Tạo tài khoản và liên kết' }).click();
  await expect(admin.getByRole('dialog', { name: 'Liên kết kích hoạt' })).toBeVisible();
  await admin.getByRole('button', { name: 'Đóng', exact: true }).click();
  await admin.getByRole('button', { name: /Người mẫu Sơ đồ/ }).click();
  await dialog(admin).getByText('Kiểm tra tại chỗ, ghi vi phạm').click();
  await dialog(admin).getByRole('button', { name: 'Lưu vai trò' }).click();
  await expect(admin.getByRole('dialog')).toHaveCount(0);
  expect(await one(`select string_agg(r.role, ',' order by r.role) from public.staff_roles r join public.profiles p on p.user_id = r.user_id where p.display_name = 'Người mẫu Sơ đồ'`)).toBe('duty,map');

  const u = await device(browser, page);
  await login(u, 'CAUTRE');
  await admin.getByRole('button', { name: 'Đơn vị', exact: true }).click();
  await admin.getByRole('button', { name: /Nhóm Nhiếp ảnh Cầu Tre/ }).click();
  await dialog(admin).getByRole('button', { name: 'Khóa tài khoản' }).click();
  await admin.getByLabel('Lý do khóa (đơn vị đọc được)').fill('Bài kiểm tra khóa');
  await dialog(admin).getByRole('button', { name: 'Khóa tài khoản' }).click();
  await expect(admin.getByRole('dialog')).toHaveCount(0);
  await u.goto('dang-ky');
  await expect(u.getByText(/Bài kiểm tra khóa/).first()).toBeVisible();     // đơn vị bị khóa đọc được lý do, không giữ xe được
  await u.context().close();
});

test('Đối soát sao kê rồi xác nhận cả loạt', async ({ browser, page }) => {
  fee = await device(browser, page); await login(fee, 'thuphi@mau.vn');
  await fee.goto('bql/minh-chung');
  await expect(fee.getByText('Không mở được ảnh. Ảnh đã xóa theo hạn giữ, hoặc tài khoản này không được xem.')).toBeVisible();   // đơn mẫu không có tệp ảnh thật
  const t = Object.fromEntries((await sql(`select code, transfer_text from public.orders where status = 'submitted'`)).map((x) => [x.code, x.transfer_text]));
  await fee.getByRole('button', { name: 'Sao kê' }).click();
  await fee.getByLabel('Các dòng sao kê').fill(`25/12/2026 13:05:11\t+25.000\tMBVCB.123456.${t.D018}.CT tu 0123\n25/12/2026 13:06:00;25,000.00;${t.D019.replaceAll(' ', '')}\n25/12/2026 13:07:00\t+20.000\t${t.D017}\n25/12/2026 13:09:00\t+99.000\tTIEN NUOC`);
  await expect(dialog(fee).getByText('Khớp số tiền và nội dung (2)')).toBeVisible();
  await expect(dialog(fee).getByText('Đúng nội dung, sai số tiền (1)')).toBeVisible();
  await expect(dialog(fee).getByText('Dòng sao kê không khớp đơn nào (1)')).toBeVisible();
  await dialog(fee).getByRole('button', { name: 'Xác nhận 2 đơn khớp' }).click();
  await expect(fee.getByText('Đã xác nhận 2 đơn')).toBeVisible();
  expect(await sql(`select code from public.orders where status = 'approved' and code in ('D017', 'D018', 'D019') order by 1`)).toEqual([{ code: 'D018' }, { code: 'D019' }]);
});

test('Yêu cầu hủy: trả lời, đồng ý, ra khoản chờ hoàn; thu phí đánh dấu đã hoàn', async ({ browser, page }) => {
  map = await device(browser, page); await login(map, 'sodo@mau.vn');
  await map.goto('bql/yeu-cau');
  await expect(map.getByText('Xin hủy buổi')).toHaveCount(2);
  const card = map.locator('main .rounded-card').filter({ hasText: 'Xin hủy buổi' }).first();
  await card.getByRole('button', { name: 'BQL đã nhận, sẽ trả lời trước giờ công bố ạ.' }).click();
  await card.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(card.getByText('BQL đã nhận, sẽ trả lời trước giờ công bố ạ.').first()).toBeVisible();
  await card.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  const money = dialog(map).getByLabel('Hoàn phí');
  await money.fill('25000');
  await dialog(map).getByRole('button', { name: 'Đồng ý và làm luôn' }).click();
  await expect(map.getByText('Đã trả lời đơn vị').or(map.getByText('Đã đồng ý, chờ Trưởng BQL xác nhận'))).toBeVisible();
  await fee.goto('bql/hoan-phi');
  const before = Number(await one(`select count(*) from public.refunds where status = 'pending'`));
  await fee.locator('main').getByRole('button', { name: /đ/ }).filter({ hasText: 'Chờ hoàn' }).first().click();
  await dialog(fee).getByRole('button', { name: 'Đã hoàn' }).click();
  await expect(fee.getByRole('dialog')).toHaveCount(0);
  expect(Number(await one(`select count(*) from public.refunds where status = 'pending'`))).toBe(before - 1);
});

test('Duyệt bếp điện, đơn vị thấy câu trả lời', async ({ browser, page }) => {
  await map.goto('bql/so-do?tab=thiet-bi');
  await map.getByRole('button', { name: /Tuần 79/ }).first().click();
  await map.getByLabel('Chỗ lấy điện, hoặc lý do không cho').first().fill('Ổ điện cạnh xe số 2');
  await map.getByRole('button', { name: 'Được dùng', exact: true }).first().click();
  await expect(map.getByText('Đã trả lời')).toBeVisible();
  const u = await device(browser, page); await login(u, 'SONGHAU');
  await u.goto(`don/${await one(`select id from public.orders where code = 'D014'`)}`);
  await expect(u.getByText('Ổ điện cạnh xe số 2')).toBeVisible();
  await u.context().close();
});

test('Khóa buổi có đơn vị: hoàn hết hoặc để đơn vị chọn; mở lại buổi', async ({ browser, page }) => {
  await map.goto('bql/so-do'); await map.getByRole('button', { name: /Tuần 79/ }).first().click();
  const lock = async (chip: RegExp, row: RegExp, why: string, mode: string) => {
    if (phone(map)) { await map.getByRole('button', { name: chip }).click(); await map.getByRole('button', { name: 'Khóa buổi này' }).click(); } else await map.getByRole('row').filter({ hasText: row }).getByRole('button', { name: 'Khóa buổi' }).click();
    await dialog(map).getByLabel('Lý do').fill(why);
    await dialog(map).getByRole('radio', { name: mode }).click();
    await dialog(map).getByRole('button', { name: /^Khóa buổi, báo \d+ đơn vị$/ }).click();
    await expect(map.getByText(/Đã khóa và báo \d+ đơn vị/)).toBeVisible(); await hideToasts(map);
  };
  await lock(/^T3 29\/12 sáng/, /T3 29\/12Sáng|T3 29\/12\s*Buổi sáng/, 'Hội nghị thử', 'Để từng đơn vị chọn hoàn phí hoặc đổi buổi');
  await lock(/^T5 31\/12 sáng/, /T5 31\/12Sáng|T5 31\/12\s*Buổi sáng/, 'Hội nghị thử hai', 'Hoàn phí hết');
  const u = await device(browser, page); await login(u, 'CONAU');
  await u.goto('don/yeu-cau');
  await expect(u.getByText('Buổi bị khóa')).toBeVisible();
  await u.getByRole('button', { name: 'Đổi sang buổi khác' }).click();
  await expect(dialog(u).getByRole('button', { name: 'Gửi BQL' })).toBeDisabled();
  await u.getByRole('button', { name: 'Đóng', exact: true }).click();
  await u.getByRole('button', { name: 'Xin hoàn phí' }).click();
  await expect(u.getByText('Đơn vị xin hoàn phí.')).toBeVisible();
  await map.goto('bql/yeu-cau');
  await expect(map.getByText('Đơn vị chọn hoàn phí')).toBeVisible();
  await u.context().close();
  // Khách mở web không thấy buổi khóa của tuần chưa công bố, sơ đồ BQL có nút mở lại
  await map.goto('bql/so-do'); await map.getByRole('button', { name: /Tuần 79/ }).first().click();
  if (phone(map)) { await map.getByRole('button', { name: /^T5 31\/12 sáng/ }).click(); await map.getByRole('button', { name: 'Mở lại buổi này' }).click(); } else await map.getByRole('button', { name: 'Mở lại' }).last().click();
  await expect(map.getByText('Đã mở lại buổi')).toBeVisible();
});

test('BQL thêm đơn vị vào xe trống; đơn vị thấy đơn chờ đóng phí', async ({ browser, page }) => {
  await hideToasts(map);
  await slot(map, /^T6 01\/01 sáng/, /^Xe số 5, sáng Thứ Sáu 01\/01/, 5);
  await dialog(map).getByLabel('Tìm đơn vị').fill('vam nang');
  await dialog(map).getByRole('button', { name: /Vàm Nắng/ }).click();
  await dialog(map).getByLabel('Lý do').fill('Đơn vị đăng ký qua điện thoại');
  await dialog(map).getByRole('button', { name: 'Thêm, chờ đơn vị đóng phí' }).click();
  await expect(map.getByText('Đã thêm, đơn vị được báo đóng phí')).toBeVisible();
  const u = await device(browser, page); await login(u, 'VAMNANG');
  await expect(u.getByText(/đóng phí/i).first()).toBeVisible();
  await u.context().close();
});

test('Báo sửa xe: có đơn vị thì phải chuyển trước; hồ sơ hỏng đi hết ba bước', async () => {
  await map.goto('bql/xe');
  const out = async (cart: string, from: string, to: string) => {
    await map.getByRole('button', { name: 'Báo sửa xe' }).click();
    await dialog(map).getByLabel('Xe', { exact: true }).selectOption({ label: cart });
    await dialog(map).getByLabel('Từ').fill(from); await dialog(map).getByLabel('Đến').fill(to); await dialog(map).getByLabel('Lý do').fill('Gãy chân xe');
    await dialog(map).getByRole('button', { name: 'Ngưng dùng xe trong khoảng này' }).click();
  };
  await out('Xe số 1', '2026-12-28T06:00', '2026-12-28T12:00');
  await expect(dialog(map).getByText('Chuyển các đơn vị này sang chỗ khác hoặc hoàn phí trước:')).toBeVisible();
  await expect(dialog(map).getByText(/Chi hội SV Cồn Ấu/)).toBeVisible();
  await map.getByRole('button', { name: 'Đóng', exact: true }).click();
  await out('Xe số 6', '2027-01-01T06:00', '2027-01-01T12:00');
  await expect(map.getByText('Xe số 6: Gãy chân xe')).toBeVisible();
  await map.getByRole('button', { name: 'Dùng lại' }).last().click();
  await expect(map.getByText('Xe số 6: Gãy chân xe')).toBeHidden();
  await map.getByRole('button', { name: 'Ghi chỗ hỏng' }).click();
  await dialog(map).getByLabel('Bộ phận').fill('Bánh sau'); await dialog(map).getByLabel('Mô tả').fill('Xẹp bánh');
  await dialog(map).getByRole('button', { name: 'Lưu', exact: true }).click();
  await map.getByRole('button', { name: /Xe số 1: Bánh sau/ }).click();
  await dialog(map).getByRole('radio', { name: 'Vẫn dùng được' }).click();
  await dialog(map).getByRole('button', { name: 'Lưu, đang sửa' }).click();
  await map.getByRole('button', { name: /Xe số 1: Bánh sau\s*Đang sửa/ }).click();
  await dialog(map).getByLabel('Chi phí sửa thực tế').fill('120000');
  await dialog(map).getByRole('button', { name: 'Đã xong' }).click();
  await expect(map.getByRole('button', { name: /Xe số 1: Bánh sau\s*Xong/ })).toBeVisible();
  expect(await one(`select actual_cost from public.cart_damages where part = 'Bánh sau'`)).toBe(120000);
  await map.getByRole('button', { name: 'Đổi chiều nhìn' }).click(); await map.getByRole('button', { name: 'Lưu sơ đồ' }).click();
  await expect(map.getByText('Đã lưu sơ đồ')).toBeVisible();
  expect(await one('select map_flipped from public.settings')).toBe(true);
});

test('Phân công: gợi ý luân phiên, nhờ trực thay', async () => {
  await admin.goto('bql/phan-cong');
  await admin.getByRole('button', { name: 'Gợi ý luân phiên' }).click();
  await expect(admin.getByText(/Đã xếp \d+ ca trống/)).toBeVisible();
  await map.goto('bql/phan-cong');
  const mine = map.getByRole('button', { name: /Công bố kết quả/ });
  await mine.click();
  const other = dialog(map).getByRole('button', { name: /^(Trưởng|Quản trị|Người mẫu|Sơ đồ)/ }).first();
  if (await dialog(map).getByText('Nhờ người khác trực thay').isVisible()) { const name = await other.innerText(); await other.click(); await expect(dialog(map).getByText(`Đang nhờ ${name}, chờ bấm nhận`)).toBeVisible(); }
  await map.getByRole('button', { name: 'Đóng', exact: true }).click();
  clean(map);
});

test('Trưởng BQL kết luận vi phạm, cấm hai đợt, gỡ cấm', async ({ browser, page }) => {
  head = await device(browser, page); await login(head, 'truong@mau.vn');
  await head.goto('bql/truc?tab=vi-pham');
  await head.getByRole('button', { name: /Đội Bếp Lá Dừa/ }).filter({ hasText: 'Tái diễn' }).first().click();
  await dialog(head).getByLabel('Kết luận của Trưởng BQL').fill('Nhắc lần hai, cấm hai đợt');
  await dialog(head).getByText('Cấm đăng ký', { exact: true }).click();
  await dialog(head).getByRole('radio', { name: '2 đợt' }).click();
  await dialog(head).getByRole('button', { name: 'Cấm đăng ký 2 đợt' }).click();
  await expect(head.getByRole('dialog', { name: 'Đã cấm đăng ký' })).toBeVisible();
  await head.getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(head.getByText('Nhắc lần hai, cấm hai đợt').first()).toBeVisible();
  await head.locator('div').filter({ hasText: /^Đội Bếp Lá Dừa/ }).getByRole('button', { name: 'Gỡ cấm' }).click().catch(() => head.getByRole('button', { name: 'Gỡ cấm' }).last().click());
  await expect(head.getByText('Đã gỡ cấm')).toBeVisible();
  // Esc ở trang in biên bản chỉ đóng trang in, tấm đang ghi lỗi còn nguyên
  await head.goto('bql/truc');
  await head.getByRole('button', { name: 'Bán không đăng ký' }).click();
  await dialog(head).getByRole('radio', { name: 'Nghiêm trọng' }).click();
  await head.getByRole('button', { name: 'Biên bản A4 điền sẵn' }).click();
  await expect(head.getByRole('dialog')).toHaveCount(2);
  await head.keyboard.press('Escape');
  await expect(head.getByRole('dialog')).toHaveCount(1);
  await expect(dialog(head).getByRole('radio', { name: 'Nghiêm trọng' })).toBeChecked();
  await head.keyboard.press('Escape');
  await expect(head.getByRole('dialog')).toHaveCount(0);
  // Người chỉ giữ sơ đồ không có nút cấm
  await map.goto('bql/truc?tab=vi-pham');
  await map.getByRole('button', { name: /Đội Bếp Lá Dừa/ }).first().click();
  await expect(dialog(map).getByText('Cấm đăng ký', { exact: true })).toHaveCount(0);
  await map.getByRole('button', { name: 'Đóng', exact: true }).click();
});

test('Soạn tin Zalo từ dữ liệu tuần, gửi thông báo khẩn tới đơn vị', async ({ browser, page }) => {
  await map.goto('bql');
  await map.getByRole('button', { name: /Soạn tin/ }).first().click();
  await expect(dialog(map).getByLabel('Tin nhắn')).not.toHaveValue(/\{\w+\}/);
  await dialog(map).getByRole('button', { name: 'Chép', exact: true }).click();
  expect(await map.evaluate(() => navigator.clipboard.readText())).toMatch(/Tuần|tuần/);
  await dialog(map).getByText('Gửi luôn thành thông báo trong web').click();
  await dialog(map).getByLabel('Tiêu đề').fill('Mưa lớn, dời xe vào hiên');
  await dialog(map).getByText('Khẩn, hiện thanh đỏ').click();
  await dialog(map).getByRole('button', { name: 'Gửi cho mọi đơn vị' }).click();
  await expect(map.getByText('Đã gửi tới mọi đơn vị')).toBeVisible();
  await map.goto('bql/thong-bao');
  await expect(map.getByText(/đơn vị chưa đọc: .*Đội Văn nghệ Hoa Súng/)).toBeVisible();
  const u = await device(browser, page); await login(u, 'HOASUNG');
  await expect(u.getByRole('alert').getByText('Mưa lớn, dời xe vào hiên')).toBeVisible();
  await u.getByRole('alert').getByRole('button', { name: 'Đã đọc' }).click();
  await map.reload();
  await expect(map.getByText(/đơn vị chưa đọc: .*Đội Văn nghệ Hoa Súng/)).toHaveCount(0);
  await u.reload();
  await expect(u.getByText('Mưa lớn, dời xe vào hiên')).toHaveCount(0);
  clean(u); await u.context().close();
});

test('Người mua: bỏ phiếu gian, sửa theo yêu cầu sinh viên, khai và chốt học kỳ', async () => {
  await admin.goto('bql/nguoi-mua');
  const id = await one(`select id from public.buyer_records where status <> 'void' order by created_at limit 1`), code = await one(`select student_code from public.buyer_records where id = '${id}'`);
  await admin.getByLabel('Tìm theo MSSV khi có sinh viên hỏi').fill(String(code));
  await admin.getByRole('button', { name: 'Tìm', exact: true }).click();
  await dialog(admin).getByRole('button', { name: 'Sinh viên xin sửa hoặc xóa' }).first().click();
  await dialog(admin).getByLabel('Họ tên').fill('Tên đã sửa');
  await dialog(admin).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(admin.getByText('Đã sửa', { exact: true })).toBeVisible();
  expect(Number(await one(`select count(*) from public.buyer_records where full_name = 'Tên đã sửa'`))).toBe(1);
  await admin.getByRole('button', { name: /^Xe \d: .*\b[1-9]\d*\s*phiếu/ }).first().click();
  await dialog(admin).getByLabel('Lý do không tính').fill('Bài kiểm tra');
  await dialog(admin).getByRole('checkbox').first().check();
  await dialog(admin).getByRole('button', { name: 'Không tính 1 phiếu' }).click();
  await expect(admin.getByText('Đã bỏ 1 phiếu')).toBeVisible();
  await admin.getByRole('button', { name: 'Đóng', exact: true }).click();
  await admin.getByText('Đã xuất danh sách và nhà trường đã nhận').click();
  await admin.getByRole('button', { name: 'Đã chốt điểm học kỳ' }).click();
  await expect(admin.getByText(/Đã chốt\. Thông tin sẽ xóa lúc/)).toBeVisible();
  expect(Number(await one(`select count(*) from public.audit_logs where action like 'buyers.%' or action like 'buyer.%'`))).toBeGreaterThanOrEqual(3);
});

test('Sao lưu tuần rồi khôi phục dòng bị mất; người ngoài không đọc được gì', async () => {
  await admin.goto('bql/thong-ke');
  await admin.getByRole('button', { name: 'Xuất dữ liệu' }).click();
  await dialog(admin).getByRole('button', { name: /Tuần 78/ }).click();
  await dialog(admin).getByRole('radio', { name: 'Bản sao lưu tuần' }).click();
  const [json] = await Promise.all([admin.waitForEvent('download', (d) => d.suggestedFilename().endsWith('.json')), dialog(admin).getByRole('button', { name: 'Tải bản sao lưu' }).click()]);
  const file = readFileSync(await json.path());
  const lost = Number(await one(`with x as (delete from public.booking_items where booking_id in (select b.id from public.bookings b join public.sessions s on s.id = b.session_id join public.weeks w on w.id = s.week_id where w.week_no = 78) returning 1) select count(*) from x`));
  expect(lost).toBeGreaterThan(0);
  await dialog(admin).getByText('Khôi phục từ bản sao lưu').click();
  await dialog(admin).locator('input[type=file]').setInputFiles({ name: 'hong.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"khác"}') });
  await expect(admin.getByText(/không phải bản sao lưu|không đọc được/i)).toBeVisible(); await hideToasts(admin);
  await dialog(admin).locator('input[type=file]').setInputFiles({ name: 'tuan78.json', mimeType: 'application/json', buffer: file });
  await dialog(admin).getByRole('button', { name: 'Khôi phục tuần 78' }).click();
  await expect(admin.getByText(`Đã bù ${lost} dòng`)).toBeVisible();
  await admin.getByRole('button', { name: 'Đóng', exact: true }).click();
  await admin.getByRole('button', { name: 'Dọn ảnh quá hạn giữ' }).click();
  await expect(admin.getByText('Chưa có ảnh nào quá hạn giữ')).toBeVisible();
  for (const [f, a] of [['get_settings', {}], ['get_units', {}], ['get_review_queue', { p_done: false }], ['export_buyers', { p_from: '2026-08-01', p_to: '2027-01-31' }], ['get_me', {}]] as const) expect((await rpcAnon(f, a)).status, f).toBeGreaterThanOrEqual(400);
  for (const p of [admin, head, map, fee]) clean(p);
});
