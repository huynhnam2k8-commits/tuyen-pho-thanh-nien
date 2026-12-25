import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fails, freshDb, uuid, type Db, type Who } from './helper';

// Ma trận mục 17.2, mỗi ô một phép gọi thẳng như gọi API.
let db: Db, w: Awaited<ReturnType<Db['week']>>;
const who: Record<string, Who | null> = { khach: null };
let A: Who & { unit: string }, B: Who & { unit: string }, orderA = '', bookingA = '';
const ALL = ['khach', 'donvi', 'donvikhac', 'truc', 'thuphi', 'sodo', 'truong', 'quantri'];

beforeAll(async () => {
  db = await freshDb('tptn_quyen');
  await db.clock('2026-12-25 13:00+07');
  w = await db.week('2026-12-28');
  [A, B] = [await db.unit('Chi hội SV Sông Hậu', 'SONGHAU'), await db.unit('Chi hội SV Cồn Ấu', 'CONAU')];
  Object.assign(who, { donvi: A, donvikhac: B, truc: await db.staff('Trực', ['duty']), thuphi: await db.staff('Thu phí', ['fee']), sodo: await db.staff('Sơ đồ', ['map']), truong: await db.staff('Trưởng', ['head']), quantri: await db.staff('Quản trị', ['admin']) });
  await db.sql(`update public.units set contact_name = 'Lê Mẫu', contact_phone = '0900000000' where id = $1`, [A.unit]);
  await db.sql(`insert into public.payment_accounts (bank_bin, account_no, account_name) values ('970400', '0000000000', 'TAI KHOAN MAU')`);
  orderA = await db.order(A, w, [{ session_id: w.s(0, 'S'), cart_id: 2 }]);
  await db.approve(who.thuphi!, orderA);
  bookingA = (await db.sql('select id from public.bookings where order_id = $1', [orderA]))[0].id;
  await db.clock('2026-12-28 08:00+07');
  await db.rpc(A, 'add_buyer_manual', { p_booking: bookingA, p_name: 'Nguyễn Văn A', p_code: '0001234567', p_class: 'YK1', p_idem: uuid() });
  await db.rpc(who.truc!, 'record_violation', { p_id: uuid(), p_unit: null, p_booking: bookingA, p_kind: 'loa', p_level: 'minor' });
});
afterAll(() => db.close());

/** Ai gọi được thì trả kết quả, ai không được thì phải bị từ chối, không phải trả rỗng mập mờ */
function cell(name: string, allowed: string[], call: (x: Who | null) => Promise<unknown>) {
  test.each(ALL)(`${name}: %s`, async (r) => {
    const out = await fails(call(who[r]).then((v) => { if (v === null || v === undefined || (Array.isArray(v) && !v.length)) throw new Error('trả rỗng'); }));
    if (allowed.includes(r)) expect(out).toBe('KHÔNG LỖI');
    else expect(['DENIED', 'NOT_ALLOWED', 'ORDER_NOT_FOUND', 'BOOKING_NOT_READY']).toContain(out);
  });
}
const photo = (x: Who | null, bucket: string, name: string) => db.pool.connect().then(async (c) => {
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(x?.claims ?? { role: 'anon' })]);
    await c.query(`set local role ${x ? 'authenticated' : 'anon'}`);
    return (await c.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, name])).rowCount === 1;
  } finally { await c.query('rollback'); c.release(); }
});

