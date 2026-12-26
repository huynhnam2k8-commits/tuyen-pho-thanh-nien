import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fails, freshDb, RpcError, sha, uuid, type Db, type Who } from './helper';

let db: Db, w: Awaited<ReturnType<Db['week']>>, A: Who & { unit: string }, B: Who & { unit: string }, C: Who & { unit: string }, fee: Who, map: Who, head: Who, admin: Who;
const FRI = '2026-12-25';
let units: (Who & { unit: string })[], ids: string[] = [];

beforeAll(async () => {
  db = await freshDb('tptn_dangky');
  await db.clock(`${FRI} 12:00+07`);
  w = await db.week('2026-12-28');
  [A, B, C] = [await db.unit('Chi hội SV Sông Hậu', 'SONGHAU'), await db.unit('Chi hội SV Cồn Ấu', 'CONAU'), await db.unit('CLB Guitar Phù Sa', 'GUITAR')];
  [fee, map, head, admin] = [await db.staff('Thu phí', ['fee']), await db.staff('Sơ đồ', ['map']), await db.staff('Trưởng', ['head']), await db.staff('Quản trị', ['admin'])];
});
afterAll(() => db.close());

const slot = (d: number, p: 'S' | 'C', cart: number) => ({ session_id: w.s(d, p), cart_id: cart });
const status = async (id: string) => (await db.sql('select status from public.orders where id = $1', [id]))[0].status;

describe('giờ mở và đóng', () => {
  test('trang chính biết giờ mở và lệ phí của đợt sắp tới; chạy lại tệp thêm lệ phí thì hàm vẫn vậy', async () => {
    const body = async () => (await db.sql(`select pg_get_functiondef('public.get_public_today()'::regprocedure) as d`))[0].d, before = await body();
    const { registration: r } = await db.rpc(null, 'get_public_today');
    expect([r.week_no, r.fee, Date.parse(r.open_at), Date.parse(r.close_at)]).toEqual([79, 25000, Date.parse(`${FRI}T13:00+07:00`), Date.parse(`${FRI}T17:00+07:00`)]);
    await db.sql(readFileSync('supabase/migrations/20261226000050_le_phi_trang_chinh.sql', 'utf8'));
    expect(await body()).toBe(before);
  });
  test('chưa tới 13h00 thì chưa giữ được, đúng 13h00 thì được', async () => {
    expect(await fails(db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(0, 'S', 1)] }))).toBe('NOT_OPEN_YET');
    await db.clock(`${FRI} 13:00+07`);
    const h = await db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(0, 'S', 1), slot(1, 'C', 2)] });
    expect(h.failed).toEqual([]);
    expect(h.amount).toBe(50000);
    expect(Date.parse(h.hold_expires_at) - Date.parse(h.server_now)).toBeCloseTo(15 * 60e3, -3);
  });
  test('đổi xe mà xe mới vừa mất thì xe cũ vẫn còn', async () => {
    await db.rpc(B, 'hold_slots', { p_week: w.id, p_slots: [slot(0, 'S', 3)] });
    const h = await db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(0, 'S', 3), slot(1, 'C', 2)] });
    expect(h.failed).toEqual([slot(0, 'S', 3)]);
    const carts = await db.sql('select cart_id from public.bookings where order_id = $1 and active order by cart_id', [h.order_id]);
    expect(carts.map((c) => c.cart_id)).toEqual([1, 2]);
  });
  test('hai xe cùng buổi vượt giới hạn, đơn quá 9 lượt bị chặn', async () => {
    expect(await fails(db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(0, 'S', 1), slot(0, 'S', 2)] }))).toBe('LIMIT_SESSION');
    expect(await fails(db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: Array.from({ length: 10 }, (_, i) => slot(i % 5, i < 5 ? 'S' : 'C', 5)) }))).toBe('ORDER_FULL');
  });
  test('hết 15 phút mà chưa có ảnh thì xe về tay người khác ngay, không cần việc chạy nền', async () => {
    await db.clock(`${FRI} 13:16+07`);
    const h = await db.rpc(C, 'hold_slots', { p_week: w.id, p_slots: [slot(0, 'S', 3)] });
    expect(h.failed).toEqual([]);
    expect((await db.rpc(B, 'get_my_orders')).orders[0].status).toBe('expired');
  });
});

