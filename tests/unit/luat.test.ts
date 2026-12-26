// Luật tính toán thuần: không mạng, không cơ sở dữ liệu.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Home, MyBooking, Order, Week } from '../../src/data/types';
import { proposeAssignment, type Wish } from '../../src/domain/arrange';
import { parseCsv, parseUnits } from '../../src/domain/csv';
import { holidayOf } from '../../src/domain/holiday';
import { lightOf, seasonOf } from '../../src/domain/season';
import { parsePrice, vnd } from '../../src/domain/money';
import { nextTasks } from '../../src/domain/next-task';
import { matchStatement, parseStatement } from '../../src/domain/statement';
import { bannedRule, fillTemplate, plain, shortUnit } from '../../src/domain/text';
import { addDays, at, dayLong, fromLocalInput, hm, isoDay, left, toLocalInput } from '../../src/domain/time';
import { crc16, vietQrPayload } from '../../src/domain/vietqr';
import { bookingWeek, sellingWeek, weekPhase } from '../../src/domain/week';
import { csv, safe } from '../../src/features/bql/excel';

describe('VietQR', () => {
  test('mã kiểm CRC và chuỗi mẫu của tài liệu', () => {
    expect(crc16('123456789')).toBe('29B1');
    expect(vietQrPayload('970400', '0000000000', 25000, 'TPT_SONGHAU_SANG_2812')).toBe('00020101021238540010A00000072701240006970400011000000000000208QRIBFTTA53037045405250005802VN62250821TPT_SONGHAU_SANG_281263041B2E');
  });
  test('tài khoản hay số tiền sai thì không dựng mã', () => {
    for (const a of [() => vietQrPayload('97040', '0000000000', 1, 'A'), () => vietQrPayload('970400', '12', 1, 'A')]) expect(a).toThrow('ACCOUNT_INVALID');
    for (const n of [0, -1, 1.5]) expect(() => vietQrPayload('970400', '0000000000', n, 'A')).toThrow('AMOUNT_INVALID');
    expect(() => vietQrPayload('970400', '0000000000', 1, 'A'.repeat(26))).toThrow('TRANSFER_TEXT_INVALID');
  });
});

