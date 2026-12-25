import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fails, freshDb, RpcError, uuid, type Db, type Who } from './helper';

let db: Db, w: Awaited<ReturnType<Db['week']>>, A: Who & { unit: string }, B: Who & { unit: string }, C: Who & { unit: string };
let fee: Who, map: Who, duty: Who, head: Who, admin: Who, a = '', b = '', token = '';
const buyer = (token: string, code = '0001234567', name = 'Nguyễn Văn A', idem = uuid()) => db.rpc(null, 'add_buyer', { p_token: token, p_name: name, p_code: code, p_class: 'yk1', p_idem: idem });
const booking = async (order: string) => (await db.sql('select id from public.bookings where order_id = $1', [order]))[0].id as string;

beforeAll(async () => {
  db = await freshDb('tptn_buoiban');
  await db.clock('2026-12-25 13:00+07');
  w = await db.week('2026-12-28');
  [A, B, C] = [await db.unit('Chi hội SV Sông Hậu', 'SONGHAU'), await db.unit('Chi hội SV Cồn Ấu', 'CONAU'), await db.unit('CLB Guitar Phù Sa', 'GUITAR')];
  [fee, map, duty, head, admin] = [await db.staff('Thu phí', ['fee']), await db.staff('Sơ đồ', ['map']), await db.staff('Trực', ['duty']), await db.staff('Trưởng', ['head']), await db.staff('Quản trị', ['admin'])];
  const oa = await db.order(A, w, [{ session_id: w.s(0, 'S'), cart_id: 2 }]), ob = await db.order(B, w, [{ session_id: w.s(0, 'S'), cart_id: 3 }]);
  const oc = await db.order(C, w, [{ session_id: w.s(0, 'S'), cart_id: 4 }]);
  await db.approve(fee, oa); await db.approve(fee, ob);
  [a, b] = [await booking(oa), await booking(ob)];
  await db.sql('select public.svc_link_user from public.svc_link_user((select id from auth.users limit 0), $1, null, null, null) where false', ['staff']).catch(() => {});
  void oc;
});
afterAll(() => db.close());

describe('nhận xe và bày hàng', () => {
  test('chưa công bố hoặc chưa duyệt thì không mở được màn Buổi bán', async () => {
    expect(await fails(db.rpc(A, 'get_my_booking', { p_booking: a }))).toBe('BOOKING_NOT_READY');
    await db.clock('2026-12-28 06:10+07');
    const cb = (await db.sql('select b.id from public.bookings b where unit_id = $1', [C.unit]))[0].id;
    expect(await fails(db.rpc(C, 'get_my_booking', { p_booking: cb }))).toBe('BOOKING_NOT_READY');
    expect(await fails(db.rpc(B, 'get_my_booking', { p_booking: a }))).toBe('BOOKING_NOT_READY');
    expect((await db.rpc(A, 'get_my_booking', { p_booking: a })).cart).toBe(2);
  });
  test('kho giao xe từ 6h30; quét nhầm xe số 3 thì báo ngay', async () => {
    const got = (cart: number, extra = {}) => db.rpc(A, 'receive_cart', { p_booking: a, p_cart_seen: cart, p_condition: 'ok', ...extra });
    expect(await fails(got(2))).toBe('TOO_EARLY');
    await db.clock('2026-12-28 06:30+07');
    const e = await got(3).catch((x) => x as RpcError);
    expect([e.code, e.detail]).toEqual(['WRONG_CART', { seen: 3, mine: 2 }]);
    expect(await fails(got(2, { p_condition: 'damaged' }))).toBe('PHOTO_REQUIRED');
    await got(2);
    await db.rpc(A, 'save_checklist', { p_booking: a, p_done: ['Có bảng giá, chữ rõ'], p_ready: true });
    expect((await db.rpc(A, 'get_my_booking', { p_booking: a })).handover.ready_at).toBeTruthy();
  });
});

