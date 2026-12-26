// Ngày đầu của dự án thật: cơ sở dữ liệu chỉ có migration, quản trị tạo bằng đúng câu SQL trong hướng dẫn triển khai.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { clean, device, login, noSideScroll, PASSWORD, reset, sql, thu, totp } from './tro-giup.ts';

const guide = readFileSync(new URL('../../docs/HUONG_DAN_TRIEN_KHAI.md', import.meta.url), 'utf8');
const block = (has: string) => { const b = [...guide.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]).find((x) => x.includes(has)); if (!b) throw new Error('Hướng dẫn thiếu câu SQL có ' + has); return b; };
test.beforeAll(() => thu({ reset: 'trong' }));
test.afterAll(reset);

test('Cơ sở dữ liệu trống: tạo quản trị, mở hết các trang, mở tài khoản đơn vị đầu tiên', async ({ browser, page }) => {
  const [n] = await sql(block('as kho_anh').replace(/\(select count\(\*\) from cron\.job[^)]*\)/, '2'));   // máy thử không có pg_cron
  const said = guide.match(/(\d+) hàm, (\d+) bảng, (\d+) kho ảnh/)!;
  expect([n.ham, n.bang, n.kho_anh].map(Number)).toEqual(said.slice(1).map(Number));
  expect((await sql('select private.is_test() as thu'))[0].thu).toBe(false);

  const mail = 'nguoi.dau@vi-du.vn';
  await sql('insert into auth.users (email, password_hash) values ($1, $2)', [mail, createHash('sha256').update(PASSWORD).digest('hex')]);   // thay cho nút Add user
  await sql(block('staff_roles').replaceAll('email-quan-tri@vi-du.vn', mail));

  const a = await device(browser, page);
  await login(a, mail);
  await a.getByRole('button', { name: /Chép khóa để nhập tay/ }).click();
  await a.getByLabel('Mã 6 số trong ứng dụng').fill(totp(await a.evaluate(() => navigator.clipboard.readText())));
  await a.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(a.getByRole('heading', { name: 'Cần làm trước khi mở đăng ký' })).toBeVisible();
  await expect(a.getByText('Xong 0/6')).toBeVisible();
  const todo = a.locator('main').getByRole('link', { name: /Tài khoản nhận lệ phí|Liên hệ BQL|Ít nhất một đơn vị đã kích hoạt|Nội quy chung|Quy trình đăng ký|Quy trình một buổi bán/ });
  await expect(todo).toHaveCount(6);
  for (const [i, to] of [/nhom=tai-khoan/, /nhom=lien-he/, /don-vi/, /nhom=van-ban/, /nhom=van-ban/, /nhom=van-ban/].entries()) await expect(todo.nth(i)).toHaveAttribute('href', to);
  const whole = async (p: typeof a, path: string) => {
    await p.goto(path);
    await expect(p.getByRole('status', { name: /Đang tải/ })).toHaveCount(0);
    await expect(p.getByText('Trang này vừa gặp trục trặc')).toHaveCount(0);
    await expect(p.getByRole('heading').first()).toBeVisible();
    await noSideScroll(p);
  };
  for (const x of ['', 'so-do', 'so-do?tab=hang-cho', 'so-do?tab=thiet-bi', 'so-do?tab=thay-doi', 'minh-chung', 'yeu-cau', 'hoan-phi', 'bao-cao', 'truc', 'truc?tab=vi-pham', 'phan-cong', 'xe', 'nguoi-mua', 'don-vi', 'thong-bao', 'thong-ke', 'nhat-ky', 'them',
    ...['lich', 'tuan', 'luat', 'phi', 'hang', 'ban', 'vi-pham', 'nguoi-mua', 'van-ban', 'mau-tin', 'lien-he', 'tai-khoan'].map((g) => 'thiet-lap?nhom=' + g)]) await whole(a, 'bql/' + x);

  await a.goto('bql/don-vi');
  await a.getByRole('button', { name: 'Thêm đơn vị' }).click();
  await a.getByLabel(/^Tên đầy đủ/).fill('CLB Mẫu Ngày Đầu'); await a.getByLabel(/^Tên viết tắt/).fill('NGAYDAU');
  await a.getByRole('button', { name: 'Lưu và tạo liên kết kích hoạt' }).click();
  await a.getByRole('dialog', { name: 'Liên kết kích hoạt' }).getByRole('button', { name: /Chép/ }).first().click();
  const link = (await a.evaluate(() => navigator.clipboard.readText())).match(/https?:\S+kich-hoat\S+/)![0];

  const u = await device(browser, page);
  await u.goto('kich-hoat/' + new URL(link).hash);
  await u.getByLabel('Đặt mật khẩu').fill('mot-cau-de-nho-26'); await u.getByLabel('Gõ lại mật khẩu').fill('mot-cau-de-nho-26');
  await u.getByRole('button', { name: 'Lưu và đăng nhập' }).click();
  await expect(u).not.toHaveURL(/kich-hoat/);
  for (const x of ['', 'dang-ky', 'don', 'don/yeu-cau', 'buoi-ban', 'them', 'them/thong-bao', 'them/don-vi', 'them/chap-hanh', 'them/mat-khau', 'noi-quy', 'quy-trinh', 'quyen-rieng-tu']) await whole(u, x);
  // Làm tới đâu thẻ của quản trị bớt tới đó, đủ cả thì tự mất
  await a.goto('bql');
  await expect(a.getByText('Xong 1/6')).toBeVisible();
  await sql(`update public.settings set contact_phone = '0900 000 000'`);
  await a.reload();
  await expect(a.getByText('Xong 2/6')).toBeVisible();
  await expect(todo.filter({ hasText: 'Liên hệ BQL' })).toHaveCount(0);
  const g = await device(browser, page);
  for (const x of ['', 'xe/3/', 'noi-quy/', 'quy-trinh/', 'quyen-rieng-tu/', 'dang-nhap/', 'xin-mo-tai-khoan/']) await whole(g, x);
  for (const p of [a, u, g]) { clean(p); await p.context().close(); }
});