describe('Xếp sơ đồ tự động', () => {
  const S = ['t2s', 't2c', 't3s', 't3c'], carts = [1, 2, 3, 4, 5, 6];
  const wish = (id: string, unitId: string, sessionId: string, x: Partial<Wish> = {}): Wish => ({ id, unitId, sessionId, preferredCarts: [], flexible: false, seq: Number(id.slice(1)), ...x });
  const run = (wishes: Wish[], x: Partial<Parameters<typeof proposeAssignment>[0]> = {}) => proposeAssignment({ sessions: S, carts, blocked: new Set(), lockedSessions: new Set(), existing: [], wishes, maxPerSession: 1, maxPerWeek: null, order: 'first_come', ...x });
  const full = (s: string, but: number[] = []) => carts.filter((c) => !but.includes(c)).map((c) => `${s}|${c}`);

  test('ai đăng ký trước xếp trước, xe ưu tiên thử trước, không phụ thuộc thứ tự đầu vào', () => {
    const w = [wish('w2', 'B', 't2s', { preferredCarts: [3] }), wish('w1', 'A', 't2s', { preferredCarts: [3] }), wish('w3', 'C', 't2s')];
    const out = run(w, { blocked: new Set(full('t2s', [3, 5])) });
    expect(out).toEqual([{ wishId: 'w1', slot: { sessionId: 't2s', cartId: 3 }, reason: '' }, { wishId: 'w2', slot: { sessionId: 't2s', cartId: 5 }, reason: '' }, { wishId: 'w3', slot: null, reason: 'SESSION_FULL' }]);
    expect(run([...w].reverse(), { blocked: new Set(full('t2s', [3, 5])) })).toEqual(out);
  });
  test('linh động thì sang buổi gần nhất; kín cả tuần thì nói rõ', () => {
    expect(run([wish('w1', 'A', 't3s', { flexible: true })], { blocked: new Set(full('t3s')) })[0].slot?.sessionId).toBe('t2c');
    expect(run([wish('w1', 'A', 't2s', { flexible: true })], { blocked: new Set(S.flatMap((s) => full(s))) })[0].reason).toBe('WEEK_FULL');
  });
  test('không xếp vào buổi khóa, không vượt giới hạn mỗi buổi và mỗi tuần', () => {
    const lockedSessions = new Set(['t2s']);
    expect(run([wish('w1', 'A', 't2s')], { lockedSessions })[0]).toMatchObject({ slot: null, reason: 'SESSION_LOCKED' });
    expect(run([wish('w1', 'A', 't2s', { flexible: true })], { lockedSessions })[0].slot?.sessionId).toBe('t2c');
    expect(run([wish('w1', 'A', 't2s')], { existing: [{ unitId: 'A', sessionId: 't2s' }] })[0].reason).toBe('LIMIT');
    expect(run([wish('w1', 'A', 't2c')], { existing: [{ unitId: 'A', sessionId: 't2s' }], maxPerWeek: 1 })[0].reason).toBe('LIMIT');
  });
  test('ưu tiên đơn vị ít buổi hơn: đang có 1 buổi thì nhường đơn vị chưa có buổi nào', () => {
    const w = [wish('w1', 'A', 't2s'), wish('w2', 'B', 't2s')], x = { blocked: new Set(full('t2s', [1])), existing: [{ unitId: 'A', sessionId: 't3c' }] };
    expect(run(w, { ...x, order: 'balanced' }).find((p) => p.slot)?.wishId).toBe('w2');
    expect(run(w, x).find((p) => p.slot)?.wishId).toBe('w1');
  });
  test('500 nguyện vọng dưới 50ms, không trùng chỗ, chạy lại ra y hệt', () => {
    const sessions = Array.from({ length: 12 }, (_, i) => `s${i}`), wishes = Array.from({ length: 500 }, (_, i) => wish(`w${i}`, `u${i % 120}`, `s${(i * 7) % 12}`, { flexible: i % 3 > 0, preferredCarts: [1 + (i % 6)] }));
    const go = () => proposeAssignment({ sessions, carts, blocked: new Set(['s1|1', 's5|4']), lockedSessions: new Set(['s3']), existing: [], wishes, maxPerSession: 1, maxPerWeek: 3, order: 'balanced' });
    go(); const t = performance.now(), out = go(), ms = performance.now() - t, used = out.filter((p) => p.slot).map((p) => `${p.slot!.sessionId}|${p.slot!.cartId}`);
    expect(ms).toBeLessThan(50);
    expect(new Set(used).size).toBe(used.length); expect(used.some((k) => k.startsWith('s3|') || k === 's1|1' || k === 's5|4')).toBe(false);
    expect(go()).toEqual(out);
  });
});

const week = (x: Partial<Week> = {}): Week => ({ id: 'w79', week_no: 79, starts_on: '2026-12-28', skipped: false, open_at: at('2026-12-25', '13:00'), close_at: at('2026-12-25', '17:00'), publish_at: at('2026-12-26', '08:00'), extra_open_at: at('2026-12-26', '10:00'), extra_until: at('2027-01-01', '07:00'), ends_at: at('2027-01-01', '17:00'), ...x }) as Week;
const ms = (day: string, time: string) => Date.parse(at(day, time));

describe('Giai đoạn của tuần', () => {
  test('đổi đúng từng mốc, đúng tới mili giây', () => {
    const w = week(), p = (d: string, t: string, plus = 0) => weekPhase(w, ms(d, t) + plus);
    expect([p('2026-12-25', '13:00', -1), p('2026-12-25', '13:00'), p('2026-12-25', '17:00', -1), p('2026-12-25', '17:00'), p('2026-12-26', '08:00'), p('2026-12-26', '10:00'), p('2027-01-01', '07:00'), p('2027-01-01', '17:00')])
      .toEqual(['upcoming', 'open', 'open', 'review', 'published', 'extra', 'published', 'done']);
    expect(weekPhase(week({ skipped: true }), ms('2026-12-25', '14:00'))).toBe('skipped');
    expect(weekPhase(week({ extra_until: null }), ms('2026-12-26', '11:00'))).toBe('published');
  });
  test('tuần đang nhận đăng ký và tuần đang bán', () => {
    const w78 = week({ id: 'w78', week_no: 78, open_at: at('2026-12-18', '13:00'), close_at: at('2026-12-18', '17:00'), publish_at: at('2026-12-19', '08:00'), extra_open_at: at('2026-12-19', '10:00'), extra_until: null, ends_at: at('2026-12-25', '17:00') }), all = [w78, week()];
    expect(bookingWeek(all, ms('2026-12-25', '12:00'))?.week_no).toBe(79); expect(bookingWeek(all, ms('2026-12-25', '14:00'))?.week_no).toBe(79);
    expect(sellingWeek(all, ms('2026-12-25', '14:00'))?.week_no).toBe(78); expect(sellingWeek(all, ms('2026-12-25', '18:00'))).toBeUndefined();
  });
});