describe('dữ liệu chung', () => {
  cell('sơ đồ đã công bố, mặt hàng, giá', ALL, (x) => db.rpc(x, 'get_public_today'));
  cell('sơ đồ đang đăng ký', ALL.slice(1), (x) => db.rpc(x, 'get_week_map', { p_week: w.id }));
  cell('đơn của Sông Hậu', ['donvi', 'thuphi', 'sodo', 'truong', 'quantri'], (x) => db.rpc(x, 'get_order', { p_order: orderA }));
  cell('hàng chờ duyệt minh chứng', ['thuphi', 'quantri'], (x) => db.rpc(x, 'get_review_queue', { p_done: true }));
  cell('danh sách đơn vị kèm số điện thoại', ['thuphi', 'sodo', 'truong', 'quantri'], (x) => db.rpc(x, 'get_units'));
  cell('vi phạm, lệnh cấm', ['truc', 'sodo', 'truong', 'quantri'], (x) => db.rpc(x, 'get_violations'));
  cell('bảng phân công, giờ kiểm tra bất chợt', ['truc', 'thuphi', 'sodo', 'truong', 'quantri'], (x) => db.rpc(x, 'get_shift_table', { p_week: w.id }));
  cell('báo cáo cuối buổi', ['truc', 'sodo', 'truong', 'quantri'], (x) => db.rpc(x, 'get_reports', { p_date: '2026-12-28' }));
  cell('bảng trực', ['truc', 'sodo', 'truong', 'quantri'], (x) => db.rpc(x, 'get_duty_board', { p_session: w.s(0, 'S') }));
  cell('nhật ký', ['quantri'], (x) => db.rpc(x, 'get_audit'));
  cell('tài khoản BQL', ['quantri'], (x) => db.rpc(x, 'get_staff'));
  cell('sao lưu', ['quantri'], (x) => db.rpc(x, 'backup_week', { p_week: w.id }));
});

describe('tên, MSSV, lớp của người mua', () => {
  cell('danh sách có tên', ['quantri'], (x) => db.rpc(x, 'list_buyers', { p_booking: bookingA }));
  cell('tìm theo MSSV', ['quantri'], (x) => db.rpc(x, 'find_buyer', { p_code: '0001234567' }));
  cell('xuất học kỳ', ['quantri'], (x) => db.rpc(x, 'export_buyers', { p_from: '2026-12-01', p_to: '2027-01-31' }));
  cell('phiếu của buổi mình', ['donvi'], (x) => db.rpc(x, 'list_session_buyers', { p_booking: bookingA }));
  test('mọi hàm đọc của trực, thu phí, sơ đồ, trưởng đều không lộ tên hay MSSV', async () => {
    const calls: [string, object][] = [['get_reports', { p_date: '2026-12-28' }], ['get_duty_board', { p_session: w.s(0, 'S') }], ['get_order', { p_order: orderA }], ['get_week_map', { p_week: w.id }], ['get_stats', { p_from: '2026-12-01', p_to: '2027-01-31' }], ['get_staff_today', {}], ['get_week_sheet', { p_week: w.id }], ['get_carts', {}], ['get_units', {}], ['get_requests', {}], ['get_violations', {}]];
    for (const r of ['truc', 'thuphi', 'sodo', 'truong']) for (const [fn, args] of calls) {
      const v = JSON.stringify(await db.rpc(who[r], fn, args as any).catch(() => ''));
      expect(v).not.toMatch(/Nguyễn Văn A|0001234567/);
    }
  });
  test('mỗi lần quản trị xem hay xuất đều có nhật ký', async () => {
    const acts = (await db.rpc(who.quantri, 'get_audit')).map((l: any) => l.action);
    expect(acts).toEqual(expect.arrayContaining(['buyers.viewed', 'buyers.searched', 'buyers.exported']));
  });
});