describe('ghi người mua', () => {
  test('6h59 và 11h00 đều bị từ chối, trong giờ thì nhận', async () => {
    token = (await db.rpc(A, 'get_buyer_link', { p_booking: a })).token;
    expect(token).toMatch(/^[\w-]{32}$/);
    await db.clock('2026-12-28 06:59+07'); expect(await fails(buyer(token))).toBe('BUYER_CLOSED');
    await db.clock('2026-12-28 11:00+07'); expect(await fails(buyer(token))).toBe('BUYER_CLOSED');
    await db.clock('2026-12-28 07:00+07');
    const k = uuid(), r1 = await buyer(token, '0001234567', 'Nguyễn  Văn A', k), r2 = await buyer(token, '0001234567', 'Nguyễn Văn A', k);
    expect(r1).toEqual(r2);
    expect(await db.rpc(null, 'get_buyer_status', { p_receipt: r1.receipt })).toBe('pending');
    for (const bad of [['123', 'Lê B'], ['0001234567', 'L']]) expect(await fails(buyer(token, bad[0], bad[1]))).toBe('BUYER_BAD_INPUT');
    const l = await db.rpc(A, 'list_session_buyers', { p_booking: a });
    expect(l.rows[0]).toMatchObject({ name: 'Nguyễn Văn A', code: '…4567', class: 'YK1' });
    expect(await fails(db.rpc(B, 'confirm_buyer', { p_record: l.rows[0].id, p_sold: true }))).toBe('RECORD_NOT_FOUND');
    expect(await db.rpc(A, 'confirm_buyer', { p_record: l.rows[0].id, p_sold: true })).toBe('confirmed');
    expect(await db.rpc(null, 'get_buyer_status', { p_receipt: r1.receipt })).toBe('confirmed');
  });
  test('đổi mã xong thì mã cũ chết', async () => {
    const old = token;
    token = await db.rpc(A, 'rotate_buyer_link', { p_booking: a });
    expect(await fails(buyer(old))).toBe('BUYER_LINK_OFF');
  });
  test('80 phiếu cùng lúc thì nhận đúng 30 phiếu mỗi phút', async () => {
    const t = (await db.rpc(B, 'get_buyer_link', { p_booking: b })).token;
    const r = await Promise.allSettled(Array.from({ length: 80 }, (_, i) => buyer(t, '000' + String(1000000 + i))));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(30);
    expect(new Set(r.filter((x) => x.status === 'rejected').map((x) => (x as PromiseRejectedResult).reason.code))).toEqual(new Set(['BUYER_BUSY']));
  });
  test('mua 3 lần cùng xe cùng buổi: lưu 3 phiếu, tổng hợp 1 lượt; đổi cách tính thì 3', async () => {
    for (let i = 0; i < 2; i++) await db.rpc(A, 'add_buyer_manual', { p_booking: a, p_name: 'Nguyễn Văn A', p_code: '0001234567', p_class: 'YK1', p_idem: uuid() });
    const row = async () => (await db.rpc(admin, 'export_buyers', { p_from: '2026-12-01', p_to: '2027-01-31' })).find((x: any) => x.student_code === '0001234567');
    expect((await row()).luot).toBe(1);
    await db.rpc(admin, 'update_settings', { p: { buyer_count_rule: 'sale' } });
    expect((await row()).luot).toBe(3);
    await db.rpc(admin, 'update_settings', { p: { buyer_count_rule: 'session' } });
    expect((await db.rpc(admin, 'export_buyers', { p_from: '2026-12-01', p_to: '2027-01-31' }))).toHaveLength(1);   // phiếu chưa xác nhận không tính
  });
  test('phiếu gõ tay sau giờ bán có nhãn, quá hạn báo cáo thì đóng và ẩn tên', async () => {
    await db.clock('2026-12-28 11:20+07');
    await db.rpc(A, 'add_buyer_manual', { p_booking: a, p_name: 'Trần Thị B', p_code: '0007654321', p_class: 'YK2', p_idem: uuid() });
    expect((await db.sql('select after_hours from public.buyer_records where student_code = $1', ['0007654321']))[0].after_hours).toBe(true);
    await db.clock('2026-12-28 11:30+07');
    expect(await fails(db.rpc(A, 'add_buyer_manual', { p_booking: a, p_name: 'Trần Thị C', p_code: '0007654322', p_class: 'YK2', p_idem: uuid() }))).toBe('BUYER_CLOSED');
    const l = await db.rpc(A, 'list_session_buyers', { p_booking: a });
    expect([l.rows, l.confirmed]).toEqual([[], 4]);
  });
});