describe('Việc tiếp theo', () => {
  const now = ms('2026-12-25', '14:00');
  const home = (x: Partial<Home>): Home => ({ server_now: '', weeks: [week()], orders: [], sessions: [], ban: null, requests: 0, notices: [], ...x });
  const order = (x: object) => ({ id: 'o1', code: 'D014', status: 'draft', hold_expires_at: at('2026-12-25', '14:10'), proof_count: 0, published: false, bookings: [{ cart: 2 }], week: { id: 'w79', publish_at: at('2026-12-26', '08:00') }, ...x }) as unknown as Order;
  test('chưa có đơn thì mời chọn xe; đang giữ xe thì đếm ngược; hai việc thì gấp hơn đứng trước', () => {
    expect(nextTasks(home({}), now)[0].text).toBe('Đang nhận đăng ký tuần 79');
    expect(nextTasks(home({ orders: [order({})] }), now)[0]).toMatchObject({ text: 'Bạn đang giữ xe số 2', to: '/dang-ky/o1/mat-hang' });
    const b = { id: 'b1', cart: 2, part: 'S', date: '2026-12-25', starts_at: at('2026-12-25', '07:00'), ends_at: at('2026-12-25', '11:00'), report_until: at('2026-12-25', '11:30'), locked: null, report: null, suspended_at: null } as unknown as MyBooking;
    expect(nextTasks(home({ orders: [order({})], sessions: [b] }), now).map((t) => t.key).slice(0, 2)).toEqual(['o1', 'b1']);
  });
  test('đơn đã gửi không bao giờ bị nói là đã thanh toán', () => {
    const t = nextTasks(home({ orders: [order({ status: 'submitted', proof_count: 1 })] }), now);
    expect(t[0].text).toBe('Đã gửi 1 đơn'); expect(JSON.stringify(t)).not.toMatch(/thanh toán thành công/i);
  });
});

describe('Chữ, tiền, giờ', () => {
  test('tiền', () => {
    expect([vnd(25000), vnd(0), vnd(1250000)]).toEqual(['25.000đ', '0đ', '1.250.000đ']);
    expect(['15', '15k', '15.000', '15,000đ', ' 15000 '].map(parsePrice)).toEqual([15000, 15000, 15000, 15000, 15000]);
    expect(['', 'mười', '0', '9999999999'].map(parsePrice)).toEqual([null, null, null, null]);
  });
  test('tên đơn vị, mẫu tin, trích điều cấm', () => {
    expect([shortUnit('Chi hội SV Sông Hậu'), shortUnit('CHSV Sông Hậu'), shortUnit('CLB Guitar Phù Sa')]).toEqual(['Sông Hậu', 'Sông Hậu', 'CLB Guitar Phù Sa']);
    expect(plain('Đội Bếp Lá Dừa')).toBe('doi bep la dua');
    expect(fillTemplate('Tuần {tuan}, {thieu}', { tuan: 79 })).toBe('Tuần 79, {thieu}');
    expect(bannedRule('**Điều 4. Hàng**\n2. Nghiêm cấm:\n- Rượu, bia\n- **Thuốc lá**\n**Điều 5.**\n- khác', 2)).toBe('Thuốc lá');
    expect(bannedRule(undefined, 3)).toBe('Điều 4 khoản 2, gạch đầu dòng thứ 3');
  });
  test('giờ Việt Nam, không theo múi giờ máy', () => {
    const t = at('2026-12-25', '13:05');
    expect(t).toBe('2026-12-25T06:05:00.000Z');
    expect([hm(t), dayLong(t), isoDay(Date.parse(t) + 11 * 36e5), addDays('2026-12-31', 1)]).toEqual(['13h05', 'Thứ Sáu, 25/12/2026', '2026-12-26', '2027-01-01']);
    expect(fromLocalInput(toLocalInput(t))).toBe(t);
    expect([left(702e3), left(125 * 60e3), left(76 * 36e5), left(-5)]).toEqual(['11:42', '2 giờ 05 phút', '3 ngày 4 giờ', '0:00']);
  });
});