describe('khai hàng, nộp ảnh, gửi', () => {
  let id: string;
  test('thiếu từng thứ thì máy chủ từ chối', async () => {
    id = (await db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(2, 'S', 1)] })).order_id;
    expect(await fails(db.rpc(A, 'submit_order', { p_order: id }))).toBe('PROOF_REQUIRED');
    await db.rpc(A, 'attach_proof', { p_order: id, p_path: `${A.unit}/${id}/a.webp`, p_sha256: sha('a'), p_idem: uuid() });
    expect(await fails(db.rpc(A, 'submit_order', { p_order: id }))).toBe('ITEMS_REQUIRED');
    expect(await fails(db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(2, 'S', 2)] }))).toBe('ORDER_HAS_PROOF');
    expect(await fails(db.rpc(A, 'save_items', { p_order: id, p_items: [{ ...db.item, price: 500 }], p_uses_equipment: false, p_equipment: [] }))).toBe('BAD_ITEM');
    await db.rpc(A, 'save_items', { p_order: id, p_items: [{ ...db.item, name: 'Bia tươi' }], p_uses_equipment: null, p_equipment: null });
    expect(await fails(db.rpc(A, 'submit_order', { p_order: id }))).toBe('EQUIPMENT_REQUIRED');
    await db.rpc(A, 'save_items', { p_order: id, p_items: [{ ...db.item, name: 'Bia tươi' }], p_uses_equipment: true, p_equipment: [{ kind: 'device', label: 'Bếp từ', quantity: 1, watts: 2000, fire_plan: 'extinguisher' }] });
    expect(await fails(db.rpc(A, 'submit_order', { p_order: id }))).toBe('EXPLAIN_REQUIRED');
    await db.rpc(A, 'save_items', { p_order: id, p_items: [db.item], p_uses_equipment: true, p_equipment: [{ kind: 'device', label: 'Bếp từ', quantity: 1, watts: 2000, fire_plan: 'extinguisher' }] });
    expect(await fails(db.rpc(B, 'submit_order', { p_order: id }))).toBe('ORDER_NOT_FOUND');
  });
  test('có ảnh thì giữ tới 17h00; gửi hai lần vẫn một đơn; gửi rồi không sửa được', async () => {
    expect(new Date((await db.rpc(A, 'get_order', { p_order: id })).hold_expires_at).toISOString()).toBe('2026-12-25T10:00:00.000Z');
    const a = await db.rpc(A, 'submit_order', { p_order: id }), b = await db.rpc(A, 'submit_order', { p_order: id });
    expect(b).toEqual(a);
    expect(await fails(db.rpc(A, 'save_items', { p_order: id, p_items: [db.item], p_uses_equipment: false, p_equipment: [] }))).toBe('WRONG_STATE');
  });
  test('bấm nộp ảnh hai lần cùng khóa chỉ có một minh chứng', async () => {
    const h = await db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(3, 'S', 1)] }), k = uuid();
    for (let i = 0; i < 2; i++) await db.rpc(A, 'attach_proof', { p_order: h.order_id, p_path: `${A.unit}/${h.order_id}/x.webp`, p_sha256: sha('x'), p_idem: k });
    expect((await db.sql('select count(*) n from public.payment_proofs where order_id = $1', [h.order_id]))[0].n).toBe(1);
    expect(await fails(db.rpc(A, 'attach_proof', { p_order: h.order_id, p_path: `${B.unit}/${h.order_id}/x.webp`, p_sha256: sha('x'), p_idem: uuid() }))).toBe('BAD_PATH');
  });
  test('từ cảnh báo hàng cấm: so nguyên từ và giữ dấu', async () => {
    const names = ['Bia', 'thuốc lá điện tử', 'trà đào', 'bìa sổ handmade', 'bánh rượu nếp', 'dao rọc giấy', 'tra dao', 'RƯỢU VANG', 'podcast'];
    const r = await db.rpc(A, 'check_item_names', { p_names: names });
    expect(r.map((x: any) => x.name)).toEqual(['Bia', 'thuốc lá điện tử', 'bánh rượu nếp', 'dao rọc giấy', 'tra dao', 'RƯỢU VANG']);
    expect(r[1].rule_line).toBe(1);
  });
});

