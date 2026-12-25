// Phần quản trị: xác thực hai lớp, mở tài khoản, tài khoản nhận phí, thiết lập, văn bản, xuất tệp, phân quyền trên màn hình.
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { clean, clock, device, hideToasts, login, noSideScroll, PASSWORD, phone, reset, sql, still, totp } from './tro-giup.ts';

test.describe.configure({ mode: 'serial' });
let admin: Page, key = '';
test.beforeAll(async () => { await reset(); await clock('2026-12-25T13:20'); });
test.afterAll(async () => { await admin?.context().close(); });

test('Quản trị phải bật mã hai lớp mới vào được', async ({ browser, page }) => {
  admin = await device(browser, page);
  await login(admin, 'quantri@mau.vn');
  await expect(admin.getByRole('heading', { name: 'Xác thực hai lớp' })).toBeVisible();
  await admin.goto('bql/don-vi');                                       // gõ thẳng địa chỉ cũng không qua được
  await expect(admin.getByRole('heading', { name: 'Xác thực hai lớp' })).toBeVisible();
  await admin.getByRole('button', { name: /Chép khóa để nhập tay/ }).click();
  key = await admin.evaluate(() => navigator.clipboard.readText());
  await admin.getByLabel('Mã 6 số trong ứng dụng').fill('000000');
  await admin.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(admin.getByText('Mã 6 số chưa đúng hoặc đã hết hạn.')).toBeVisible();
  await admin.getByLabel('Mã 6 số trong ứng dụng').fill(totp(key));
  await admin.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(admin.getByRole('heading', { name: 'Đơn vị' }).first()).toBeVisible();
});