describe('Sao kê và tệp', () => {
  test('khớp cả khi ngân hàng bỏ gạch dưới; sai tiền, thiếu và dư đều tách riêng', () => {
    const o = (id: string, text: string, amount = 25000) => ({ id, amount, transfer_text: text });
    const r = matchStatement(parseStatement('25/12 +25.000 MB TPT SONGHAU SANG 2812 abc\n25/12;20,000.00;TPTCONAUSANG2812\n25/12 +99.000 TIEN NUOC'), [o('a', 'TPT_SONGHAU_SANG_2812'), o('b', 'TPT_CONAU_SANG_2812'), o('c', 'TPT_GUITAR_SANG_2812')]);
    expect([r.matched.map((m) => m.order.id), r.wrongAmount.map((m) => m.order.id), r.missing.map((m) => m.id), r.extra.length]).toEqual([['a'], ['b'], ['c'], 1]);
  });
  test('hai đơn cùng nội dung không cùng ăn một dòng sao kê', () => {
    const r = matchStatement(parseStatement('+25.000 TPT_A_SANG_2812'), [{ id: 'a', amount: 25000, transfer_text: 'TPT_A_SANG_2812' }, { id: 'b', amount: 25000, transfer_text: 'TPT_A_SANG_2812' }]);
    expect([r.matched.length, r.missing.length]).toEqual([1, 1]);
  });
  test('đọc CSV đơn vị: BOM, chấm phẩy, ngoặc kép, có hoặc không có dòng tiêu đề', () => {
    expect(parseCsv('\ufeffa;"b;""c"""\r\n\r\nd;e')).toEqual([['a', 'b;"c"'], ['d', 'e']]);
    const row = { name: 'CLB Một, Hai', code: 'MOTHAI', contact: '', phone: '0900' };
    expect(parseUnits('Tên đơn vị,Tên viết tắt,Người phụ trách,Số Zalo\n"CLB Một, Hai",mothai,,0900')).toEqual([row]);
    expect(parseUnits('"CLB Một, Hai",mothai,,0900')).toEqual([row]);
  });
  test('ô xuất ra không chạy thành công thức, MSSV giữ số 0', () => {
    expect(['=1+1', '+84', '-1', '@x', '0001', 'Trà'].map(safe)).toEqual(["'=1+1", "'+84", "'-1", "'@x", '0001', 'Trà']);
    expect(csv([['=cmd()', 'a"b']])).toBe('\ufeff"\'=cmd()","a""b"');
  });
});

test('Ngày lễ để nhắc BQL: khớp lịch nghỉ 2027, ngày thường thì không', () => {
  expect(['2027-01-01', '2027-02-03', '2027-02-04', '2027-02-10', '2027-02-11', '2027-04-16', '2027-07-27', '2027-11-24', '2030-02-02', '2026-12-28', '2050-02-01'].map(holidayOf))
    .toEqual(['Tết Dương lịch', null, 'Tết Nguyên đán', 'Tết Nguyên đán', null, 'Giỗ Tổ Hùng Vương', 'Ngày Thương binh, Liệt sĩ', 'Ngày Văn hóa Việt Nam', 'Tết Nguyên đán', null, null]);
});