describe('minh chứng và tài khoản nhận phí', () => {
  test('chỉ chủ đơn, thu phí, quản trị thấy đường dẫn biên lai', async () => {
    for (const r of ALL.slice(1)) {
      const v = JSON.stringify(await db.rpc(who[r], 'get_order', { p_order: orderA }).catch(() => ''));
      expect(v.includes('.webp'), r).toBe(['donvi', 'thuphi', 'quantri'].includes(r));
    }
  });
  test('kho ảnh: từng người chỉ mở được đúng ảnh mình được xem', async () => {
    const proof = `${A.unit}/${orderA}/p.webp`, report = `${A.unit}/${bookingA}/r.webp`;
    await db.sql(`insert into storage.objects (bucket_id, name) values ('minh-chung', $1), ('hinh', $2)`, [proof, report]);
    const see = async (b: string, n: string) => { const o: string[] = []; for (const r of ALL) if (await photo(who[r], b, n)) o.push(r); return o; };
    expect(await see('minh-chung', proof)).toEqual(['donvi', 'thuphi', 'quantri']);
    expect(await see('hinh', report)).toEqual(['donvi', 'truc', 'sodo', 'truong', 'quantri']);
  });
  test('không ghi được ảnh vào thư mục của đơn vị khác', async () => {
    const put = async (x: Who, folder: string) => {
      const c = await db.pool.connect();
      try { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(x.claims)]); await c.query('set local role authenticated');
        await c.query(`insert into storage.objects (bucket_id, name) values ('minh-chung', $1)`, [folder + '/a/b.webp']); return true; } catch { return false; } finally { await c.query('rollback'); c.release(); }
    };
    expect([await put(B, A.unit), await put(B, B.unit), await put(B, 'bql'), await put(who.truc!, 'bql')]).toEqual([false, true, false, true]);
  });
  test('số tài khoản: khách, đơn vị khác, trực, sơ đồ không thấy; đổi phải đủ mật khẩu, mã hai lớp mới nhập và quét thử', async () => {
    const seen = async (r: string) => JSON.stringify(await db.rpc(who[r], 'get_settings').catch(() => '')).includes('0000000000');
    for (const r of ALL) expect(await seen(r), r).toBe(['thuphi', 'quantri'].includes(r));
    const set = (x: Who | null, tested = true) => fails(db.rpc(x, 'set_payment_account', { p_bin: '970436', p_no: '1111111111', p_name: 'QUY MAU', p_tested: tested }));
    for (const r of ALL.slice(0, 7)) expect(['DENIED', 'NOT_ALLOWED']).toContain(await set(who[r]));
    const ad = who.quantri!, old = Math.floor(Date.now() / 1000) - 900;
    expect(await set({ ...ad, claims: { ...ad.claims, aal: 'aal1' } })).toBe('NOT_ALLOWED');
    expect(await set({ ...ad, claims: { ...ad.claims, amr: [{ method: 'totp', timestamp: old }, { method: 'password', timestamp: old }] } })).toBe('REAUTH_REQUIRED');
    expect(await set(ad, false)).toBe('TEST_REQUIRED');
    expect(await set(ad)).toBe('KHÔNG LỖI');
    for (const r of ['truc', 'thuphi', 'sodo', 'truong', 'quantri']) expect((await db.rpc(who[r], 'get_notifications'))[0]).toMatchObject({ title: 'Tài khoản nhận phí vừa đổi', body: 'Quản trị đổi từ …0000 sang …1111' });
    expect(JSON.stringify(await db.rpc(ad, 'get_audit'))).not.toMatch(/1111111111/);
  });
});

