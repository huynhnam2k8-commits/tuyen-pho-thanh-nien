import { expect, test } from '@playwright/test';
import { clean, clock, device, login, reset, sql, stall } from './tro-giup.ts';

test('Hai máy bấm cùng một xe cùng lúc: đúng một bên được, bên kia thấy câu báo và các xe còn trống trong 1 giây', async ({ browser, page }) => {
  await reset(); await clock('2026-12-25T13:20');
  const a = await device(browser, page), b = await device(browser, page);
  await login(a, 'TOSEN'); await login(b, 'HOASUNG');
  for (const p of [a, b]) {
    await p.goto('dang-ky/'); await p.getByRole('button', { name: /T6 01\/01/ }).click(); await p.getByRole('button', { name: /Buổi sáng/ }).click();
    await stall(p, 3).click();
  }
  for (let n = 1; n <= 6; n++) await expect(stall(a, n)).toBeInViewport({ ratio: 1 });   // cả 6 xe thấy trọn, không phải cuộn
  const t = Date.now();
  await Promise.all([a, b].map((p) => p.getByRole('button', { name: 'Giữ xe', exact: true }).click()));
  const [won, lost] = await Promise.race([a.waitForURL(/mat-hang/).then(() => [a, b]), b.waitForURL(/mat-hang/).then(() => [b, a])]);
  await expect(lost.getByText('Xe số 3 sáng Thứ Sáu vừa có đơn vị khác giữ trước. Còn trống: xe 1, 2, 4, 5, 6.')).toBeVisible();
  console.log(`      bên không giữ được thấy câu báo sau ${Date.now() - t}ms`);
  expect(Date.now() - t).toBeLessThan(1000);
  await expect(stall(lost, 3)).toHaveAttribute('data-state', 'held');
  expect((await sql(`select count(*)::int as n from public.bookings where active and session_id = mau.s(79, 'T6S') and cart_id = 3`))[0].n).toBe(1);
  await stall(lost, 4).click(); await lost.getByRole('button', { name: 'Giữ xe', exact: true }).click();
  await expect(lost).toHaveURL(/mat-hang/);                              // chọn xe khác là đi tiếp được ngay
  for (const p of [won, lost]) { clean(p); await p.context().close(); }
});