test('Phông nền: đúng ngày đầu và ngày cuối của từng lễ, ngày thường theo mùa', () => {
  const at = (...days: string[]) => days.map((d) => seasonOf(d)[0]);
  expect(at('2026-12-09', '2026-12-10', '2026-12-26', '2026-12-27', '2027-01-03', '2027-01-04')).toEqual(['dong', 'noel', 'noel', 'nam-moi', 'nam-moi', 'dong']);
  expect(at('2027-01-22', '2027-01-23', '2027-02-06', '2027-02-15', '2027-02-16')).toEqual(['dong', 'tet', 'tet', 'tet', 'xuan']);
  expect(at('2027-02-27', '2027-03-08', '2027-03-26', '2027-03-27', '2027-04-16', '2027-04-27', '2027-04-30', '2027-05-01', '2027-05-02')).toEqual(['hoa', 'hoa', 'doan', 'xuan', 'le', 'xuan', 'le', 'le', 'ha']);
  expect(at('2027-07-27', '2027-08-01', '2027-09-02', '2027-09-15', '2027-09-17', '2027-10-20', '2027-11-20', '2027-11-21')).toEqual(['ha', 'thu', 'le', 'trung-thu', 'thu', 'hoa', 'hoa', 'dong']);
  expect(['2026-12-31', '2027-01-01', '2027-02-01', '2028-01-26'].map((d) => seasonOf(d)[1])).toEqual(['Chào năm mới 2027', 'Chào năm mới 2027', 'Chúc mừng năm mới Đinh Mùi', 'Chúc mừng năm mới Mậu Thân']);
});

test('Ánh sáng của tranh: trưa để nguyên, tối thắp đèn, chuyển dần không giật; phông vốn vẽ ban đêm thì đèn luôn sáng', () => {
  expect(lightOf('dong', 12)).toEqual({ tren: 'rgb(0 0 0 / 0.000)', duoi: 'rgb(0 0 0 / 0.000)', den: 0 });
  expect([0, 4.99, 8, 15.5, 19, 23.98].map((h) => lightOf('dong', h).den)).toEqual([1, expect.closeTo(1, 1), 0, 0, 1, 1]);
  for (const n of ['nam-moi', 'trung-thu']) expect(lightOf(n, 12)).toEqual({ tren: 'transparent', duoi: 'transparent', den: 1 });
  // Chỗ trắng của tranh sau khi phủ: từ phút này sang phút sau không kênh màu nào nhảy quá 6 bậc
  const white = (css: string) => { const [r, g, b, a] = css.match(/[\d.]+/g)!.map(Number); return [r, g, b].map((v) => 255 * (1 - a) + v * a); };
  for (const n of ['dong', 'noel', 'tet']) for (const k of ['tren', 'duoi'] as const) for (let m = 1; m < 1440; m++) {
    const x = white(lightOf(n, (m - 1) / 60)[k]), y = white(lightOf(n, m / 60)[k]);
    expect(Math.max(...y.map((v, i) => Math.abs(v - x[i]))), `${n} ${k} phút ${m}`).toBeLessThan(6);
  }
  expect(white(lightOf('dong', 20).tren).map(Math.round)).toEqual([0x46, 0x50, 0xa6]);
});

test('Mỗi phông có đủ tranh, hoa văn, và chữ đầu trang đọc được', () => {
  const css = readFileSync('src/ui/phong.css', 'utf8'), base = readFileSync('src/ui/theme.css', 'utf8');
  const names = new Set(Array.from({ length: 730 }, (_, i) => seasonOf(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))[0]));
  expect(names.size).toBe(11);
  const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const n of names) {
    const rule = css.match(new RegExp(`data-phong="${n}"\\] \\{(.*)\\}`))![1], color = (v: string, other: string) => rule.match(new RegExp(`${v}: (#\\w{6})`))?.[1] ?? base.match(new RegExp(`${other}: (#\\w{6})`))![1];
    expect(rule).toContain(`phong/${n}.svg`); expect(rule).toContain(`phong/van-${n}.svg`); expect(rule).toContain(`phong/${n}-den.svg`);
    const pattern = readFileSync(`src/ui/phong/van-${n}.svg`, 'utf8').match(/#\w{6}/)![0];
    expect(ratio(color('--head', '--sun'), color('--head-ink', '--ink')), `đầu trang ${n}`).toBeGreaterThan(4.5);
    expect(ratio(pattern, color('--none', '--blue-deep')), `hoa văn ${n}`).toBeGreaterThan(4.5);
  }
});

test('Trang người mua dùng đúng bảng màu chung', () => {
  const vars = (f: string) => Object.fromEntries([...readFileSync(new URL('../../' + f, import.meta.url), 'utf8').matchAll(/(--[\w-]+): (#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2].toUpperCase()]));
  const all = vars('src/ui/theme.css'), own = vars('m/m.css');
  expect(Object.keys(own).length).toBeGreaterThan(8);
  expect(own).toEqual(Object.fromEntries(Object.keys(own).map((k) => [k, all[k]])));
});