describe('lỡ chuyển tiền mà hết giờ', () => {
  test('xe còn trống thì lấy lại được, xe đã mất thì đổi xe hoặc xin hoàn', async () => {
    const h = await db.rpc(B, 'hold_slots', { p_week: w.id, p_slots: [slot(4, 'S', 1)] });
    await db.clock(`${FRI} 13:40+07`);
    const r = await db.rpc(B, 'attach_proof', { p_order: h.order_id, p_path: `${B.unit}/${h.order_id}/1.webp`, p_sha256: sha('b1'), p_idem: uuid() });
    expect(r.status).toBe('draft');
    await db.rpc(B, 'save_items', { p_order: h.order_id, p_items: [db.item], p_uses_equipment: false, p_equipment: [] });
    await db.rpc(B, 'submit_order', { p_order: h.order_id });

    const h2 = await db.rpc(B, 'hold_slots', { p_week: w.id, p_slots: [slot(4, 'C', 1)] });
    await db.clock(`${FRI} 14:10+07`);
    await db.rpc(C, 'hold_slots', { p_week: w.id, p_slots: [slot(4, 'C', 1)] });
    const args = { p_order: h2.order_id, p_path: `${B.unit}/${h2.order_id}/2.webp`, p_sha256: sha('b2'), p_idem: uuid() };
    expect(await fails(db.rpc(B, 'attach_proof', args))).toBe('SLOT_LOST');
    const sw = await db.rpc(B, 'claim_paid_expired', { ...args, p_choice: 'switch', p_slots: [slot(4, 'C', 2)] });
    expect(sw.status).toBe('draft');
    expect((await db.sql('select transfer_text t from public.orders where id = $1', [h2.order_id]))[0].t).toBe('TPT_CONAU_CHIEU_0101');
  });
  test('xin hoàn thì có khoản chờ BQL đối chiếu, không mất dấu tiền', async () => {
    await db.clock(`${FRI} 14:40+07`);   // đơn của C ở trên hết giờ
    const id = (await db.rpc(C, 'get_my_orders')).orders[0].id;
    await db.rpc(C, 'claim_paid_expired', { p_order: id, p_path: `${C.unit}/${id}/r.webp`, p_sha256: sha('c'), p_idem: uuid(), p_choice: 'refund' }).catch(async () => {
      await db.rpc(C, 'get_home'); await db.sql('select private.tick()');
      await db.rpc(C, 'claim_paid_expired', { p_order: id, p_path: `${C.unit}/${id}/r.webp`, p_sha256: sha('c'), p_idem: uuid(), p_choice: 'refund' });
    });
    const q = await db.rpc(fee, 'get_refunds');
    expect(q.rows[0]).toMatchObject({ status: 'checking', amount: 25000, reason: 'slot_lost' });
    await db.rpc(fee, 'decide_refund', { p_refund: q.rows[0].id, p_amount: 25000 });
    await db.rpc(fee, 'mark_refund_done', { p_refund: q.rows[0].id });
    expect((await db.sql('select status from public.refunds where id = $1', [q.rows[0].id]))[0].status).toBe('done');
  });
});