describe('quyền ở mức cơ sở dữ liệu', () => {
  test('không bảng nào mở cho khách hay người đăng nhập, mọi bảng bật RLS', async () => {
    const open = await db.sql(`select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema in ('public', 'private') and grantee in ('anon', 'authenticated', 'PUBLIC')`);
    expect(open).toEqual([]);
    expect(await db.sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).toEqual([]);
  });
  test('khách chỉ gọi được đúng các hàm công khai; không ai ngoài khóa bí mật gọi được svc_*', async () => {
    const can = async (role: string) => (await db.sql(`select proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('${role}', oid, 'execute') order by 1`)).map((r) => r.proname);
    expect(await can('anon')).toEqual(['add_buyer', 'get_buyer_page', 'get_buyer_status', 'get_document', 'get_public_today', 'report_to_bql']);
    expect((await can('authenticated')).filter((f) => f.startsWith('svc_'))).toEqual([]);
    const priv = await db.sql(`select proname from pg_proc where pronamespace = 'private'::regnamespace and has_function_privilege('authenticated', oid, 'execute') order by 1`);
    expect(priv.map((r) => r.proname)).toEqual(['can_see_photo', 'has_role', 'my_folder']);
  });
  test('hàm và bảng thêm về sau mặc định đóng với khách và người đăng nhập', async () => {
    await db.sql('create function public.thu_quyen() returns int language sql as $$ select 1 $$; create table public.thu_quyen_bang (id int);');
    const [r] = await db.sql(`select has_function_privilege('anon', 'public.thu_quyen()', 'execute') or has_function_privilege('authenticated', 'public.thu_quyen()', 'execute') or has_table_privilege('anon', 'public.thu_quyen_bang', 'select') or has_table_privilege('authenticated', 'public.thu_quyen_bang', 'select') as mo`);
    await db.sql('drop function public.thu_quyen(); drop table public.thu_quyen_bang');
    expect(r.mo).toBe(false);
  });
  test('mọi hàm security definer đều khóa search_path', async () => {
    expect(await db.sql(`select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosecdef and not coalesce(proconfig::text, '') like '%search_path=%'`)).toEqual([]);
  });
  test('mọi khóa ngoại đều có chỉ mục', async () => {
    expect(await db.sql(`select c.conrelid::regclass::text t, a.attname from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]) order by 1, 2`)).toEqual([]);
  });
  test('không gỡ được quản trị cuối cùng; quản trị chưa qua hai lớp thì chưa có quyền', async () => {
    const ad = who.quantri!;
    expect(await fails(db.rpc(ad, 'set_staff_roles', { p_user: ad.id, p_roles: [{ role: 'fee' }] }))).toBe('LAST_ADMIN');
    const weak = { ...ad, claims: { ...ad.claims, aal: 'aal1' } };
    expect((await db.rpc(weak, 'get_me')).mfa).toBe('needed');
    expect(await fails(db.rpc(weak, 'get_audit'))).toBe('NOT_ALLOWED');
  });
  test('phiên bị đăng xuất từ máy khác hết tác dụng ngay dù mã truy cập chưa hết hạn', async () => {
    const [{ id }] = await db.sql('insert into auth.sessions (user_id) values ($1) returning id', [A.id]), on = { ...A, claims: { ...A.claims, session_id: id } };
    expect((await db.rpc(on, 'get_me')).unit.id).toBe(A.unit);
    await db.sql('select public.svc_kick($1)', [A.id]);
    for (const f of ['get_me', 'get_weeks', 'get_home']) expect(await fails(db.rpc(on, f))).toBe('SESSION_EXPIRED');
  });
  test('nội dung chuyển khoản không bao giờ quá 25 ký tự, chữ đầu quá dài thì không lưu được', async () => {
    await db.unit('Đơn vị tên dài', 'LONGXUYEN');
    expect(await fails(db.rpc(who.quantri, 'update_settings', { p: { transfer_prefix: 'TPTNN' } }))).toBe('TRANSFER_TOO_LONG');
    expect(await fails(db.rpc(who.quantri, 'update_settings', { p: { transfer_prefix: 'TPTN' } }))).toBe('KHÔNG LỖI');
    expect(await fails(db.rpc(who.quantri, 'update_settings', { p: { close_time: '12:00' } }))).toBe('BAD_ORDER');
  });
  test('đơn vị bị khóa vẫn đọc được đơn cũ nhưng không đăng ký', async () => {
    await db.rpc(who.quantri, 'set_unit_status', { p_unit: B.unit, p_status: 'locked', p_reason: 'Hết nhiệm kỳ' });
    expect((await db.rpc(B, 'get_my_orders')).orders).toEqual([]);
    expect(await fails(db.rpc(B, 'hold_slots', { p_week: w.id, p_slots: [{ session_id: w.s(4, 'S'), cart_id: 1 }] }))).toBe('UNIT_LOCKED');
  });
});