describe('báo cáo, hỏng xe, vi phạm', () => {
  test('thiếu ảnh hay chưa tick thì không nhận; sau 11h30 có nhãn trễ', async () => {
    const send = (x: object) => db.rpc(A, 'submit_report', { p_booking: a, p_clean_photo: `${A.unit}/${a}/1.webp`, p_cart_photo: `${A.unit}/${a}/2.webp`, p_condition: 'ok', p_utilities: 'unused', p_confirmed: true, ...x });
    await db.clock('2026-12-28 11:05+07');
    expect(await fails(send({ p_cart_photo: null }))).toBe('PHOTO_REQUIRED');
    expect(await fails(send({ p_confirmed: false }))).toBe('REPORT_INCOMPLETE');
    expect(await send({})).toEqual({ late: false });
    expect(await db.rpc(B, 'submit_report', { p_booking: b, p_clean_photo: `${B.unit}/${b}/1.webp`, p_cart_photo: `${B.unit}/${b}/2.webp`, p_condition: 'ok', p_utilities: 'ok', p_confirmed: true }).then(async () => (await db.sql('select is_late from public.session_reports where booking_id = $1', [b]))[0].is_late)).toBe(false);
    await db.sql('delete from public.session_reports where booking_id = $1', [b]);
    await db.clock('2026-12-28 11:31+07');
    const at = await db.rpc(duty, 'remind_report', { p_booking: b });
    expect(at).toBeTruthy();
    const row = (await db.rpc(duty, 'get_reports', { p_date: '2026-12-28' })).rows.find((x: any) => x.id === b);
    expect(row.report.submitted_at).toBeNull();
    expect(row.contact_name).toBeNull();          // người trực không thấy người phụ trách
    await db.rpc(duty, 'review_report', { p_booking: a, p_ok: false, p_note: 'Còn rác' });
    expect((await db.rpc(A, 'get_notifications'))[0].title).toBe('Báo cáo chưa đạt');
  });
  test('báo hỏng: BQL thấy, ngưng dùng thì trả về các lượt sắp tới', async () => {
    await db.clock('2026-12-28 17:00+07');
    const id = uuid();
    await db.rpc(A, 'report_damage', { p_id: id, p_booking: a, p_cart: 2, p_part: 'Bánh xe', p_description: 'Kẹt bánh', p_photos: [`${A.unit}/${a}/h.webp`] });
    expect((await db.rpc(map, 'get_notifications'))[0].title).toContain('Báo hỏng');
    const [u] = await db.sql('select id from public.units where code = $1', ['GUITAR']);
    await db.sql('insert into public.payment_accounts (bank_bin, account_no, account_name) values ($1, $2, $3)', ['970400', '0000000000', 'TAI KHOAN MAU']);
    await db.rpc(map, 'add_booking', { p_week: w.id, p_unit: u.id, p_session: w.s(3, 'S'), p_cart: 2, p_reason: 'Thử' });
    expect(await db.rpc(map, 'update_damage', { p_id: id, p_status: 'repairing', p_usable: false })).toMatchObject([{ unit: 'CLB Guitar Phù Sa', slot: 'Xe số 2, sáng Thứ Năm 31/12' }]);
  });
  test('đã nhắc 1 lần thì lần sau web đề nghị mức lần 2; tạm dừng thì phiếu người mua tắt ngay', async () => {
    await db.clock('2026-12-28 09:00+07');
    expect((await db.rpc(duty, 'suggest_level', { p_unit: A.unit, p_kind: 'loa' })).level).toBe('minor');
    await db.rpc(duty, 'record_violation', { p_id: uuid(), p_unit: null, p_booking: a, p_kind: 'loa', p_level: 'minor' });
    expect((await db.rpc(duty, 'suggest_level', { p_unit: A.unit, p_kind: 'bang_gia' })).level).toBe('repeat');
    const v = uuid();
    await db.rpc(duty, 'record_violation', { p_id: v, p_unit: null, p_booking: a, p_kind: 'bang_gia', p_level: 'repeat', p_note: 'Vẫn chưa có bảng giá' });
    expect(await fails(buyer(token))).toBe('BUYER_CLOSED');
    await db.rpc(A, 'reply_violation', { p_id: v, p_reply: 'Đã treo bảng giá' });
    expect(await fails(db.rpc(duty, 'conclude_violation', { p_id: v, p_status: 'withdrawn' }))).toBe('NOT_ALLOWED');
    await db.rpc(head, 'conclude_violation', { p_id: v, p_status: 'withdrawn', p_conclusion: 'Ghi nhầm xe' });
    expect((await buyer(token)).receipt).toBeTruthy();
  });
  test('phiếu kiểm tra: dòng chưa đạt phải có ảnh hoặc ghi chú', async () => {
    const p = (x: object) => db.rpc(duty, 'record_inspection', { p_id: uuid(), p_session: w.s(0, 'S'), p_cart: 2, p_checks: { place: 'ok', price: 'bad' }, ...x });
    expect(await fails(p({}))).toBe('PROOF_OF_FAULT');
    await p({ p_note: 'Bảng giá chữ nhỏ' });
    expect((await db.rpc(duty, 'get_duty_board', { p_session: w.s(0, 'S') })).carts[1].inspections).toHaveLength(1);
  });
  test('chỉ Trưởng BQL cấm được; cấm 2 đợt thì tuần 81 đăng ký lại được; tuần bỏ qua không tính', async () => {
    await db.clock('2026-12-28 12:00+07');
    for (const x of [duty, map, fee, admin]) expect(await fails(db.rpc(x, 'ban_unit', { p_unit: B.unit, p_rounds: 2, p_reason: 'Hàng cấm' }))).toBe('NOT_ALLOWED');
    const ban = await db.rpc(head, 'ban_unit', { p_unit: B.unit, p_rounds: 2, p_reason: 'Hàng cấm' });
    expect([ban.from, ban.to]).toEqual([80, 81]);
    const hold = async (monday: string, t: string) => { await db.clock(t); const k = await db.week(monday); return db.rpc(B, 'hold_slots', { p_week: k.id, p_slots: [{ session_id: k.s(0, 'S'), cart_id: 1 }] }); };
    const e = await hold('2027-01-04', '2027-01-01 13:05+07').catch((x) => x as RpcError);
    expect([e.code, e.detail]).toEqual(['UNIT_BANNED', { to_week_no: 81, reason: 'Hàng cấm' }]);
    const [{ id: w81 }] = await db.sql('select id from public.weeks where week_no = 81');
    await db.rpc(admin, 'update_week', { p_week: w81, p: { skipped: true } });
    expect(await fails(hold('2027-01-18', '2027-01-15 13:05+07'))).toBe('UNIT_BANNED');
    expect((await hold('2027-01-25', '2027-01-22 13:05+07')).failed).toEqual([]);
  });
});

