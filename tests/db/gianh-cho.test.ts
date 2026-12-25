import { afterAll, beforeAll, expect, test } from 'vitest';
import { freshDb, RpcError, type Db, type Who } from './helper';

let db: Db, w: Awaited<ReturnType<Db['week']>>, units: (Who & { unit: string })[];
beforeAll(async () => {
  db = await freshDb('tptn_gianhcho');
  await db.clock('2026-12-25 13:00+07');
  await db.sql('update public.settings set saturday = true');
  w = await db.week('2026-12-28');
  units = await Promise.all(Array.from({ length: 200 }, (_, i) => db.unit(`Đơn vị thử ${i}`, 'T' + i)));
});
afterAll(() => db.close());

test('200 đơn vị, 5 đợt 400 lượt gọi cùng lúc giành 72 chỗ: không trùng, không vượt giới hạn, không đơn rỗng, không khóa chéo', async () => {
  expect(w.sessions).toHaveLength(12);
  const errors: string[] = [];
  const times: number[] = [];
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 5; round++) {
    await Promise.all(Array.from({ length: 400 }, async (_, i) => {
      const picks = new Map<string, number>();
      while (picks.size < 4) picks.set(w.sessions[rnd(12)].id, 1 + rnd(6));
      const t = performance.now();
      try { await db.rpc(units[i % 200], 'hold_slots', { p_week: w.id, p_slots: [...picks].map(([session_id, cart_id]) => ({ session_id, cart_id })) }); }
      catch (e) { errors.push(e instanceof RpcError ? e.code : String(e)); }
      times.push(performance.now() - t);
    }));
    const [bad] = await db.sql(`select
      (select count(*) from (select 1 from public.bookings where active group by session_id, cart_id having count(*) > 1) x) as trung,
      (select count(*) from (select 1 from public.bookings where active group by session_id, unit_id having count(*) > 1) x) as vuot,
      (select count(*) from public.orders o where o.status = 'draft' and not exists (select 1 from public.bookings b where b.order_id = o.id and b.active)) as rong,
      (select count(*) from (select 1 from public.orders where status = 'draft' group by unit_id having count(*) > 1) x) as hai_don,
      (select count(*) from public.orders o where o.status = 'draft' and o.amount <> 25000 * (select count(*) from public.bookings b where b.order_id = o.id and b.active)) as sai_tien`);
    expect(bad).toEqual({ trung: 0, vuot: 0, rong: 0, hai_don: 0, sai_tien: 0 });
  }
  expect(errors).toEqual([]);
  const [{ n }] = await db.sql('select count(*) n from public.bookings where active');
  times.sort((a, b) => a - b);
  console.log(`2.000 lượt gọi, kín ${n}/72 chỗ, giữa ${times[1000].toFixed(0)}ms, 95% dưới ${times[1900].toFixed(0)}ms (gồm cả chờ 60 kết nối)`);
  expect(n).toBeGreaterThan(60);
});

test('một tài khoản bấm trên hai máy cùng lúc không vượt được 1 xe mỗi buổi', async () => {
  const u = await db.unit('Đơn vị hai máy', 'HAIMAY');
  await db.sql(`update public.bookings set active = false`);
  await Promise.all([1, 2, 3, 4, 5, 6].map((cart_id) => db.rpc(u, 'hold_slots', { p_week: w.id, p_slots: [{ session_id: w.sessions[0].id, cart_id }] }).catch(() => null)));
  expect((await db.sql('select count(*) n from public.bookings where active and unit_id = $1', [u.unit]))[0].n).toBe(1);
});