test('Mở tài khoản đơn vị, gửi liên kết, đơn vị tự đặt mật khẩu', async ({ browser, page }) => {
  await admin.getByRole('button', { name: 'Thêm đơn vị' }).click();
  await admin.getByLabel('Tên đầy đủ').fill('Dạ CHSV Sông Hậu');         // trùng sau khi bỏ tiền tố
  await admin.getByLabel('Tên viết tắt', { exact: true }).fill('SHAU2');
  await admin.getByRole('button', { name: 'Lưu và tạo liên kết kích hoạt' }).click();
  await expect(admin.getByText('Đơn vị này đã có trong danh sách.')).toBeVisible();
  await hideToasts(admin);
  await admin.getByLabel('Tên đầy đủ').fill('CLB Thử Nghiệm');
  await admin.getByLabel('Tên viết tắt', { exact: true }).fill('thunghiem');
  await expect(admin.getByLabel('Tên viết tắt', { exact: true })).toHaveValue('THUNGHIEM');
  await admin.getByRole('button', { name: 'Lưu và tạo liên kết kích hoạt' }).click();
  await expect(admin.getByRole('dialog', { name: 'Liên kết kích hoạt' })).toBeVisible();
  const link = await admin.getByRole('dialog').getByText(/kich-hoat\/#/).innerText();
  await admin.getByRole('button', { name: 'Chép tin gửi Zalo' }).click();
  expect(await admin.evaluate(() => navigator.clipboard.readText())).toContain(link);
  await admin.getByRole('button', { name: 'Đóng', exact: true }).click();

  const u = await device(browser, page);
  await u.goto(link);
  await expect(u.getByText('CLB Thử Nghiệm')).toBeVisible();
  await u.getByLabel('Đặt mật khẩu').fill('thunghiem-2026'); await u.getByLabel('Gõ lại mật khẩu').fill('thunghiem-2026');
  await u.getByRole('button', { name: 'Lưu và đăng nhập' }).click();
  await expect(u.getByText('Mật khẩu không được chứa tên đơn vị.')).toBeVisible();
  await u.getByLabel('Đặt mật khẩu').fill('con-duong-nang-vang'); await u.getByLabel('Gõ lại mật khẩu').fill('con-duong-nang-vang');
  await u.getByRole('button', { name: 'Lưu và đăng nhập' }).click();
  await expect(u.getByText('CLB Thử Nghiệm').first()).toBeVisible();
  await expect(u.getByText('Việc tiếp theo')).toBeVisible();

  // Dùng lại liên kết cũ thì chết; quên mật khẩu thì cấp liên kết mới và phiên cũ bị đăng xuất
  const again = await device(browser, page);
  await again.goto(link);
  await expect(again.getByText(/Liên kết đã dùng hoặc hết hạn 48 giờ/)).toBeVisible();
  await admin.reload();
  await admin.getByRole('button', { name: /CLB Thử Nghiệm/ }).click();
  await admin.getByRole('button', { name: 'Quên mật khẩu, cấp lại' }).click();
  await expect(admin.getByRole('dialog', { name: 'Liên kết kích hoạt' })).toBeVisible();
  await admin.getByRole('button', { name: 'Đóng', exact: true }).click();
  expect((await sql(`select count(*)::int as n from auth.sessions s join auth.users u on u.id = s.user_id where u.email like 'thunghiem@%'`))[0].n).toBe(0);
  for (const p of [u, again]) await p.context().close();
});

test('Tài khoản nhận phí: quét thử, nhập lại mật khẩu và mã, mọi người BQL được báo', async ({ browser, page }) => {
  await admin.goto('bql/thiet-lap?nhom=tai-khoan');
  await expect(admin.getByText('Chưa có tài khoản nhận phí nên các đơn vị chưa đăng ký được.')).toBeVisible();
  await admin.getByLabel('Ngân hàng').selectOption({ label: 'Vietcombank' });
  await admin.getByLabel('Số tài khoản').fill('0000000000');
  await admin.getByLabel(/Tên chủ tài khoản/).fill('Tai khoan thu');
  await admin.getByRole('button', { name: 'Tạo mã thử' }).click();
  await expect(admin.getByRole('img', { name: 'Mã thử tài khoản nhận phí' })).toBeVisible();
  await expect(admin.getByRole('button', { name: 'Lưu tài khoản nhận phí' })).toHaveCount(0);
  await admin.getByText('Tôi đã quét thử và tên đúng').click();
  await admin.getByLabel('Số tài khoản').fill('000');                    // sửa số sau khi quét thì phải quét thử lại
  await expect(admin.getByRole('button', { name: 'Tạo mã thử' })).toBeDisabled();
  await admin.getByLabel('Số tài khoản').fill('0000000001');
  await admin.getByRole('button', { name: 'Tạo mã thử' }).click();
  await expect(admin.getByRole('button', { name: 'Lưu tài khoản nhận phí' })).toHaveCount(0);
  await admin.getByLabel('Số tài khoản').fill('0000000000');
  await admin.getByRole('button', { name: 'Tạo mã thử' }).click();
  await admin.getByLabel('Nhập lại mật khẩu của bạn').fill('sai-mat-khau-roi');
  await admin.getByLabel('Mã 6 số trong ứng dụng').fill(totp(key));
  await admin.getByRole('button', { name: 'Lưu tài khoản nhận phí' }).click();
  await expect(admin.getByText('Tên đăng nhập hoặc mật khẩu chưa đúng.')).toBeVisible();
  await hideToasts(admin);
  await admin.getByLabel('Nhập lại mật khẩu của bạn').fill(PASSWORD);
  await admin.getByRole('button', { name: 'Lưu tài khoản nhận phí' }).click();
  await expect(admin.getByText('…0000', { exact: true })).toBeVisible();
  const fee = await device(browser, page);
  await login(fee, 'thuphi@mau.vn');
  await expect(fee.getByRole('alert').getByText('Tài khoản nhận phí vừa đổi')).toBeVisible();
  // Thu phí không có mục Nhật ký, Người mua; gõ thẳng địa chỉ thì máy chủ từ chối
  await fee.goto('bql/nguoi-mua');
  await expect(fee.getByText('Tài khoản này không làm được việc đó.').first()).toBeVisible();
  await fee.context().close();
});

test('Đổi giờ đóng riêng một tuần, tuần khác không đổi; đổi lệ phí áp dụng từ tuần sau', async () => {
  await admin.goto('bql/thiet-lap?nhom=tuan');
  await admin.getByRole('button', { name: /Tuần 80/ }).click();
  await admin.getByLabel('Đóng đăng ký').fill('2027-01-01T18:00');
  await admin.getByRole('dialog').getByText('Bán cả thứ Bảy').click();
  await admin.getByRole('button', { name: 'Lưu riêng tuần 80' }).click();
  await expect(admin.getByRole('dialog')).toBeHidden();
  const w = () => sql(`select w.week_no as t, to_char(close_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') as dong, fee, (select count(*)::int from public.sessions s where s.week_id = w.id) as buoi from public.weeks w where week_no in (79, 80, 81) order by 1`);
  expect(await w()).toEqual([{ t: 79, dong: '17:00', fee: 25000, buoi: 10 }, { t: 80, dong: '18:00', fee: 25000, buoi: 12 }, { t: 81, dong: '17:00', fee: 25000, buoi: 10 }]);
  await admin.goto('bql/thiet-lap?nhom=phi');
  await admin.getByLabel('Lệ phí một xe một buổi').fill('30000');
  await expect(admin.getByText(/Áp dụng từ tuần 80/)).toBeVisible();
  await admin.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(admin.getByText('Đã lưu').first()).toBeVisible();
  expect((await w()).map((x) => x.fee)).toEqual([25000, 25000, 30000]);  // tuần 80 đã chỉnh riêng nên giữ nguyên
  await admin.getByRole('button', { name: /Về giá trị ban đầu: 25\.000đ/ }).click();
  // Máy chủ trả lời chậm: ô gõ thêm trong lúc chờ không được mất
  await admin.route('**/rpc/update_settings', async (r) => { await new Promise((f) => setTimeout(f, 700)); await r.continue(); });
  await admin.getByRole('button', { name: 'Lưu', exact: true }).click();
  await admin.getByLabel('Chữ đầu của nội dung chuyển khoản').fill('TPTNXY');
  await expect(admin.getByRole('button', { name: 'Đang lưu…' })).toHaveCount(0);
  await expect(admin.getByText(/dài 2[6-9]\/25 ký tự/)).toBeVisible();
  await admin.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(admin.getByText(/tối đa là 25/).first()).toBeVisible();
});

test('Đăng Nội quy đã ký thì đơn kế tiếp đòi tick đồng ý', async ({ browser, page }) => {
  await admin.goto('bql/thiet-lap?nhom=van-ban');
  await admin.locator('section', { hasText: 'Nội quy chung' }).last().getByRole('button', { name: 'Đăng bản mới' }).click();
  await admin.getByRole('radio', { name: 'Đã ký' }).click();
  await admin.getByLabel('Số hiệu').fill('01/NQ-BQL');
  await admin.getByLabel('Ngày ký').fill('2026-12-24');
  await admin.getByText('Đơn vị phải tick đồng ý').click();
  await admin.getByLabel('Nội dung').fill('**CHƯƠNG I: QUY ĐỊNH CHUNG**\n\n**Điều 1. Phạm vi**\n1. Văn bản thử của bài kiểm tra.\n\n**CHƯƠNG III: NGƯỜI MUA**\n\n**Điều 9. Văn hóa mua sắm**\n1. Xếp hàng trật tự.');
  await admin.getByRole('button', { name: 'Đăng, thay bản đang hiện' }).click();
  await expect(admin.getByText('Đã ký, số 01/NQ-BQL')).toBeVisible();
  const u = await device(browser, page);
  await login(u, 'XOMLUOI', PASSWORD); await u.goto('noi-quy/');
  await expect(u.getByText('Số 01/NQ-BQL, có hiệu lực từ 24/12/2026')).toBeVisible();
  await expect(u.getByText('Giờ bán đang áp dụng: sáng 7h00 đến 11h00, chiều 13h00 đến 17h00.')).toBeVisible();
  await u.context().close();
});

test('Xuất Excel đúng cột sheet cũ, sao lưu tuần, danh sách người mua giữ số 0 đầu MSSV', async () => {
  const unzip = (b: Buffer) => { const out: Record<string, string> = {}; for (let at = b.length - 22, dir = b.readUInt32LE(at + 16), n = b.readUInt16LE(at + 10); n--;) { const m = b.readUInt16LE(dir + 10), size = b.readUInt32LE(dir + 20), a = b.readUInt16LE(dir + 28), e = b.readUInt16LE(dir + 30), c = b.readUInt16LE(dir + 32), l = b.readUInt32LE(dir + 42), name = b.toString('utf8', dir + 46, dir + 46 + a), from = l + 30 + b.readUInt16LE(l + 26) + b.readUInt16LE(l + 28), d = b.subarray(from, from + size); out[name] = (m ? inflateRawSync(d) : d).toString('utf8'); dir += 46 + a + e + c; } return out; };
  await admin.goto('bql/thong-ke');
  await noSideScroll(admin);
  await admin.getByRole('button', { name: 'Xuất dữ liệu' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: /Tuần 78/ }).click(); await admin.getByRole('dialog').getByRole('button', { name: /Tuần 79/ }).click();
  const [xlsx] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Tải về' }).click()]);
  expect(xlsx.suggestedFilename()).toBe('TPTN tuan 78-79.xlsx');
  const z = unzip(readFileSync(await xlsx.path())), all = Object.values(z).join('\n');
  expect(z['xl/workbook.xml']).toContain('TUẦN 78'); expect(z['xl/workbook.xml']).toContain('TUẦN 79');
  for (const h of ['STT', 'THỨ', 'BUỔI', 'XE', 'TÊN ĐƠN VỊ', 'MINH CHỨNG CHUYỂN KHOẢN', 'MẶT HÀNG', 'TRẠNG THÁI', 'Chi hội SV Cồn Ấu']) expect(all).toContain(h);
  await admin.getByRole('dialog').getByRole('button', { name: /Tuần 79/ }).click();
  await admin.getByRole('radio', { name: 'Bản sao lưu tuần' }).click();
  const [json] = await Promise.all([admin.waitForEvent('download', (d) => d.suggestedFilename().endsWith('.json')), admin.getByRole('button', { name: 'Tải bản sao lưu' }).click()]);
  const copy = JSON.parse(readFileSync(await json.path(), 'utf8'));
  expect(copy.format).toBe('tptn-backup-1'); expect(JSON.stringify(copy)).not.toMatch(/student_code|full_name/);
  await admin.getByRole('button', { name: 'Đóng', exact: true }).click();

  await admin.goto('bql/nguoi-mua');
  const [who] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Xuất danh sách học kỳ' }).click()]);
  const s = Object.values(unzip(readFileSync(await who.path()))).join('\n');
  expect(s).toContain('0001000007');                                    // MSSV là chữ nên giữ đủ số 0
  expect((await sql(`select count(*)::int as n from public.audit_logs where action = 'buyers.exported'`))[0].n).toBe(1);
  clean(admin);
});

test('Trước giờ mở: nhắc ngày lễ, đơn vị soạn sẵn mặt hàng rồi giữ xe là có sẵn', async ({ browser, page }) => {
  await clock('2026-12-25T10:00');
  await admin.goto('bql');
  await expect(admin.getByText('Thứ Sáu 01/01 là Tết Dương lịch.')).toBeVisible();
  await admin.getByRole('button', { name: 'Vẫn bán' }).click();
  await expect(admin.getByText('Thứ Sáu 01/01 là Tết Dương lịch.')).toHaveCount(0);

  const u = await device(browser, page); await login(u, 'LADUA');
  await u.getByRole('link', { name: 'Chuẩn bị trước mặt hàng' }).click();
  await u.getByLabel('Món 1').fill('Móc khóa'); await u.getByLabel('Giá bán').fill('25');
  await u.getByRole('radio', { name: 'Không' }).click();
  await u.getByRole('button', { name: 'Xong' }).click();
  await expect(u.getByText('Đã lưu, giữ được xe là web tự điền')).toBeVisible();
  await clock('2026-12-25T13:05');
  await u.goto('dang-ky');
  await u.getByRole('button', { name: /T6 01\/01/ }).click(); await u.locator('.stall[data-state="free"]').first().click();
  await u.getByRole('button', { name: 'Giữ xe', exact: true }).click();
  await expect(u.getByLabel('Món 1')).toHaveValue('Móc khóa');
  await expect(u.getByLabel('Giá bán')).toHaveValue('25.000đ');
  await u.getByRole('button', { name: 'Tiếp tục đóng phí' }).click();
  // Đơn một buổi: mã QR 240px trở lên, số tiền, nội dung, xe và đơn vị nằm trọn trong một màn hình điện thoại
  const code = u.getByRole('img', { name: /Mã VietQR 25\.000đ/ });
  await expect(code).toBeVisible(); await still(u);                      // đang trượt thì số đo lệch vài phần triệu px
  expect((await code.boundingBox())!.width).toBeGreaterThanOrEqual(240);
  if (phone(u)) for (const x of [u.getByText(/Còn 1\d:\d\d để gửi đơn/), code, u.getByText('TPT_LADUA_CHIEU_0101', { exact: true }), u.getByText('Đơn vị: Đội Bếp Lá Dừa')]) await expect(x).toBeInViewport({ ratio: 1 });
  clean(u); await u.context().close();
});

test('Đăng xuất chỉ xóa khóa của web này', async () => {
  await admin.evaluate(() => localStorage.setItem('web-khac', 'giữ lại'));
  await admin.goto('bql/them');
  await admin.getByRole('button', { name: 'Đăng xuất' }).first().click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Đăng xuất máy này' }).click();
  await expect(admin.getByLabel('Tên viết tắt của đơn vị')).toBeVisible();
  expect(await admin.evaluate(() => [localStorage.getItem('web-khac'), localStorage.getItem('tptn-auth')])).toEqual(['giữ lại', null]);
});