describe('cuối học kỳ và chạy nền', () => {
  test('chốt điểm rồi tới hạn thì xóa hẳn tên, giữ con số', async () => {
    const t = uuid();
    await db.clock('2027-02-01 08:00+07');
    await db.rpc(admin, 'save_term', { p_id: t, p_name: 'HK1 2026-2027', p_from: '2026-09-01', p_to: '2027-01-31' });
    await db.rpc(admin, 'close_term', { p_id: t });
    const before = (await db.rpc(A, 'list_session_buyers', { p_booking: a })).confirmed;
    await db.clock('2027-02-25 08:00+07'); await db.sql('select private.daily()');
    expect((await db.rpc(admin, 'get_notifications')).some((n: any) => n.title.startsWith('Sắp xóa thông tin'))).toBe(true);
    await db.clock('2027-03-04 08:00+07'); await db.sql('select private.daily()'); await db.sql('select private.daily()');
    expect((await db.sql('select count(*) n from public.buyer_records'))[0].n).toBe(0);
    expect((await db.rpc(A, 'list_session_buyers', { p_booking: a })).confirmed).toBe(before);
    expect(before).toBeGreaterThan(3);
  });
  test('chạy nền lặp lại không sinh thông báo trùng; nhắc hạn duyệt và bảng phân công', async () => {
    await db.clock('2027-03-05 12:00+07');
    for (let i = 0; i < 3; i++) await db.sql('select private.tick()');
    const n = (await db.rpc(head, 'get_notifications')).filter((x: any) => x.title.startsWith('Bảng phân công'));
    expect(n).toHaveLength(1);
    expect(await db.rpc(admin, 'suggest_shifts', { p_week: (await db.sql(`select id from public.weeks where starts_on = '2027-03-08'`))[0].id })).toBeGreaterThan(10);
  });
  test('sao lưu tuần không có tên người mua, khôi phục được vào chỗ trống', async () => {
    const f = await db.rpc(admin, 'backup_week', { p_week: w.id });
    expect(JSON.stringify(f)).not.toContain('0001234567');
    await db.sql('delete from public.booking_items where booking_id = $1', [a]);
    const r = await db.rpc(admin, 'restore_week', { p_backup: f });
    expect(r.booking_items).toBe(1);
    expect(r.orders).toBe(0);
  });
});