describe('hàng chờ, duyệt, công bố', () => {

  test('buổi kín thì vào hàng chờ, còn xe thì không', async () => {
    units = await Promise.all(Array.from({ length: 6 }, (_, i) => db.unit(`Đội Mẫu ${'ABCDEF'[i]}`, 'MAU' + i)));
    expect(await fails(db.rpc(B, 'join_waitlist', { p_session: w.s(1, 'S') }))).toBe('STILL_ROOM');
    ids = [];
    for (const [i, u] of units.entries()) ids.push(await db.order(u, w, [slot(1, 'S', i + 1)]));
    expect((await db.rpc(B, 'join_waitlist', { p_session: w.s(1, 'S') })).ahead).toBe(0);
    expect((await db.rpc(C, 'join_waitlist', { p_session: w.s(1, 'S') })).ahead).toBe(1);
  });
  test('17h00 khóa: không giữ, không gửi, không sửa', async () => {
    const h = await db.rpc(units[0], 'hold_slots', { p_week: w.id, p_slots: [slot(2, 'C', 6)] });
    await db.rpc(units[0], 'attach_proof', { p_order: h.order_id, p_path: `${units[0].unit}/${h.order_id}/z.webp`, p_sha256: sha('z'), p_idem: uuid() });
    await db.rpc(units[0], 'save_items', { p_order: h.order_id, p_items: [db.item], p_uses_equipment: false, p_equipment: [] });
    await db.clock(`${FRI} 17:00+07`);
    expect(await fails(db.rpc(units[0], 'submit_order', { p_order: h.order_id }))).toBe('HOLD_EXPIRED');
    expect(await fails(db.rpc(A, 'hold_slots', { p_week: w.id, p_slots: [slot(2, 'C', 5)] }))).toBe('CLOSED');
    await db.sql('select private.tick()');
    expect(await status(h.order_id)).toBe('rejected');
    expect((await db.rpc(fee, 'get_refunds')).rows.some((r: any) => r.order_id === h.order_id && r.status === 'checking')).toBe(true);
  });
  test('chuyển dư thì tự có khoản hoàn; hai người duyệt cùng đơn thì người sau bị báo', async () => {
    const [{ version }] = await db.sql('select version from public.orders where id = $1', [ids[0]]);
    const fee2 = await db.staff('Thu phí 2', ['fee']);
    const both = await Promise.allSettled([fee, fee2].map((x) => db.rpc(x, 'review_order', { p_order: ids[0], p_decision: 'approve', p_version: version, p_received: 40000 })));
    expect(both.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((both.find((x) => x.status === 'rejected') as PromiseRejectedResult).reason.code).toBe('VERSION_CONFLICT');
    expect((await db.sql('select amount, status from public.refunds where order_id = $1', [ids[0]]))[0]).toEqual({ amount: 15000, status: 'pending' });
  });
  test('trả lại, bổ sung, quá hạn; không hợp lệ thì nhả xe', async () => {
    const v = async (id: string) => (await db.sql('select version from public.orders where id = $1', [id]))[0].version;
    expect(await fails(db.rpc(fee, 'review_order', { p_order: ids[1], p_decision: 'fix', p_version: await v(ids[1]), p_reason: 'blurry', p_fix_until: '2026-12-26T09:00:00+07:00' }))).toBe('BAD_FIX_UNTIL');
    await db.rpc(fee, 'review_order', { p_order: ids[1], p_decision: 'fix', p_version: await v(ids[1]), p_reason: 'blurry', p_fix_until: '2026-12-25T22:00:00+07:00' });
    await db.rpc(units[1], 'attach_proof', { p_order: ids[1], p_path: `${units[1].unit}/${ids[1]}/new.webp`, p_sha256: sha('new'), p_idem: uuid() });
    await db.rpc(units[1], 'submit_order', { p_order: ids[1] });
    await db.approve(fee, ids[1]);
    await db.rpc(fee, 'review_order', { p_order: ids[2], p_decision: 'reject', p_version: await v(ids[2]), p_reason: 'no_money', p_refund: 0 });
    expect((await db.sql('select active from public.bookings where order_id = $1', [ids[2]]))[0].active).toBe(false);
    for (const i of [3, 4]) await db.approve(fee, ids[i]);
  });
  test('trước 8h00 đơn vị thấy "chờ công bố", ảnh trùng được cảnh báo', async () => {
    const o = await db.rpc(units[0], 'get_order', { p_order: ids[0] });
    expect([o.status, o.published]).toEqual(['approved', false]);
    const m = await db.rpc(B, 'get_week_map', { p_week: w.id });
    expect(m.slots.filter((x: any) => x[2] === 'c')).toEqual([]);           // đơn vị khác chưa thấy dấu đã xác nhận
    await db.sql('update public.payment_proofs set sha256 = $1 where order_id in ($2, $3)', [sha('dup'), ids[5], ids[4]]);
    const q = await db.rpc(fee, 'get_review_queue');
    expect(q.orders.find((x: any) => x.id === ids[5]).same_image).toHaveLength(1);
  });
  test('áp dụng xếp chỗ: vướng một dòng thì không ghi dòng nào', async () => {
    const { wishes } = await db.rpc(map, 'get_waitlist', { p_week: w.id });
    const bad = [{ wish_id: wishes[0].id, session_id: w.s(1, 'S'), cart_id: 3 }, { wish_id: wishes[1].id, session_id: w.s(1, 'S'), cart_id: 1 }];
    const e = await db.rpc(map, 'apply_assignment', { p_week: w.id, p_placements: bad }).catch((x) => x as RpcError);
    expect(e.code).toBe('ASSIGN_CONFLICT');
    expect(e.detail.rows).toEqual([{ wish_id: wishes[1].id, code: 'SLOT_TAKEN' }]);
    expect((await db.rpc(map, 'get_waitlist', { p_week: w.id })).wishes).toHaveLength(2);
    expect(await db.rpc(map, 'apply_assignment', { p_week: w.id, p_placements: bad.slice(0, 1) })).toBe(1);
    expect((await db.rpc(B, 'get_my_orders')).orders[0]).toMatchObject({ status: 'awaiting_payment', transfer_text: 'TPT_CONAU_SANG_2912' });
  });
  test('8h00 thứ Bảy công bố; đơn chờ phí quá 24 giờ thì xe sang đơn vị kế tiếp', async () => {
    await db.clock('2026-12-26 07:59+07');
    expect((await db.rpc(null, 'get_public_today')).week).toBeNull();
    await db.clock('2026-12-26 08:00+07');
    expect((await db.rpc(null, 'get_public_today')).week.week_no).toBe(79);   // chưa cần việc chạy nền
    await db.sql('select private.tick()');
    const note = (await db.rpc(units[0], 'get_notifications')).find((n: any) => n.title === 'Kết quả đăng ký tuần 79');
    expect(note.body).toBe('Xe số 1, sáng Thứ Ba 29/12');
    await db.clock('2026-12-27 08:01+07');
    await db.sql('select private.tick()');
    const c = (await db.rpc(C, 'get_my_orders')).orders[0];
    expect([c.status, c.origin, c.bookings[0].cart]).toEqual(['awaiting_payment', 'waitlist', 3]);
  });
  test('sau công bố, đổi chỗ phải chờ Trưởng BQL', async () => {
    const [b] = await db.sql('select id from public.bookings where order_id = $1', [ids[0]]);
    expect(await db.rpc(map, 'move_booking', { p_booking: b.id, p_session: w.s(1, 'C'), p_cart: 4 })).toBe('waiting');
    expect((await db.sql('select cart_id from public.bookings where id = $1', [b.id]))[0].cart_id).toBe(1);
    const [c] = await db.rpc(head, 'get_changes', { p_week: w.id });
    expect(await fails(db.rpc(admin, 'decide_change', { p_change: c.id, p_apply: true }))).toBe('NOT_ALLOWED');
    await db.rpc(head, 'decide_change', { p_change: c.id, p_apply: true });
    expect((await db.sql('select cart_id, session_id from public.bookings where id = $1', [b.id]))[0]).toEqual({ cart_id: 4, session_id: w.s(1, 'C') });
    expect((await db.rpc(null, 'get_public_today')).week.changes).toHaveLength(1);
  });
  test('đổi chỗ hai đơn vị cho nhau', async () => {
    const [x, y] = await db.sql('select b.id from public.bookings b where b.order_id = any($1) and b.active order by cart_id', [[ids[3], ids[4]]]);
    await db.rpc(map, 'swap_bookings', { p_booking: x.id, p_other: y.id });
    const [c] = await db.rpc(head, 'get_changes', { p_week: w.id });
    await db.rpc(head, 'decide_change', { p_change: c.id, p_apply: true });
    expect((await db.sql('select cart_id from public.bookings where id = any($1) order by array_position($1, id)', [[x.id, y.id]])).map((r) => r.cart_id)).toEqual([5, 4]);
  });
});

describe('phản ánh, hủy, khóa buổi, xe hỏng', () => {
  test('phản ánh có lúc 8h00, hết lúc 10h00', async () => {
    const o = (await db.rpc(A, 'get_my_orders')).orders.find((x: any) => x.status === 'submitted');
    await db.approve(fee, o.id);
    const f = () => db.rpc(A, 'file_complaint', { p_id: uuid(), p_order: o.id, p_reason: 'Sai buổi đã chọn' });
    await db.clock('2026-12-26 07:59+07'); await db.sql(`update public.weeks set published_at = null`);
    await db.sql(`update public.orders set reviewed_at = '2026-12-26 06:00+07' where id = $1`, [o.id]);
    expect(await fails(f())).toBe('COMPLAINT_CLOSED');
    await db.clock('2026-12-26 08:00+07'); await f();
    await db.clock('2026-12-26 10:00+07'); expect(await fails(f())).toBe('COMPLAINT_CLOSED');
    // đơn có kết quả trễ thì vẫn đủ 2 giờ
    await db.sql(`update public.orders set reviewed_at = '2026-12-26 09:30+07' where id = $1`, [o.id]); await f();
  });
  test('xin hủy trước 24 giờ đề xuất hoàn đủ, trễ hơn là 0', async () => {
    const o = (await db.rpc(A, 'get_my_orders')).orders.find((x: any) => x.status === 'approved');
    expect(o.bookings[0].refund_offer).toBe(25000);
    await db.clock('2026-12-29 07:30+07');            // buổi sáng thứ Tư, còn dưới 24 giờ
    expect((await db.rpc(A, 'get_order', { p_order: o.id })).bookings[0].refund_offer).toBe(0);
    await db.clock('2026-12-28 09:00+07');
    const id = uuid();
    await db.rpc(A, 'create_request', { p_id: id, p_kind: 'cancel', p_order: o.id, p_booking: o.bookings[0].id, p_reason: 'Trùng lịch thi' });
    expect(await db.rpc(map, 'resolve_request', { p_request: id, p_accept: true })).toBe('waiting_head');
    expect(await status(o.id)).toBe('approved');
    const [c] = await db.rpc(head, 'get_changes', { p_week: w.id });
    await db.rpc(head, 'decide_change', { p_change: c.id, p_apply: true });
    expect(await status(o.id)).toBe('cancelled');
    expect((await db.sql('select amount from public.refunds where order_id = $1', [o.id]))[0].amount).toBe(25000);
  });
  test('khóa buổi: mọi đơn vị được báo, có hoàn phí hoặc buổi thay thế', async () => {
    const n = await db.rpc(map, 'lock_session', { p_session: w.s(1, 'S'), p_reason: 'Hội nghị', p_mode: 'ask' });
    expect(n).toBeGreaterThanOrEqual(4);
    const open = (await db.rpc(map, 'get_requests')).filter((q: any) => q.kind === 'locked');
    const [first, second] = open;
    const who = units.concat(B, C).find((u) => u.unit === first.unit.id)!, who2 = units.concat(B, C).find((u) => u.unit === second.unit.id)!;
    await db.rpc(who, 'reply_request', { p_request: first.id, p_body: 'Xin hoàn phí', p_want_refund: true });
    expect(await db.rpc(map, 'resolve_request', { p_request: first.id, p_accept: true })).toBe('accepted');
    expect((await db.sql('select amount, reason from public.refunds where booking_id = $1', [first.booking_id]))[0]).toEqual({ amount: 25000, reason: 'session_locked' });
    await db.rpc(who2, 'reply_request', { p_request: second.id, p_body: 'Xin đổi chiều thứ Năm', p_want_refund: false, p_want_session: w.s(3, 'C'), p_want_cart: 6 });
    expect(await db.rpc(map, 'resolve_request', { p_request: second.id, p_accept: true })).toBe('waiting_head');
  });
  test('xe có đơn vị thì không báo sửa được cho tới khi chuyển họ', async () => {
    const [b] = await db.sql(`select b.cart_id, s.starts_at from public.bookings b join public.sessions s on s.id = b.session_id where b.active and s.starts_at > '2026-12-29' limit 1`);
    const e = await db.rpc(map, 'set_cart_outage', { p_cart: b.cart_id, p_from: '2026-12-28T00:00:00+07:00', p_to: '2027-01-02T00:00:00+07:00', p_reason: 'Gãy bánh' }).catch((x) => x as RpcError);
    expect(e.code).toBe('CART_HAS_BOOKINGS');
    expect((e.detail.rows as any[]).length).toBeGreaterThan(0);
  });
  test('đăng ký bổ sung: từ 17h00 thứ Hai, đóng trước buổi 12 giờ', async () => {
    const h = (d: number, p: 'S' | 'C') => db.rpc(units[5], 'hold_slots', { p_week: w.id, p_slots: [slot(d, p, 5)] });
    await db.clock('2026-12-28 16:59+07'); expect(await fails(h(2, 'S'))).toBe('CLOSED');
    await db.clock('2026-12-28 17:00+07'); const o = await h(2, 'S'); expect(o.failed).toEqual([]);
    await db.rpc(units[5], 'release_hold', { p_order: o.order_id });
    await db.clock('2026-12-29 19:00+07'); expect(await fails(h(2, 'S'))).toBe('CLOSED');
    expect((await h(2, 'C')).failed).toEqual([]);
  });
});

describe('lịch riêng một tuần và giờ bán', () => {
  const hours = async (id: string) => (await db.sql(`select to_char(min(starts_at) at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') as mo, to_char(max(ends_at) at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') as dong, count(*)::int as buoi from public.sessions where week_id = $1`, [id]))[0];
  test('bật thứ Bảy cho một tuần: tuần đó 12 buổi, tuần khác vẫn 10; tắt lại thì về 10', async () => {
    const [x, y] = [await db.week('2027-02-01'), await db.week('2027-02-08')];
    await db.rpc(admin, 'update_week', { p_week: x.id, p: { saturday: true } });
    expect([(await hours(x.id)).buoi, (await hours(y.id)).buoi]).toEqual([12, 10]);
    await db.rpc(admin, 'update_week', { p_week: x.id, p: { saturday: false } });
    expect((await hours(x.id)).buoi).toBe(10);
  });
  test('đổi giờ bán trong Thiết lập: tuần chưa mở đổi theo, tuần đang chạy giữ nguyên kể cả khi sửa riêng tuần đó', async () => {
    const next = await db.week('2027-02-08');
    await db.rpc(admin, 'update_settings', { p: { afternoon_end: '16:30' } });
    expect(await hours(next.id)).toMatchObject({ mo: '07:00', dong: '16:30' });
    expect(await hours(w.id)).toMatchObject({ mo: '07:00', dong: '17:00' });
    const [{ complaint_until }] = await db.sql(`select complaint_until + interval '1 hour' as complaint_until from public.weeks where id = $1`, [w.id]);
    await db.rpc(admin, 'update_week', { p_week: w.id, p: { complaint_until } });
    expect(await hours(w.id)).toMatchObject({ mo: '07:00', dong: '17:00' });
    await db.rpc(admin, 'update_settings', { p: { afternoon_end: '17:00' } });
  });
});

test('tin khẩn: BQL thấy đúng đơn vị nào chưa đọc, đọc hết thì hết tên', async () => {
  await db.rpc(map, 'send_notice', { p_title: 'Mưa lớn, dời xe', p_body: '', p_urgent: true });
  const mine = async () => (await db.rpc(map, 'get_unread_urgent')).find((x: any) => x.title === 'Mưa lớn, dời xe');
  const first = await mine();
  expect(first.unread).toHaveLength(first.total);
  const read = async (x: Who) => db.rpc(x, 'mark_read', { p_ids: (await db.rpc(x, 'get_notifications')).filter((n: any) => n.title === 'Mưa lớn, dời xe').map((n: any) => n.id) });
  await read(A);
  expect((await mine()).unread).not.toContain('Chi hội SV Sông Hậu');
  for (const r of await db.sql(`select user_id from public.profiles where kind = 'unit'`)) await db.sql(`insert into public.notification_reads (notification_id, user_id) select id, $1 from public.notifications where title = 'Mưa lớn, dời xe' on conflict do nothing`, [r.user_id]);
  expect(await mine()).toBeUndefined();
  expect(await fails(db.rpc(A, 'get_unread_urgent'))).toBe('NOT_ALLOWED');
});

test('dữ liệu mẫu nạp được cả khi việc nền đã chạy theo giờ thật', async () => {
  const x = await freshDb('tptn_mau', { bare: true });
  await x.sql(`select private.make_week('2026-12-21')`);
  await x.sql(`update public.weeks set published_at = '2026-12-25 17:06+07'`);
  await x.sql(readFileSync('supabase/seed.sql', 'utf8'));
  expect(await x.sql(`select published_at < '2026-12-19 08:01+07' as kip from public.weeks where week_no = 78`)).toEqual([{ kip: true }]);
  await x.close();
});
